"""SQLite 缓存：搜索结果、封面图、收藏。"""

from __future__ import annotations

import json
import sqlite3
import time
from pathlib import Path
from typing import Any, Optional

from config import CACHE_DIR, DB_PATH, SEARCH_CACHE_TTL, THUMB_CACHE_TTL

SCHEMA = """
CREATE TABLE IF NOT EXISTS search_cache (
    key TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS favorites (
    id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS thumbs (
    url TEXT PRIMARY KEY,
    path TEXT NOT NULL,
    palette TEXT NOT NULL,
    created_at REAL NOT NULL
);
"""


def _conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_PATH)
    con.execute("PRAGMA journal_mode=WAL")
    con.executescript(SCHEMA)
    return con


def cache_get(key: str, ttl: int = SEARCH_CACHE_TTL) -> Optional[Any]:
    con = _conn()
    try:
        row = con.execute(
            "SELECT payload, created_at FROM search_cache WHERE key=?", (key,)
        ).fetchone()
        if not row:
            return None
        payload, created = row
        if time.time() - created > ttl:
            con.execute("DELETE FROM search_cache WHERE key=?", (key,))
            con.commit()
            return None
        return json.loads(payload)
    finally:
        con.close()


def cache_set(key: str, payload: Any) -> None:
    con = _conn()
    try:
        con.execute(
            "INSERT OR REPLACE INTO search_cache(key, payload, created_at) VALUES (?,?,?)",
            (key, json.dumps(payload, ensure_ascii=False), time.time()),
        )
        con.commit()
    finally:
        con.close()


def fav_list() -> list[dict]:
    con = _conn()
    try:
        rows = con.execute(
            "SELECT payload FROM favorites ORDER BY created_at DESC"
        ).fetchall()
        return [json.loads(r[0]) for r in rows]
    finally:
        con.close()


def fav_add(item: dict) -> None:
    con = _conn()
    try:
        con.execute(
            "INSERT OR REPLACE INTO favorites(id, payload, created_at) VALUES (?,?,?)",
            (item["id"], json.dumps(item, ensure_ascii=False), time.time()),
        )
        con.commit()
    finally:
        con.close()


def fav_remove(item_id: str) -> None:
    con = _conn()
    try:
        con.execute("DELETE FROM favorites WHERE id=?", (item_id,))
        con.commit()
    finally:
        con.close()


def thumb_get(url: str) -> Optional[tuple[Path, list[str]]]:
    con = _conn()
    try:
        row = con.execute(
            "SELECT path, palette, created_at FROM thumbs WHERE url=?", (url,)
        ).fetchone()
        if not row:
            return None
        path, palette, created = row
        p = Path(path)
        if time.time() - created > THUMB_CACHE_TTL or not p.exists():
            return None
        return p, json.loads(palette)
    finally:
        con.close()


def thumb_set(url: str, path: Path, palette: list[str]) -> None:
    con = _conn()
    try:
        con.execute(
            "INSERT OR REPLACE INTO thumbs(url, path, palette, created_at) VALUES (?,?,?,?)",
            (url, str(path), json.dumps(palette), time.time()),
        )
        con.commit()
    finally:
        con.close()
