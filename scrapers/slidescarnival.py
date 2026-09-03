"""SlidesCarnival：欧美免费模板，版式新，不像国内站那么同质。"""

from __future__ import annotations

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, soup, text_of
from services.tags import infer_color_family, infer_color_hints, infer_styles

BASE = "https://www.slidescarnival.com"

TAG_MAP = {
    "答辩": "education",
    "论文": "education",
    "开题": "education",
    "课件": "education",
    "教育": "education",
    "读书": "education",
    "科技": "technology",
    "人工智能": "technology",
    "数据": "technology",
    "商务": "business",
    "汇报": "business",
    "路演": "business",
    "医疗": "medical",
    "实验": "science",
}


class SlidesCarnivalScraper(BaseScraper):
    source_id = "carnival"
    name = "SlidesCarnival"
    homepage = BASE
    note = "免费欧美版式，配色干净，适合想换风格"
    color = "#ff6b6b"

    async def search(self, query: str, *, limit: int = 12, kind: str = "template") -> list[TemplateItem]:
        tag = "education"
        for zh, en in TAG_MAP.items():
            if zh in (query or ""):
                tag = en
                break
        urls = [
            f"{BASE}/tag/{tag}/",
            f"{BASE}/category/free-templates/powerpoint-templates",
            BASE,
        ]
        html = ""
        for u in urls:
            try:
                html = await fetch_text(u)
                if html and "template" in html.lower():
                    break
            except Exception:
                continue
        if not html:
            return []
        doc = soup(html)
        items: list[TemplateItem] = []
        seen: set[str] = set()
        for art in doc.select("article, .post, .template, li"):
            a = art.find("a", href=True)
            if not a:
                continue
            href = abs_url(BASE, a.get("href"))
            if "slidescarnival.com" not in href or href in seen:
                continue
            title = art.find(["h2", "h3", "h1"])
            title_text = text_of(title) or a.get("title") or text_of(a)
            if not title_text or len(title_text) < 8:
                continue
            if any(x in title_text.lower() for x in ("blog", "filter", "download", "log in")):
                continue
            seen.add(href)
            img = art.find("img")
            thumb = abs_url(BASE, (img.get("src") or img.get("data-src") or img.get("data-lazy-src")) if img else "")
            items.append(
                TemplateItem(
                    source=self.source_id,
                    source_id=href.rstrip("/").rsplit("/", 1)[-1][:40],
                    title=title_text,
                    url=href,
                    thumbnail=thumb,
                    tags=infer_styles(title_text) or ["扁平"],
                    styles=infer_styles(title_text) or ["扁平"],
                    color_hints=infer_color_hints(title_text),
                    color_family=infer_color_family(title_text),
                    is_free=True,
                    extra={"lang": "en", "tag": tag},
                )
            )
            if len(items) >= limit:
                break
        return items
