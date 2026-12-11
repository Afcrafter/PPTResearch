"""幻灯雷达 · SlideRadar 运行配置（本地 + Vercel Serverless 通用）。"""

from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB_DIR = ROOT / "web"
DATA_DIR = ROOT / "data"

IS_VERCEL = bool(os.environ.get("VERCEL"))

HOST = "127.0.0.1"
PORT = 8787

SEARCH_CACHE_TTL = 20 * 60
THUMB_CACHE_TTL = 7 * 24 * 3600
THUMB_NEG_TTL = 120
MAX_SEARCH_CACHE = 128
MAX_THUMB_CACHE = 400
CIRCUIT_COOLDOWN = 150.0

CONNECT_TIMEOUT = 2.5
READ_TIMEOUT = 5.5
REQUEST_TIMEOUT = 7.0
PER_SOURCE_LIMIT = 14
MAX_CONCURRENCY = 12

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)

FETCH_PPTX = False
