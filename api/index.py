"""幻灯雷达 SlideRadar —— FastAPI 主入口（本地直跑 + Vercel Serverless 通用）。"""

from __future__ import annotations

import asyncio
import io
import logging
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import quote, urlparse

_ROOT = Path(__file__).resolve().parent.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from fastapi import FastAPI, HTTPException, Query  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import FileResponse, Response, StreamingResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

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

# 单飞去重：同 URL 缩略图与取色共用同一份下载任务，避免并发 2x 穿透上游
_thumb_inflight: dict[str, asyncio.Task] = {}


@asynccontextmanager
async def _lifespan(_: FastAPI):
    yield
    await close_client()


app = FastAPI(title="幻灯雷达 SlideRadar", version="2.0.0", lifespan=_lifespan)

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


class PalettesBody(BaseModel):
    urls: list[str] = Field(default_factory=list, max_length=28)


def _img_media_type(url: str) -> str:
    suffix = Path(urlparse(url).path).suffix.lower()
    return _IMG_TYPES.get(suffix, "application/octet-stream")


async def _load_thumb_and_palette(url: str) -> tuple[bytes, list[str]]:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(400, "invalid url")

    if store.thumb_is_failed(url):
        raise HTTPException(502, "thumb cached failure")

    hit = store.thumb_get(url)
    if hit:
        data, palette = hit
        if not palette and data:
            try:
                palette = extract_from_bytes(data)
            except Exception:
                palette = []
            store.thumb_set(url, data, palette)
        return data, palette

    async def _worker() -> tuple[bytes, list[str]]:
        try:
            raw = await fetch_bytes(url)
        except Exception as exc:
            store.thumb_mark_failed(url)
            raise exc
        if not raw or len(raw) < 120:
            store.thumb_mark_failed(url)
            raise ValueError("empty image payload")
        try:
            palette = extract_from_bytes(raw)
        except Exception:
            palette = []
        store.thumb_set(url, raw, palette)
        return raw, palette

    task = _thumb_inflight.get(url)
    is_owner = False
    if task is None or task.done():
        task = asyncio.create_task(_worker())
        _thumb_inflight[url] = task
        is_owner = True

    try:
        return await asyncio.shield(task)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(502, f"thumb fetch failed: {exc}") from exc
    finally:
        if is_owner and _thumb_inflight.get(url) is task:
            _thumb_inflight.pop(url, None)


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
        "sorts": [
            {"id": "relevance", "label": "关键词优先"},
            {"id": "popular", "label": "热度优先"},
            {"id": "free", "label": "免费优先"},
            {"id": "source", "label": "来源分组"},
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
    sort: str = Query("relevance"),
    page: int = Query(1, ge=1, le=10),
    refresh: bool = Query(False),
):
    src = [s for s in sources.split(",") if s]
    return await search_templates(
        q,
        sources=src,
        kind=kind,
        scene_id=scene,
        color=color,
        style=style,
        free_only=free,
        sort_by=sort,
        page=page,
        use_cache=not refresh,
    )


@app.get("/api/thumb")
async def api_thumb(url: str = Query(..., min_length=8)):
    data, _ = await _load_thumb_and_palette(url)
    return Response(
        content=data,
        media_type=_img_media_type(url),
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.get("/api/palette")
async def api_palette(url: str = Query(..., min_length=8)):
    _data, palette = await _load_thumb_and_palette(url)
    return {
        "palette": palette,
        "theme": as_theme(palette),
        "family": family_of(palette[0]) if palette else "",
    }


@app.post("/api/palettes")
async def api_palettes_batch(body: PalettesBody):
    """单次批量取色 + 预热封面缓存：消除前端 16+ 并发 HTTP 队列阻塞。"""
    urls = [u for u in body.urls if u.startswith(("http://", "https://"))][:24]
    sem = asyncio.Semaphore(8)

    async def one(u: str) -> tuple[str, dict]:
        async with sem:
            try:
                _data, pal = await asyncio.wait_for(_load_thumb_and_palette(u), timeout=6.0)
                return u, {
                    "ok": bool(pal) or bool(_data),
                    "palette": pal,
                    "theme": as_theme(pal) if pal else {},
                    "family": family_of(pal[0]) if pal else "",
                }
            except Exception:
                return u, {"ok": False, "palette": [], "theme": {}, "family": ""}

    pairs = await asyncio.gather(*(one(u) for u in urls))
    return {"palettes": dict(pairs)}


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
    data = build_color_board(body.query, body.theme, body.samples)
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


app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")


@app.get("/")
async def index():
    return FileResponse(WEB_DIR / "index.html")
