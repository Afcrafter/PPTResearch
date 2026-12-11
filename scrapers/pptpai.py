"""PPT派：高端 PPT / Keynote 模板（精准抽取 preview 封面卡与真实标题）。"""

from __future__ import annotations

import re
from urllib.parse import quote

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, soup
from services.tags import infer_color_family, infer_color_hints, infer_styles

BASE = "https://www.pptpai.cn"


class PptPaiScraper(BaseScraper):
    source_id = "pptpai"
    name = "PPT派"
    homepage = BASE
    note = "高端 PPT / Keynote 视觉稿，看版式与排版"
    color = "#8b7cff"
    supports_pagination = True

    def _parse(self, html: str, query: str) -> list[tuple[int, TemplateItem]]:
        doc = soup(html)
        toks = [t for t in query.replace("，", " ").split() if t]
        scored: list[tuple[int, TemplateItem]] = []
        seen: set[str] = set()

        for img in doc.select("img[src*='/pai_img/preview/']"):
            parent_a = img.find_parent("a")
            if not parent_a or not parent_a.get("href"):
                continue
            href = abs_url(BASE, parent_a.get("href"))
            if href in seen or not href.endswith(".html"):
                continue
            raw_title = (img.get("alt") or parent_a.get("title") or "").strip()
            title = re.sub(r"\s*[-–|]\s*PPT派\s*$", "", raw_title).strip()
            if not title or len(title) < 4:
                continue
            thumb = abs_url(BASE, img.get("src") or img.get("data-src"))
            if not thumb:
                continue
            seen.add(href)
            hit_score = sum(10 if t in title else (5 if t.lower() in title.lower() else 0) for t in toks)
            item = TemplateItem(
                source=self.source_id,
                source_id=href.rstrip("/").rsplit("/", 1)[-1].replace(".html", "")[:40],
                title=title,
                url=href,
                thumbnail=thumb,
                tags=infer_styles(title) or ["暗色高端"],
                styles=infer_styles(title) or ["暗色高端"],
                color_hints=infer_color_hints(title),
                color_family=infer_color_family(title),
                is_free=False,
                price="会员",
                extra={"format": "PPT/Keynote"},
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
        if page <= 1:
            url = f"{BASE}/?s={quote(query)}"
        elif page == 2:
            url = f"{BASE}/presentation-templates/powerpoint/"
        else:
            url = f"{BASE}/presentation-templates/keynote/"

        html = await fetch_text(url)
        if not html:
            return []
        scored = self._parse(html, query)
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [it for _, it in scored[:limit]]
