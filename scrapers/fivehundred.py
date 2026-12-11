"""五百丁：设计师模板，支持分页抓取，只抓列表不下载。"""

from __future__ import annotations

import re
from urllib.parse import quote

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, soup, text_of
from services.tags import infer_color_family, infer_color_hints, infer_styles, popularity_from_text

BASE = "https://www.500d.me"


class FiveHundredScraper(BaseScraper):
    source_id = "500d"
    name = "五百丁"
    homepage = BASE
    note = "设计师作品，观摩配色与版式构成"
    color = "#5ac18e"
    supports_pagination = True

    async def search(
        self,
        query: str,
        *,
        limit: int = 12,
        kind: str = "template",
        page: int = 1,
    ) -> list[TemplateItem]:
        url = f"{BASE}/search/?type=ppt&keyword={quote(query)}"
        if page > 1:
            url += f"&page={page}"
        html = await fetch_text(url)
        doc = soup(html)
        items: list[TemplateItem] = []
        seen: set[str] = set()
        for block in doc.select("li, .listItem, .search-item"):
            img = block.find("img")
            a = block.find("a", href=re.compile(r"/ppt/\d+"))
            if not img or not a:
                continue
            href = abs_url(BASE, a.get("href"))
            if href in seen:
                continue
            title = text_of(a) or img.get("alt") or ""
            title = re.sub(r"\s*￥[\d.]+\s*$", "", title).strip()
            if not title:
                continue
            seen.add(href)
            price_text = text_of(block)
            price = ""
            m = re.search(r"￥\s*[\d.]+", price_text)
            if m:
                price = m.group(0).replace(" ", "")
            pop = 0
            pm = re.search(r"(\d+)\s*人购买", price_text)
            if pm:
                pop = popularity_from_text(pm.group(1))
            items.append(
                TemplateItem(
                    source=self.source_id,
                    source_id=re.sub(r"\D", "", href) or href,
                    title=title,
                    url=href,
                    thumbnail=abs_url(BASE, img.get("src") or img.get("data-src")),
                    tags=infer_styles(title),
                    styles=infer_styles(title),
                    color_hints=infer_color_hints(title),
                    color_family=infer_color_family(title),
                    price=price or "付费",
                    is_free=False,
                    popularity=pop,
                    extra={"designer": "五百丁"},
                )
            )
            if len(items) >= limit:
                break
        return items
