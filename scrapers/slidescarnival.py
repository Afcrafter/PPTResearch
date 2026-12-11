"""SlidesCarnival：欧美免费模板，走快速单次请求与主机熔断保护。"""

from __future__ import annotations

from urllib.parse import quote

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, is_circuit_open, soup, text_of
from services.expand import english_query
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
    note = "欧美免费版式站（若受限则自动提供直达入口）"
    color = "#ff6b6b"

    async def search(
        self,
        query: str,
        *,
        limit: int = 12,
        kind: str = "template",
        page: int = 1,
    ) -> list[TemplateItem]:
        if page > 1 or is_circuit_open(BASE):
            return []
        tag = "education"
        for zh, en in TAG_MAP.items():
            if zh in (query or ""):
                tag = en
                break

        items: list[TemplateItem] = []
        try:
            html = await fetch_text(f"{BASE}/tag/{tag}/")
            doc = soup(html)
            seen: set[str] = set()
            for img in doc.select("img"):
                src = img.get("src") or img.get("data-src") or img.get("data-lazy-src") or ""
                if not src or "/themes/" in src or "logo" in src.lower():
                    continue
                par = img.find_parent(["article", "li", "div"])
                a = par.find("a", href=True) if par else img.find_parent("a")
                if not a:
                    continue
                href = abs_url(BASE, a.get("href"))
                if "slidescarnival.com" not in href or href in seen:
                    continue
                h = par.find(["h2", "h3", "h1"]) if par else None
                title_text = text_of(h) or a.get("title") or img.get("alt") or ""
                if not title_text or len(title_text) < 8:
                    continue
                if any(x in title_text.lower() for x in ("blog", "filter", "all templates", "log in", "open and edit")):
                    continue
                seen.add(href)
                thumb = abs_url(BASE, src)
                items.append(
                    TemplateItem(
                        source=self.source_id,
                        source_id=href.rstrip("/").rsplit("/", 1)[-1][:40],
                        title=title_text,
                        url=href,
                        thumbnail=thumb,
                        tags=infer_styles(title_text),
                        styles=infer_styles(title_text),
                        color_hints=infer_color_hints(title_text),
                        color_family=infer_color_family(title_text),
                        is_free=True,
                    )
                )
                if len(items) >= limit:
                    break
        except Exception:
            pass

        if not items:
            en = english_query(query)
            return [
                TemplateItem(
                    source=self.source_id,
                    source_id="portal",
                    title=f"在 SlidesCarnival 查看「{en}」免费模板",
                    url=f"{BASE}/tag/{tag}/?q={quote(en)}",
                    thumbnail="",
                    tags=["海外入口"],
                    styles=["简约"],
                    is_free=True,
                    extra={"portal": True},
                )
            ]
        return items
