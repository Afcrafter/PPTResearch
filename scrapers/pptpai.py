"""PPT派：高端 PPT / Keynote 分享（对应收藏夹里 PPTMind 那一类）。"""

from __future__ import annotations

from urllib.parse import quote

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, soup, text_of
from services.tags import infer_color_family, infer_color_hints, infer_styles

BASE = "https://www.pptpai.cn"


class PptPaiScraper(BaseScraper):
    source_id = "pptpai"
    name = "PPT派"
    homepage = BASE
    note = "偏高端 PPT / Keynote，看版式和构图"
    color = "#8b7cff"

    async def search(self, query: str, *, limit: int = 12, kind: str = "template") -> list[TemplateItem]:
        urls = [
            f"{BASE}/search?keyword={quote(query)}",
            f"{BASE}/?s={quote(query)}",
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
        for a in doc.select("a[href]"):
            title = text_of(a) or a.get("title") or ""
            href = abs_url(BASE, a.get("href"))
            if href in seen:
                continue
            if not title or len(title) < 6:
                continue
            if not any(k in title for k in ("PPT", "Keynote", "模板", "图形", "演示")):
                continue
            if any(k in title for k in ("登录", "注册", "会员", "关于")):
                continue
            seen.add(href)
            img = a.find("img")
            if not img:
                parent = a.find_parent(["div", "li", "article"])
                img = parent.find("img") if parent else None
            items.append(
                TemplateItem(
                    source=self.source_id,
                    source_id=href.rstrip("/").rsplit("/", 1)[-1][:40],
                    title=title,
                    url=href,
                    thumbnail=abs_url(BASE, img.get("src") if img else ""),
                    tags=infer_styles(title) or ["暗色高端"],
                    styles=infer_styles(title) or ["暗色高端"],
                    color_hints=infer_color_hints(title),
                    color_family=infer_color_family(title),
                    is_free=False,
                    extra={"format": "PPT/Keynote"},
                )
            )
            if len(items) >= limit:
                break
        return items
