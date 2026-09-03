"""tretars：免费 Mockup / 样机，作业封面和作品展示用。"""

from __future__ import annotations

from urllib.parse import quote

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, soup, text_of
from services.expand import english_query
from services.tags import infer_styles

BASE = "https://www.tretars.com"


class TretarsScraper(BaseScraper):
    source_id = "tretars"
    name = "tretars"
    homepage = BASE
    kind_default = "mockup"
    note = "免费样机，适合作品展示页"
    color = "#e23d3d"

    async def search(self, query: str, *, limit: int = 12, kind: str = "template") -> list[TemplateItem]:
        if kind not in ("all", "mockup", "asset"):
            # 模板搜索时给少量样机即可
            limit = min(limit, 6)
        en = english_query(query)
        urls = [
            f"{BASE}/?s={quote(en)}",
            f"{BASE}/search/{quote(en)}",
            BASE,
        ]
        html = ""
        for u in urls:
            try:
                html = await fetch_text(u)
                if html:
                    break
            except Exception:
                continue
        if not html:
            return []
        doc = soup(html)
        items: list[TemplateItem] = []
        seen: set[str] = set()
        for art in doc.select("article, .post, .product, .item"):
            a = art.find("a", href=True)
            if not a:
                continue
            href = abs_url(BASE, a.get("href"))
            if href in seen:
                continue
            title = text_of(art.find(["h2", "h3", "h1"])) or a.get("title") or text_of(a)
            if not title or len(title) < 3:
                continue
            seen.add(href)
            img = art.find("img")
            items.append(
                TemplateItem(
                    source=self.source_id,
                    source_id=href.rstrip("/").rsplit("/", 1)[-1][:40],
                    title=title,
                    url=href,
                    thumbnail=abs_url(BASE, (img.get("src") or img.get("data-src")) if img else ""),
                    kind="mockup",
                    tags=["样机"] + infer_styles(title),
                    styles=infer_styles(title),
                    is_free=True,
                    extra={"mapped_query": en},
                )
            )
            if len(items) >= limit:
                break
        return items
