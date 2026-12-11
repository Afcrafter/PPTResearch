"""优品 PPT：免费模板，搜索页稳定且支持分页。"""

from __future__ import annotations

from urllib.parse import quote

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, soup, text_of
from services.tags import infer_color_family, infer_color_hints, infer_kind, infer_styles, popularity_from_text

BASE = "https://www.ypppt.com"


class YpPptScraper(BaseScraper):
    source_id = "ypppt"
    name = "优品PPT"
    homepage = BASE
    note = "免费、分类细，答辩/开题很齐"
    color = "#f97316"
    supports_pagination = True

    def _parse(self, html: str, limit: int, kind: str) -> list[TemplateItem]:
        doc = soup(html)
        items: list[TemplateItem] = []
        seen: set[str] = set()
        for li in doc.select("ul.posts li"):
            a = li.select_one("a.p-title") or li.find("a")
            if not a or not a.get("href"):
                continue
            href = abs_url(BASE, a.get("href"))
            if href in seen:
                continue
            title = text_of(a)
            if not title:
                continue
            img = li.find("img")
            thumb = abs_url(BASE, (img.get("src") or img.get("data-src")) if img else "")
            cat = text_of(li.select_one("a[href*='/moban/']"))
            pop = popularity_from_text(text_of(li))
            item = TemplateItem(
                source=self.source_id,
                source_id=href.rsplit("/", 1)[-1].replace(".html", ""),
                title=title,
                url=href,
                thumbnail=thumb,
                category=cat,
                kind=infer_kind(href, title, kind if kind != "all" else self.kind_default),
                tags=infer_styles(title, cat),
                styles=infer_styles(title, cat),
                color_hints=infer_color_hints(title),
                color_family=infer_color_family(title),
                is_free=True,
                popularity=pop,
            )
            seen.add(href)
            items.append(item)
            if len(items) >= limit:
                break
        return items

    async def search(
        self,
        query: str,
        *,
        limit: int = 12,
        kind: str = "template",
        page: int = 1,
    ) -> list[TemplateItem]:
        if page <= 1:
            url = f"{BASE}/p/search.php?kwtype=1&q={quote(query)}"
        else:
            url = (
                f"{BASE}/p/search.php?keyword={quote(query)}"
                f"&searchtype=titlekeyword&kwtype=0&pagesize=21&typeid=0&PageNo={page}"
            )
        html = await fetch_text(url)
        items = self._parse(html, limit, kind)
        # 若搜索结果已到底但仍在翻页，回落到优品热门列表页补充更多可渲染封面
        if page > 1 and not items:
            fallback_url = f"{BASE}/moban/list-{page}.html"
            try:
                html_fb = await fetch_text(fallback_url)
                items = self._parse(html_fb, limit, kind)
            except Exception:
                pass
        return items
