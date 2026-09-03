"""幻灯雷达 SlideRadar —— Vercel Serverless 入口。

迁移说明
--------
- Vercel 原生 FastAPI 支持：入口文件导出顶层 `app = FastAPI()` 实例即可被自动识别，
  所有 `/api/*` 请求自动路由到此函数，无需 vercel.json rewrites。
- 已移除 uvicorn.run() 启动逻辑（本地调试请用：
  `python -m uvicorn api.index:app --reload`）。
- 全部文件 I/O 已改为内存流 + 进程内缓存，不在只读文件系统写盘。
"""

from __future__ import annotations

import io
import logging
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional
from urllib.parse import quote, urlparse

# ---- 保证项目根目录可被 import（config/scrapers/services 位于仓库根）----
_ROOT = Path(__file__).resolve().parent.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from fastapi import FastAPI, HTTPException, Query  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import FileResponse, Response, StreamingResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from config import WEB_DIR  # noqa: E402
from scrapers.http_client import close_client, fetch_bytes  # noqa: E402
from scrapers.registry import BOOKMARKS, list_sources  # noqa: E402
from services import cache as store  # noqa: E402
from services.aggregator import search_templates  # noqa: E402
from services.expand import SCENES  # noqa: E402
from services.palette import as_theme, extract_from_bytes, family_of  # noqa: E402
from services.theme_board import build_color_board  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("slideradar")

_IMG_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
}

_PPTX_MEDIA = "application/vnd.openxmlformats-officedocument.presentationml.presentation"


@asynccontextmanager
async def _lifespan(_: FastAPI):
    yield
    await close_client()


app = FastAPI(title="幻灯雷达 SlideRadar", version="1.1.0", lifespan=_lifespan)

# 前端与 API 同源部署；保留 CORS 中间件以便本地调试或前后端分离部署时使用
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class FavBody(BaseModel):
    item: dict


class BoardBody(BaseModel):
    query: str = ""
    theme: dict
    samples: list[dict] = []


def _img_media_type(url: str) -> str:
    suffix = Path(urlparse(url).path).suffix.lower()
    return _IMG_TYPES.get(suffix, "application/octet-stream")


@app.get("/api/meta")
async def meta():
    return {
        "scenes": SCENES,
        "sources": list_sources(),
        "bookmarks": BOOKMARKS,
        "styles": [
            "学术严谨",
            "商务简约",
            "科技感",
            "清新",
            "国风",
            "手绘",
            "杂志风",
            "暗色高端",
            "扁平",
            "几何",
        ],
        "colors": ["蓝", "绿", "红", "橙", "紫", "粉", "青", "灰", "黑金"],
        "kinds": [
            {"id": "template", "label": "模板"},
            {"id": "chart", "label": "图表"},
            {"id": "background", "label": "背景"},
            {"id": "asset", "label": "素材"},
            {"id": "mockup", "label": "样机"},
            {"id": "all", "label": "全部"},
        ],
    }


@app.get("/api/search")
async def api_search(
    q: str = Query("", max_length=80),
    sources: str = Query(""),
    kind: str = Query("template"),
    scene: str = Query(""),
    color: str = Query(""),
    style: str = Query(""),
    free: bool = Query(False),
    refresh: bool = Query(False),
):
    src = [s for s in sources.split(",") if s]
    data = await search_templates(
        q,
        sources=src,
        kind=kind,
        scene_id=scene,
        color=color,
        style=style,
        free_only=free,
        use_cache=not refresh,
    )
    return data


@app.get("/api/thumb")
async def api_thumb(url: str = Query(..., min_length=8)):
    """封面图代理：内存缓存命中直接回；未命中拉取远程 → Pillow 只在内存取色。

    Serverless 下不写磁盘（原实现把图片落到 data/thumbs/）。
    """
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(400, "invalid url")
    hit = store.thumb_get(url)
    if hit:
        data, _palette = hit
        return Response(content=data, media_type=_img_media_type(url))
    try:
        raw = await fetch_bytes(url)
    except Exception as exc:
        raise HTTPException(502, f"thumb fetch failed: {exc}") from exc
    try:
        palette = extract_from_bytes(raw)
    except Exception:
        palette = []
    store.thumb_set(url, raw, palette)
    return Response(
        content=raw,
        media_type=_img_media_type(url),
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.get("/api/palette")
async def api_palette(url: str = Query(..., min_length=8)):
    """从封面图（内存 bytes）量化 5 色并映射主题槽位，不落盘。"""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(400, "invalid url")
    hit = store.thumb_get(url)
    if hit:
        data, palette = hit
    else:
        try:
            data = await fetch_bytes(url)
        except Exception as exc:
            raise HTTPException(502, str(exc)) from exc
        try:
            palette = extract_from_bytes(data)
        except Exception:
            palette = []
        store.thumb_set(url, data, palette)
    if not palette:
        try:
            palette = extract_from_bytes(data)
        except Exception:
            palette = []
    return {"palette": palette, "theme": as_theme(palette), "family": family_of(palette[0]) if palette else ""}


@app.get("/api/favorites")
async def api_favs():
    return {"items": store.fav_list()}


@app.post("/api/favorites")
async def api_fav_add(body: FavBody):
    item = body.item
    if not item.get("id"):
        raise HTTPException(400, "missing id")
    store.fav_add(item)
    return {"ok": True}


@app.delete("/api/favorites")
async def api_fav_del(id: str = Query(...)):
    store.fav_remove(id)
    return {"ok": True}


@app.post("/api/color-board")
async def api_color_board(body: BoardBody):
    """配色卡 PPTX：python-pptx 全程在内存构建（io.BytesIO），
    再以 StreamingResponse 流式返回，全程零磁盘写入。"""
    data = build_color_board(body.query, body.theme, body.samples)  # -> bytes
    filename = "幻灯雷达-配色卡.pptx"
    disposition = f"attachment; filename*=UTF-8''{quote(filename)}"
    return StreamingResponse(
        io.BytesIO(data),
        media_type=_PPTX_MEDIA,
        headers={
            "Content-Disposition": disposition,
            "Cache-Control": "no-store",
        },
    )


# ---- 静态前端：web/ 目录通过 mount 暴露；Vercel 构建期会自动把该目录
# ---- 提升到 CDN（/static/*），函数内仍保留副本供本地/回退使用。----
app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")


@app.get("/")
async def index():
    return FileResponse(WEB_DIR / "index.html")
