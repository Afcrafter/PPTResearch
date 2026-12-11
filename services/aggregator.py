"""并行搜索、单飞去重、关键词优先打分、分页与调色板聚合。"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import time
from typing import Iterable

from config import PER_SOURCE_LIMIT
from scrapers.base import TemplateItem
from scrapers.registry import list_sources, scrapers_for
from services.cache import cache_get, cache_set
from services.expand import color_word_in_query, expand_query, scene_by_id
from services.palette import as_theme, family_of, merge_hints
from services.tags import infer_styles

logger = logging.getLogger("slideradar")

# 单飞表：并发同 key 搜索只抓一次上游
_inflight: dict[str, asyncio.Task] = {}

_RELATED_FALLBACK = ["人工智能", "工作汇报", "论文答辩", "科技蓝", "极简商务", "项目路演", "读书分享"]


def _cache_key(query: str, sources: Iterable[str], kind: str, scene: str, page: int) -> str:
    raw = f"{query}|{','.join(sorted(sources))}|{kind}|{scene}|p{page}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


def _score(item: TemplateItem, query: str, scene: dict | None) -> float:
    title = item.title
    ql = query.lower()
    tl = title.lower()
    score = 1.0

    # 优先保障关键词搜索精确度
    if query and query in title:
        score += 28.0
    elif ql and ql in tl:
        score += 20.0

    for tok in query.replace("，", " ").replace(",", " ").split():
        if tok and tok in title:
            score += 10.0
        elif tok and tok.lower() in tl:
            score += 6.0

    styles = set(item.styles or infer_styles(title, item.category))
    if scene:
        for t in scene.get("preferred") or []:
            if t in styles:
                score += 5.0
        for t in scene.get("avoid") or []:
            if t in styles:
                score -= 7.0

    # 可渲染封面卡显著高于无图直达条目
    if item.renderable:
        score += 14.0
    if item.is_free:
        score += 1.5
    if item.popularity:
        score += min(item.popularity / 60000.0, 5.0)
    if item.extra.get("portal"):
        score -= 22.0
    return score


async def _safe_search(scraper, query: str, limit: int, kind: str, page: int) -> tuple[str, list[TemplateItem], str, int]:
    t0 = time.perf_counter()
    try:
        items = await asyncio.wait_for(
            scraper.search(query, limit=limit, kind=kind, page=page),
            timeout=7.5,
        )
        ms = int((time.perf_counter() - t0) * 1000)
        return scraper.source_id, items or [], "", ms
    except Exception as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        logger.warning("%s failed (%dms): %s", scraper.source_id, ms, exc)
        return scraper.source_id, [], str(exc), ms


def _build_related(query: str, scene_id: str, items: list[TemplateItem]) -> list[str]:
    candidates: list[str] = []
    candidates.extend(expand_query(query, scene_id))
    for it in items[:20]:
        for tag in (it.styles or [])[:2]:
            if tag and tag != "通用":
                candidates.append(f"{query} {tag}" if len(query) <= 6 else tag)
    candidates.extend(_RELATED_FALLBACK)

    seen: set[str] = {query.strip()}
    out: list[str] = []
    for c in candidates:
        c = c.strip()
        if c and c not in seen and len(c) <= 18:
            seen.add(c)
            out.append(c)
        if len(out) >= 8:
            break
    return out


async def _fetch_search_payload(
    query: str,
    wanted: list[str],
    kind: str,
    scene_id: str,
    scene: dict | None,
    page: int,
) -> dict:
    scrapers = scrapers_for(wanted)
    queries = expand_query(query, scene_id)
    primary = queries[0]

    results = await asyncio.gather(
        *(_safe_search(s, primary, PER_SOURCE_LIMIT, kind, page) for s in scrapers)
    )

    items: list[TemplateItem] = []
    health: list[dict] = []
    seen: set[str] = set()
    any_rich = False

    for sid, found, err, ms in results:
        health.append({"id": sid, "ok": bool(found), "count": len(found), "ms": ms, "error": err})
        if len(found) >= 6:
            any_rich = True
        for it in found:
            if it.id in seen:
                continue
            seen.add(it.id)
            if not it.palette:
                it.palette = merge_hints(it.color_hints, [])
            if it.palette and not it.color_family:
                it.color_family = family_of(it.palette[0])
            items.append(it)

    for it in items:
        it.extra["_score"] = round(_score(it, query, scene), 3)

    ranked = sorted(items, key=lambda it: it.extra.get("_score", 0.0), reverse=True)
    dicts = [it.to_dict() for it in ranked]
    has_more = page < 6 and (any_rich or len(dicts) >= 8)

    return {
        "query": query,
        "page": page,
        "has_more": has_more,
        "expanded": queries,
        "related": _build_related(query, scene_id, ranked),
        "scene": scene,
        "items": dicts,
        "health": health,
        "sources": list_sources(),
        "cached": False,
        "palette_board": _board(dicts[:24]),
    }


async def search_templates(
    query: str,
    *,
    sources: list[str] | None = None,
    kind: str = "template",
    scene_id: str = "",
    color: str = "",
    style: str = "",
    free_only: bool = False,
    sort_by: str = "relevance",
    page: int = 1,
    use_cache: bool = True,
) -> dict:
    query = (query or "").strip()
    scene = scene_by_id(scene_id) if scene_id else None
    if not query and scene:
        query = scene["query"]
    if not query:
        query = "论文答辩"

    wanted = sources or []
    key = _cache_key(query, wanted, kind, scene_id, page)
    if use_cache:
        cached = cache_get(key)
        if cached:
            out = _apply_filters(cached, color, style, free_only, sort_by)
            out["cached"] = True
            return out

    task = _inflight.get(key)
    is_owner = False
    if task is None or task.done():
        task = asyncio.create_task(
            _fetch_search_payload(query, wanted, kind, scene_id, scene, page)
        )
        _inflight[key] = task
        is_owner = True

    try:
        payload = await asyncio.shield(task)
    finally:
        if is_owner and _inflight.get(key) is task:
            _inflight.pop(key, None)

    if payload.get("items"):
        cache_set(key, payload)
    return _apply_filters(payload, color, style, free_only, sort_by)


def _sort_key(sort_by: str):
    def key_fn(it: dict):
        # 第一层级永远保证：有可渲染封面卡在上方，无图/直达入口条目在下方
        tier = 1 if it.get("renderable") else 0
        rel = float((it.get("extra") or {}).get("_score") or 0.0)
        if sort_by == "popular":
            return (tier, int(it.get("popularity") or 0), rel)
        if sort_by == "free":
            return (tier, 1 if it.get("is_free") else 0, rel)
        if sort_by == "source":
            return (tier, it.get("source") or "", -rel)
        return (tier, rel)

    return key_fn


def _apply_filters(payload: dict, color: str, style: str, free_only: bool, sort_by: str = "relevance") -> dict:
    items = list(payload.get("items") or [])
    if free_only:
        items = [x for x in items if x.get("is_free")]
    if color:
        color_set = [c.strip() for c in color.split(",") if c.strip()]
        if "黄" in color_set and "橙" not in color_set:
            color_set.append("橙")
        items = [
            x
            for x in items
            if x.get("color_family") in color_set or any(c in (x.get("title") or "") for c in color_set)
        ]
    if style:
        style_set = {s.strip() for s in style.split(",") if s.strip()}
        items = [
            x
            for x in items
            if style_set.intersection(x.get("styles") or []) or style_set.intersection(x.get("tags") or [])
        ]

    reverse = sort_by != "source"
    if sort_by == "source":
        # keep renderable tier descending while source ascending
        renderable_first = sorted([x for x in items if x.get("renderable")], key=lambda x: (x.get("source") or "", -float((x.get("extra") or {}).get("_score") or 0.0)))
        non_renderable = sorted([x for x in items if not x.get("renderable")], key=lambda x: (x.get("source") or ""))
        items = renderable_first + non_renderable
    else:
        items = sorted(items, key=_sort_key(sort_by), reverse=reverse)

    out = dict(payload)
    out["sort"] = sort_by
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
    top_family = max(families, key=families.get) if families else "橙"
    theme = as_theme(swatches[:5] or ["#ea580c", "#1c1917", "#fef3c7", "#f59e0b", "#fb923c"])
    return {
        "families": sorted(families.items(), key=lambda kv: -kv[1]),
        "top_family": top_family,
        "theme": theme,
        "advice": _advice(top_family, items),
    }


def _advice(family: str, items: list[dict]) -> str:
    n = len(items)
    if n == 0:
        return "这一轮没有抓到结果，可尝试更换更精简的核心关键词或点击上方相关搜索。"
    styles = []
    for it in items[:12]:
        styles.extend(it.get("styles") or [])
    common = max(set(styles), key=styles.count) if styles else "简约"
    return (
        f"当前批次以 {family} 色调居多，风格偏向「{common}」。"
        "演示投影建议保留高对比主标题色并精简渐层数量。"
    )


def query_color_hint(query: str) -> str:
    return color_word_in_query(query)
