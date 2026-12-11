"""OfficePLUS：微软官方模板站。快速检测官方入口，不可直接渲染时归入文末直达条目。"""

from __future__ import annotations

from urllib.parse import quote

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, soup, text_of
from services.tags import infer_color_family, infer_color_hints, infer_styles

BASE = "https://www.officeplus.cn"


class OfficePlusScraper(BaseScraper):
    source_id = "officeplus"
    name = "OfficePLUS"
    homepage = BASE
    note = "微软官方直达入口，质量稳妥"
    color = "#ea580c"

    async def search(
        self,
        query: str,
        *,
        limit: int = 12,
        kind: str = "template",
        page: int = 1,
    ) -> list[TemplateItem]:
        # 只在首页给官方检索深链，避免无限翻页重复出现无图条目
        if page > 1:
            return []
        try:
            html = await fetch_text(f"{BASE}/PPT/template/")
            doc = soup(html)
            items: list[TemplateItem] = []
            for a in doc.select("a[href*='/PPT/']"):
                img = a.find("img")
                if not img:
                    continue
                thumb = abs_url(BASE, img.get("src") or img.get("data-src"))
                title = (text_of(a) or a.get("title") or img.get("alt") or "").strip()
                if not thumb or len(title) < 4:
                    continue
                href = abs_url(BASE, a.get("href"))
                items.append(
                    TemplateItem(
                        source=self.source_id,
                        source_id=href.rsplit("/", 1)[-1][:40],
                        title=title[:80],
                        url=href,
                        thumbnail=thumb,
                        tags=infer_styles(title),
                        styles=infer_styles(title),
                        color_hints=infer_color_hints(title),
                        color_family=infer_color_family(title),
                        is_free=True,
                    )
                )
                if len(items) >= limit:
                    return items
        except Exception:
            pass

        return [
            TemplateItem(
                source=self.source_id,
                source_id="portal",
                title=f"在 OfficePLUS 官方库搜索「{query}」",
                url=f"{BASE}/PPT/template/?keywords={quote(query)}",
                thumbnail="",
                tags=["官方入口"],
                styles=["商务简约"],
                is_free=True,
                extra={"portal": True},
            )
        ]
