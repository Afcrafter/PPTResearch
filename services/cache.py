"""Serverless 安全缓存：LRU 有界内存池 + 负缓存 + 异步后台 KV 写入。"""

from __future__ import annotations

import json
import logging
import os
import threading
import time
from collections import OrderedDict
from typing import Any, Optional

import httpx

from config import MAX_SEARCH_CACHE, MAX_THUMB_CACHE, SEARCH_CACHE_TTL, THUMB_CACHE_TTL, THUMB_NEG_TTL

logger = logging.getLogger("slideradar.cache")

# ------------------------- 有界 LRU 内存存储 -------------------------

_lock = threading.Lock()
_search: OrderedDict[str, tuple[float, Any]] = OrderedDict()
_thumbs: OrderedDict[str, tuple[float, bytes, list[str]]] = OrderedDict()
_thumb_neg: OrderedDict[str, float] = OrderedDict()  # url -> expires_at
_favs_mem: dict[str, dict] = {}  # id -> {"item": dict, "ts": float}

_FAV_KEY = "slideradar:favorites"

# ------------------------- 可选 KV 持久层 -------------------------

_kv_url = (
    os.environ.get("KV_REST_API_URL")
    or os.environ.get("UPSTASH_REDIS_REST_URL")
    or ""
).rstrip("/")
_kv_token = os.environ.get("KV_REST_API_TOKEN") or os.environ.get("UPSTASH_REDIS_REST_TOKEN") or ""
_kv_enabled = bool(_kv_url and _kv_token)

_kv_client: Optional[httpx.Client] = None


def _get_kv_client() -> Optional[httpx.Client]:
    global _kv_client
    if not _kv_enabled:
        return None
    if _kv_client is None:
        _kv_client = httpx.Client(
            base_url=_kv_url,
            headers={"Authorization": f"Bearer {_kv_token}"} if _kv_token else None,
            timeout=2.5,
        )
    return _kv_client


def _kv_get(key: str) -> Optional[str]:
    client = _get_kv_client()
    if client is None:
        return None
    try:
        resp = client.get(f"/get/{key}")
        if resp.status_code == 200:
            data = resp.json().get("result")
            return data if isinstance(data, str) else None
    except Exception as exc:
        logger.warning("KV get failed, fallback to memory: %s", exc)
    return None


def _kv_set_sync(key: str, value: str) -> None:
    client = _get_kv_client()
    if client is None:
        return
    try:
        client.post(f"/set/{key}", content=value)
    except Exception as exc:
        logger.warning("KV set failed, fallback to memory: %s", exc)


def _kv_set(key: str, value: str) -> None:
    if not _kv_enabled:
        return
    threading.Thread(target=_kv_set_sync, args=(key, value), daemon=True).start()


# ------------------------- 搜索结果缓存 -------------------------


def cache_get(key: str, ttl: int = SEARCH_CACHE_TTL) -> Optional[Any]:
    with _lock:
        hit = _search.get(key)
        if not hit:
            return None
        ts, payload = hit
        if time.time() - ts > ttl:
            _search.pop(key, None)
            return None
        _search.move_to_end(key)
        return payload


def cache_set(key: str, payload: Any) -> None:
    with _lock:
        _search[key] = (time.time(), payload)
        _search.move_to_end(key)
        while len(_search) > MAX_SEARCH_CACHE:
            _search.popitem(last=False)


# ------------------------- 封面图 + 调色板缓存 -------------------------


def thumb_get(url: str) -> Optional[tuple[bytes, list[str]]]:
    """返回 (原始字节, 调色板)；过期或缺失返回 None。"""
    with _lock:
        hit = _thumbs.get(url)
        if not hit:
            return None
        ts, data, palette = hit
        if time.time() - ts > THUMB_CACHE_TTL:
            _thumbs.pop(url, None)
            return None
        _thumbs.move_to_end(url)
        return data, palette


def thumb_set(url: str, data: bytes, palette: list[str]) -> None:
    with _lock:
        _thumb_neg.pop(url, None)
        _thumbs[url] = (time.time(), data, palette)
        _thumbs.move_to_end(url)
        while len(_thumbs) > MAX_THUMB_CACHE:
            _thumbs.popitem(last=False)


def thumb_is_failed(url: str) -> bool:
    with _lock:
        exp = _thumb_neg.get(url)
        if not exp:
            return False
        if time.time() > exp:
            _thumb_neg.pop(url, None)
            return False
        return True


def thumb_mark_failed(url: str) -> None:
    with _lock:
        _thumb_neg[url] = time.time() + THUMB_NEG_TTL
        _thumb_neg.move_to_end(url)
        while len(_thumb_neg) > MAX_THUMB_CACHE:
            _thumb_neg.popitem(last=False)


# ------------------------- 收藏 -------------------------


def _favs_snapshot() -> list[dict]:
    return sorted(_favs_mem.values(), key=lambda v: v["ts"], reverse=True)


def _favs_load_from_kv() -> None:
    raw = _kv_get(_FAV_KEY)
    if not raw:
        return
    try:
        rows = json.loads(raw)
        now = time.time()
        for row in rows:
            ts = float(row.get("ts") or now)
            _favs_mem[row["id"]] = {"item": row["item"], "ts": ts}
    except Exception as exc:
        logger.warning("KV favorites parse failed: %s", exc)


def fav_list() -> list[dict]:
    with _lock:
        if _kv_enabled and not _favs_mem:
            _favs_load_from_kv()
        return [v["item"] for v in _favs_snapshot()]


def fav_add(item: dict) -> None:
    with _lock:
        _favs_mem[item["id"]] = {"item": item, "ts": time.time()}
        rows = [
            {"id": v["item"]["id"], "item": v["item"], "ts": v["ts"]}
            for v in _favs_snapshot()
        ]
    _kv_set(_FAV_KEY, json.dumps(rows, ensure_ascii=False))


def fav_remove(item_id: str) -> None:
    with _lock:
        _favs_mem.pop(item_id, None)
        rows = [
            {"id": v["item"]["id"], "item": v["item"], "ts": v["ts"]}
            for v in _favs_snapshot()
        ]
    _kv_set(_FAV_KEY, json.dumps(rows, ensure_ascii=False))
