"""51PPT 模板网：更新勤，学生向资源多。"""

from __future__ import annotations

from urllib.parse import quote

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, soup, text_of
from services.tags import infer_color_family, infer_color_hints, infer_kind, infer_styles

BASE = "https://www.51pptmoban.com"


class Ppt51Scraper(BaseScraper):
    source_id = "ppt51"
    name = "51PPT"
    homepage = BASE
    note = "免费、风格新，几何/学术风多"
    color = "#3dd6c6"

    async def search(self, query: str, *, limit: int = 12, kind: str = "template") -> list[TemplateItem]:
        url = f"{BASE}/e/sch/index.php?keyboard={quote(query)}"
        html = await fetch_text(url)
        doc = soup(html)
        items: list[TemplateItem] = []
        seen: set[str] = set()

        # 搜索页结构：缩略图链接 + 旁边的 h2/h3 标题
        for img in doc.select("img[src*='/d/file/']"):
            parent_a = img.find_parent("a")
            if not parent_a or not parent_a.get("href"):
                continue
            href = abs_url(BASE, parent_a.get("href"))
            if href in seen:
                continue
            heading = None
            # 相邻标题
            nxt = parent_a.find_next(["h2", "h3", "strong", "b"])
            if nxt:
                heading = text_of(nxt)
            if not heading:
                heading = parent_a.get("title") or text_of(parent_a)
            if not heading or len(heading) < 4:
                continue
            seen.add(href)
            thumb = abs_url(BASE, img.get("src"))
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
            items.append(item)
            if len(items) >= limit:
                break
        return items
