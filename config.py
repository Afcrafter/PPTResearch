"""幻灯雷达运行配置。"""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
WEB_DIR = ROOT / "web"
DB_PATH = DATA_DIR / "radar.db"
CACHE_DIR = DATA_DIR / "thumbs"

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
