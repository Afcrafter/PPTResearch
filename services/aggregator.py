"""并行搜索、打分、补配色。"""

from __future__ import annotations

import asyncio
import hashlib
import logging
from typing import Iterable

from config import PER_SOURCE_LIMIT
from scrapers.base import TemplateItem
from scrapers.registry import list_sources, scrapers_for
from services.cache import cache_get, cache_set
from services.expand import color_word_in_query, expand_query, scene_by_id
from services.palette import as_theme, family_of, merge_hints
from services.tags import infer_styles

logger = logging.getLogger("slideradar")


def _cache_key(query: str, sources: Iterable[str], kind: str, scene: str) -> str:
    raw = f"{query}|{','.join(sorted(sources))}|{kind}|{scene}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


def _score(item: TemplateItem, query: str, scene: dict | None) -> float:
    title = item.title
    score = 1.0
    for tok in query.replace("，", " ").replace(",", " ").split():
        if tok and tok in title:
            score += 8
        elif tok and tok.lower() in title.lower():
            score += 5
    styles = set(item.styles or infer_styles(title, item.category))
    if scene:
        for t in scene.get("preferred") or []:
            if t in styles:
                score += 6
        for t in scene.get("avoid") or []:
            if t in styles:
                score -= 8
    if item.is_free:
        score += 1.2
    if item.thumbnail:
        score += 0.8
    if item.popularity:
        score += min(item.popularity / 80000, 4)
    if item.extra.get("portal"):
        score -= 3
    return score


async def _safe_search(scraper, query: str, limit: int, kind: str) -> tuple[str, list[TemplateItem], str]:
    try:
        items = await asyncio.wait_for(
            scraper.search(query, limit=limit, kind=kind),
            timeout=14,
        )
        return scraper.source_id, items or [], ""
    except Exception as exc:
        logger.warning("%s failed: %s", scraper.source_id, exc)
        return scraper.source_id, [], str(exc)


async def search_templates(
    query: str,
    *,
    sources: list[str] | None = None,
    kind: str = "template",
    scene_id: str = "",
    color: str = "",
    style: str = "",
    free_only: bool = False,
    use_cache: bool = True,
) -> dict:
    query = (query or "").strip()
    scene = scene_by_id(scene_id) if scene_id else None
    if not query and scene:
        query = scene["query"]
    if not query:
        query = "论文答辩"

    wanted = sources or []
    key = _cache_key(query, wanted, kind, scene_id)
    if use_cache:
        cached = cache_get(key)
        if cached:
            cached["cached"] = True
            return _apply_filters(cached, color, style, free_only)

    scrapers = scrapers_for(wanted)
    queries = expand_query(query, scene_id)
    primary = queries[0]

    tasks = [_safe_search(s, primary, PER_SOURCE_LIMIT, kind) for s in scrapers]
    results = await asyncio.gather(*tasks)

    items: list[TemplateItem] = []
    health: list[dict] = []
    seen: set[str] = set()
    for sid, found, err in results:
        health.append({"id": sid, "ok": bool(found), "count": len(found), "error": err})
        for it in found:
            if it.id in seen:
                continue
            seen.add(it.id)
            if not it.palette:
                it.palette = merge_hints(it.color_hints, [])
            if it.palette and not it.color_family:
                it.color_family = family_of(it.palette[0])
            items.append(it)

    ranked = sorted(items, key=lambda it: _score(it, query, scene), reverse=True)
    payload = {
        "query": query,
        "expanded": queries,
        "scene": scene,
        "items": [it.to_dict() for it in ranked],
        "health": health,
        "sources": list_sources(),
        "cached": False,
        "palette_board": _board([it.to_dict() for it in ranked[:24]]),
    }
    cache_set(key, payload)
    return _apply_filters(payload, color, style, free_only)


def _apply_filters(payload: dict, color: str, style: str, free_only: bool) -> dict:
    items = payload.get("items") or []
    if free_only:
        items = [x for x in items if x.get("is_free")]
    if color:
        items = [x for x in items if x.get("color_family") == color or color in (x.get("title") or "")]
    if style:
        items = [x for x in items if style in (x.get("styles") or []) or style in (x.get("tags") or [])]
    out = dict(payload)
    out["items"] = items
    out["total"] = len(items)
    out["palette_board"] = _board(items[:24])
    return out


def _board(items: list[dict]) -> dict:
    families: dict[str, int] = {}
    swatches: list[str] = []
    for it in items:
        fam = it.get("color_family") or ""
        if fam:
            families[fam] = families.get(fam, 0) + 1
        for c in it.get("palette") or []:
            if c not in swatches:
                swatches.append(c)
    top_family = max(families, key=families.get) if families else "蓝"
    theme = as_theme(swatches[:5] or ["#1e3a8a", "#3b82f6", "#e2e8f0", "#0f172a", "#38bdf8"])
    return {
        "families": sorted(families.items(), key=lambda kv: -kv[1]),
        "top_family": top_family,
        "theme": theme,
        "advice": _advice(top_family, items),
    }


def _advice(family: str, items: list[dict]) -> str:
    n = len(items)
    if n == 0:
        return "这一轮没有抓到结果。换一个更短的核心词，例如「答辩」而不是「大学生毕业设计论文答辩PPT模板」。"
    styles = []
    for it in items[:12]:
        styles.extend(it.get("styles") or [])
    common = max(set(styles), key=styles.count) if styles else "简约"
    return (
        f"这一批里 {family} 色最常见，版式偏「{common}」。"
        "课堂投影建议：浅底 + 深标题 + 一个强调色，不要三套渐变一起上。"
    )


def query_color_hint(query: str) -> str:
    return color_word_in_query(query)
