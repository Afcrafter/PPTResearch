"""51PPT 模板网：高频更新，直取高频频道列表 + 本地关键词优选。"""

from __future__ import annotations

import asyncio

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, soup
from services.tags import infer_color_family, infer_color_hints, infer_kind, infer_styles

BASE = "https://www.51pptmoban.com"

_CAT_RULES: list[tuple[tuple[str, ...], str]] = [
    (("答辩", "论文", "开题", "毕业", "学术"), "/zhuti/lunwendabian/"),
    (("总结", "汇报", "述职", "年终", "计划", "复盘"), "/zhuti/gongzuozongjiePPTmoban/"),
    (("简约", "极简", "清新", "汇报", "读书"), "/jianyue/"),
    (("商务", "科技", "人工", "智能", "ai", "互联网", "数据", "路演", "商业"), "/shangwu/"),
]


class Ppt51Scraper(BaseScraper):
    source_id = "ppt51"
    name = "51PPT"
    homepage = BASE
    note = "免费、风格新，几何/学术风多"
    color = "#fb923c"
    supports_pagination = True

    def _choose_paths(self, query: str, kind: str) -> list[str]:
        if kind == "chart":
            return ["/tubiao/", "/ppt/"]
        if kind == "background":
            return ["/pic/", "/ppt/"]
        if kind == "asset":
            return ["/sucai/", "/ppt/"]

        ql = (query or "").lower()
        paths: list[str] = []
        for keys, path in _CAT_RULES:
            if any(k in ql for k in keys):
                if path not in paths:
                    paths.append(path)
        if "/ppt/" not in paths:
            paths.append("/ppt/")
        return paths[:2]

    def _parse(self, html: str, query: str) -> list[tuple[int, TemplateItem]]:
        doc = soup(html)
        toks = [t for t in query.replace("，", " ").split() if t]
        scored: list[tuple[int, TemplateItem]] = []
        seen: set[str] = set()

        for img in doc.select("img[src*='/d/file/']"):
            parent_a = img.find_parent("a")
            if not parent_a or not parent_a.get("href"):
                continue
            href = abs_url(BASE, parent_a.get("href"))
            if href in seen or not href.endswith(".html"):
                continue
            heading = (img.get("alt") or parent_a.get("title") or "").strip()
            if not heading or len(heading) < 4:
                continue
            seen.add(href)
            thumb = abs_url(BASE, img.get("src") or img.get("data-src"))
            hit_score = sum(10 if t in heading else (5 if t.lower() in heading.lower() else 0) for t in toks)
            item = TemplateItem(
                source=self.source_id,
                source_id=href.rsplit("/", 1)[-1].replace(".html", ""),
                title=heading,
                url=href,
                thumbnail=thumb,
                kind=infer_kind(href, heading),
                tags=infer_styles(heading),
                styles=infer_styles(heading),
                color_hints=infer_color_hints(heading),
                color_family=infer_color_family(heading),
                is_free=True,
            )
            scored.append((hit_score, item))
        return scored

    async def search(
        self,
        query: str,
        *,
        limit: int = 12,
        kind: str = "template",
        page: int = 1,
    ) -> list[TemplateItem]:
        paths = self._choose_paths(query, kind)
        urls = [
            f"{BASE}{p}" if page <= 1 else f"{BASE}{p}index_{page}.html"
            for p in paths
        ]
        htmls = await asyncio.gather(*(fetch_text(u) for u in urls), return_exceptions=True)

        merged: list[tuple[int, TemplateItem]] = []
        seen: set[str] = set()
        for res in htmls:
            if not isinstance(res, str) or not res:
                continue
            for sc, it in self._parse(res, query):
                if it.url not in seen:
                    seen.add(it.url)
                    merged.append((sc, it))

        merged.sort(key=lambda pair: pair[0], reverse=True)
        return [it for _, it in merged[:limit]]
