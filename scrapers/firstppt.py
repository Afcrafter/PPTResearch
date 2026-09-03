"""第一 PPT：老牌免费站，编码常为 GBK。"""

from __future__ import annotations

from urllib.parse import quote

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, soup, text_of
from services.tags import infer_color_family, infer_color_hints, infer_kind, infer_styles

BASE = "https://www.1ppt.com"


class FirstPptScraper(BaseScraper):
    source_id = "1ppt"
    name = "第一PPT"
    homepage = BASE
    note = "老牌免费站，课件和行业模板多"
    color = "#f0a202"

    async def search(self, query: str, *, limit: int = 12, kind: str = "template") -> list[TemplateItem]:
        urls = [
            f"{BASE}/plus/search.php?kwtype=0&keyword={quote(query)}&searchtype=titlekeyword",
            f"{BASE}/plus/search.php?keyword={quote(query)}",
        ]
        html = ""
        for u in urls:
            try:
                html = await fetch_text(u, encoding="gbk")
                if "搜索" in html or "模板" in html or "ppt" in html.lower():
                    break
            except Exception:
                continue
        if not html:
            return []
        doc = soup(html)
        items: list[TemplateItem] = []
        seen: set[str] = set()
        for a in doc.select("a[href]"):
            href = a.get("href") or ""
            title = text_of(a) or a.get("title") or ""
            href_l = href.lower()
            if not any(p in href_l for p in ("/article/", "/moban/", "/plus/", "/ppt/", ".html")):
                continue
            if any(skip in title for skip in ("首页", "登录", "注册", "关于我们", "网站地图")):
                continue
            full = abs_url(BASE, href)
            if full in seen or len(title) < 4:
                continue
            seen.add(full)
            img = a.find("img")
            if not img:
                parent = a.find_parent(["li", "div", "dl", "td"])
                img = parent.find("img") if parent else None
            thumb = abs_url(BASE, img.get("src") if img else "")
            items.append(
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
                )
            )
            if len(items) >= limit:
                break
        return items
