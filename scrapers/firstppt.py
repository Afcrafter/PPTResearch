"""第一 PPT：老牌免费站（GB2312），分类页高并发 + 本地关键词优选，避开失效旧搜索接口。"""

from __future__ import annotations

import asyncio

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, soup, text_of
from services.tags import infer_color_family, infer_color_hints, infer_kind, infer_styles

BASE = "https://www.1ppt.com"

_CAT_MAP: list[tuple[tuple[str, ...], str]] = [
    (("商务", "科技", "人工", "智能", "ai", "互联网", "汇报", "总结", "计划", "答辩"), "shangwu"),
    (("简洁", "极简", "学术", "论文", "开题"), "jianjie"),
    (("淡雅", "清新", "读书", "文艺", "植物"), "danya"),
    (("艺术", "设计", "杂志", "创意", "国风"), "yishu"),
    (("自然", "环保", "绿色", "生态"), "ziran"),
    (("卡通", "手绘", "教育", "课件"), "katong"),
]


class FirstPptScraper(BaseScraper):
    source_id = "1ppt"
    name = "第一PPT"
    homepage = BASE
    note = "老牌免费站，封面清晰且下载稳定"
    color = "#f59e0b"
    supports_pagination = True

    def _urls(self, query: str, kind: str, page: int) -> list[str]:
        ql = (query or "").lower()
        cats: list[str] = []
        for keys, slug in _CAT_MAP:
            if any(k in ql for k in keys):
                if slug not in cats:
                    cats.append(slug)
        if not cats:
            cats = ["shangwu", "jianjie"]

        urls: list[str] = []
        if kind == "chart":
            urls.append(f"{BASE}/tubiao/" if page <= 1 else f"{BASE}/tubiao/ppt_tubiao_{page}.html")
        elif kind == "background":
            urls.append(f"{BASE}/beijing/" if page <= 1 else f"{BASE}/beijing/ppt_beijing_{page}.html")
        else:
            if page <= 1:
                urls.append(f"{BASE}/")
            for slug in cats[:2]:
                urls.append(
                    f"{BASE}/moban/{slug}/"
                    if page <= 1
                    else f"{BASE}/moban/{slug}/ppt_{slug}_{page}.html"
                )
        return urls[:2]

    def _parse(self, html: str, query: str) -> list[tuple[int, TemplateItem]]:
        doc = soup(html)
        toks = [t for t in query.replace("，", " ").split() if t]
        out: list[tuple[int, TemplateItem]] = []
        seen: set[str] = set()

        for a in doc.select("a[href*='/article/']"):
            href = a.get("href") or ""
            img = a.find("img")
            if not img:
                continue
            title = (a.get("title") or img.get("alt") or text_of(a) or "").strip()
            if not title or len(title) < 4:
                continue
            full = abs_url(BASE, href)
            if full in seen:
                continue
            thumb = abs_url(BASE, img.get("src") or img.get("data-src"))
            if not thumb:
                continue
            seen.add(full)
            score = sum(12 if t in title else (6 if t.lower() in title.lower() else 0) for t in toks)
            out.append(
                (
                    score,
                    TemplateItem(
                        source=self.source_id,
                        source_id=full.rsplit("/", 1)[-1].replace(".html", ""),
                        title=title,
                        url=full,
                        thumbnail=thumb,
                        kind=infer_kind(full, title),
                        tags=infer_styles(title),
                        styles=infer_styles(title),
                        color_hints=infer_color_hints(title),
                        color_family=infer_color_family(title),
                        is_free=True,
                    ),
                )
            )
        return out

    async def search(
        self,
        query: str,
        *,
        limit: int = 12,
        kind: str = "template",
        page: int = 1,
    ) -> list[TemplateItem]:
        urls = self._urls(query, kind, page)
        htmls = await asyncio.gather(*(fetch_text(u, encoding="gbk") for u in urls), return_exceptions=True)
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
