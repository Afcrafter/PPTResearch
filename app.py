"""幻灯雷达：本地聚合搜索真实 PPT 模板站。"""

from __future__ import annotations

import hashlib
import logging
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from config import CACHE_DIR, HOST, PORT, WEB_DIR
from scrapers.http_client import close_client, fetch_bytes
from scrapers.registry import BOOKMARKS, list_sources
from services import cache as store
from services.aggregator import search_templates
from services.expand import SCENES
from services.palette import as_theme, extract_from_bytes, family_of
from services.theme_board import build_color_board

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("slideradar")

app = FastAPI(title="幻灯雷达 SlideRadar", version="1.0.0")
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


@app.on_event("shutdown")
async def _shutdown():
    await close_client()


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
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(400, "invalid url")
    cached = store.thumb_get(url)
    if cached:
        path, _ = cached
        return FileResponse(path)
    try:
        raw = await fetch_bytes(url)
    except Exception as exc:
        raise HTTPException(502, f"thumb fetch failed: {exc}") from exc
    key = hashlib.sha1(url.encode("utf-8")).hexdigest()
    suffix = Path(parsed.path).suffix.lower() or ".jpg"
    if suffix not in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"}:
        suffix = ".jpg"
    path = CACHE_DIR / f"{key}{suffix}"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw)
    try:
        palette = extract_from_bytes(raw)
    except Exception:
        palette = []
    store.thumb_set(url, path, palette)
    return FileResponse(path)


@app.get("/api/palette")
async def api_palette(url: str = Query(..., min_length=8)):
    cached = store.thumb_get(url)
    if cached:
        _, palette = cached
        return {"palette": palette, "theme": as_theme(palette), "family": family_of(palette[0]) if palette else ""}
    try:
        raw = await fetch_bytes(url)
        palette = extract_from_bytes(raw)
    except Exception as exc:
        raise HTTPException(502, str(exc)) from exc
    key = hashlib.sha1(url.encode("utf-8")).hexdigest()
    path = CACHE_DIR / f"{key}.bin"
    path.write_bytes(raw)
    store.thumb_set(url, path, palette)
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
    data = build_color_board(body.query, body.theme, body.samples)
    filename = "幻灯雷达-配色卡.pptx"
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{filename}"},
    )


app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")


@app.get("/")
async def index():
    return FileResponse(WEB_DIR / "index.html")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app:app", host=HOST, port=PORT, reload=True)
