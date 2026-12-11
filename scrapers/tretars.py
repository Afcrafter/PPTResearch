"""tretars：免费 Mockup / 样机，熔断保护 + 无图则归入直达入口，绝不拖慢主搜索。"""

from __future__ import annotations

from urllib.parse import quote

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, is_circuit_open, soup, text_of
from services.expand import english_query
from services.tags import infer_styles

BASE = "https://www.tretars.com"


class TretarsScraper(BaseScraper):
    source_id = "tretars"
    name = "tretars"
    homepage = BASE
    kind_default = "mockup"
    note = "免费样机展示（海外站点受限时自动降级为直达条目）"
    color = "#e11d48"

    async def search(
        self,
        query: str,
        *,
        limit: int = 12,
        kind: str = "template",
        page: int = 1,
    ) -> list[TemplateItem]:
        if page > 1:
            return []
        en = english_query(query)
        portal = TemplateItem(
            source=self.source_id,
            source_id="portal",
            title=f"在 tretars 搜索「{en}」免费样机",
            url=f"{BASE}/?s={quote(en)}",
            thumbnail="",
            kind="mockup",
            tags=["样机入口"],
            styles=["几何"],
            is_free=True,
            extra={"portal": True, "mapped_query": en},
        )
        if is_circuit_open(BASE):
            return [portal]

        cap = min(limit, 6) if kind not in ("all", "mockup", "asset") else limit
        try:
            html = await fetch_text(f"{BASE}/?s={quote(en)}")
        except Exception:
            return [portal]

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
            img = art.find("img")
            thumb = abs_url(BASE, (img.get("src") or img.get("data-src")) if img else "")
            if not thumb:
                continue
            seen.add(href)
            items.append(
                TemplateItem(
                    source=self.source_id,
                    source_id=href.rstrip("/").rsplit("/", 1)[-1][:40],
                    title=title,
                    url=href,
                    thumbnail=thumb,
                    kind="mockup",
                    tags=["样机"] + infer_styles(title),
                    styles=infer_styles(title),
                    is_free=True,
                    extra={"mapped_query": en},
                )
            )
            if len(items) >= cap:
                break
        return items or [portal]
