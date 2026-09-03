"""幻灯雷达运行配置（本地 + Vercel Serverless 通用）。"""

from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB_DIR = ROOT / "web"

# Serverless 环境中不写盘：data/ 仅用于本地 SQLite 时代的遗留目录，
# 现在搜索缓存/封面缓存都在内存，收藏可选 Vercel KV（见 services/cache.py）。
DATA_DIR = ROOT / "data"

IS_VERCEL = bool(os.environ.get("VERCEL"))

# 本地直跑时的监听地址（uvicorn api.index:app）
HOST = "127.0.0.1"
PORT = 8787

SEARCH_CACHE_TTL = 20 * 60  # 秒，搜索结果缓存
THUMB_CACHE_TTL = 7 * 24 * 3600
REQUEST_TIMEOUT = 12.0
PER_SOURCE_LIMIT = 12
MAX_CONCURRENCY = 8

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/128.0.0.0 Safari/537.36"
)

# 只抓公开列表页与封面图，不下载 pptx 源文件。
FETCH_PPTX = False
