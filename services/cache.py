"""Serverless 安全缓存：进程内内存 + 可选 Vercel KV/Upstash（收藏持久化）。

原实现依赖 SQLite(data/radar.db) 与磁盘封面文件(data/thumbs/)，
在 Vercel 只读文件系统上不可用。这里统一改为：

- 搜索结果缓存 / 封面图+调色板缓存：模块级内存 dict（带 TTL，随实例生灭，
  丢缓存无害，只是下次重新抓取）。
- 收藏：若配置了 KV_REST_API_URL / KV_REST_API_TOKEN
  （或 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN），
  则持久化到 Vercel KV / Upstash Redis；未配置时降级为内存（冷启动会丢，
  仅用于演示）。任何 KV 网络异常都自动降级到内存，不让收藏功能崩掉。
"""

from __future__ import annotations

import json
import logging
import os
import threading
import time
from typing import Any, Optional

import httpx

from config import SEARCH_CACHE_TTL, THUMB_CACHE_TTL

logger = logging.getLogger("slideradar.cache")

# ------------------------- 内存存储 -------------------------

_lock = threading.Lock()
_search: dict[str, tuple[float, Any]] = {}
_thumbs: dict[str, tuple[float, bytes, list[str]]] = {}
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
        _kv_client = httpx.Client(base_url=_kv_url, timeout=3.0)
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
    except Exception as exc:  # 网络/解析异常 → 静默降级内存
        logger.warning("KV get failed, fallback to memory: %s", exc)
    return None


def _kv_set(key: str, value: str) -> None:
    client = _get_kv_client()
    if client is None:
        return
    try:
        client.post(f"/set/{key}", content=value)
    except Exception as exc:
        logger.warning("KV set failed, fallback to memory: %s", exc)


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
        return payload


def cache_set(key: str, payload: Any) -> None:
    with _lock:
        _search[key] = (time.time(), payload)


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
        return data, palette


def thumb_set(url: str, data: bytes, palette: list[str]) -> None:
    with _lock:
        _thumbs[url] = (time.time(), data, palette)


# ------------------------- 收藏 -------------------------


def _favs_snapshot() -> list[dict]:
    """内存态按时间倒序输出 [{item, ts}]。"""
    return sorted(_favs_mem.values(), key=lambda v: v["ts"], reverse=True)


def _favs_load_from_kv() -> None:
    raw = _kv_get(_FAV_KEY)
    if not raw:
        return
    try:
        rows = json.loads(raw)  # [{id, item, ts}]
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
