"""优品 PPT：免费模板，搜索页稳定。"""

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
    color = "#5b8def"

    async def search(self, query: str, *, limit: int = 12, kind: str = "template") -> list[TemplateItem]:
        url = f"{BASE}/p/search.php?kwtype=1&q={quote(query)}"
        html = await fetch_text(url)
        doc = soup(html)
        items: list[TemplateItem] = []
        for li in doc.select("ul.posts li"):
            a = li.select_one("a.p-title") or li.find("a")
            if not a or not a.get("href"):
                continue
            title = text_of(a)
            href = abs_url(BASE, a.get("href"))
            img = li.find("img")
            thumb = abs_url(BASE, img.get("src") if img else "")
            cat = text_of(li.select_one("a[href*='/moban/']"))
            pop = popularity_from_text(text_of(li))
            item = TemplateItem(
                source=self.source_id,
                source_id=href.rsplit("/", 1)[-1].replace(".html", ""),
                title=title,
                url=href,
                thumbnail=thumb,
                category=cat,
                kind=infer_kind(href, title, self.kind_default),
                tags=infer_styles(title, cat),
                styles=infer_styles(title, cat),
                color_hints=infer_color_hints(title),
                color_family=infer_color_family(title),
                is_free=True,
                popularity=pop,
            )
            if kind != "all" and item.kind not in (kind, "template") and kind == "template":
                # 模板模式不过度过滤，优品搜索结果大多是模板
                pass
            items.append(item)
            if len(items) >= limit:
                break
        return items
