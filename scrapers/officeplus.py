"""OfficePLUS：微软官方模板站。优先 JSON，失败则给深链入口卡。"""

from __future__ import annotations

import json
import re
from urllib.parse import quote

from scrapers.base import BaseScraper, TemplateItem
from scrapers.http_client import abs_url, fetch_text, get_client, soup, text_of
from services.tags import infer_color_family, infer_color_hints, infer_styles

BASE = "https://www.officeplus.cn"


class OfficePlusScraper(BaseScraper):
    source_id = "officeplus"
    name = "OfficePLUS"
    homepage = BASE
    note = "微软官方，质量稳，课堂观感正规"
    color = "#d83b01"

    async def search(self, query: str, *, limit: int = 12, kind: str = "template") -> list[TemplateItem]:
        items = await self._from_html(query, limit)
        if items:
            return items
        items = await self._from_api(query, limit)
        if items:
            return items
        # 保底：至少给一张能跳进官网搜索的卡片
        return [
            TemplateItem(
                source=self.source_id,
                source_id="portal",
                title=f"在 OfficePLUS 搜索「{query}」",
                url=f"{BASE}/PPT/?keywords={quote(query)}",
                thumbnail="",
                tags=["官方入口"],
                styles=["商务简约"],
                is_free=True,
                extra={"portal": True},
            )
        ]

    async def _from_html(self, query: str, limit: int) -> list[TemplateItem]:
        url = f"{BASE}/PPT/?keywords={quote(query)}"
        try:
            html = await fetch_text(url)
        except Exception:
            return []
        items: list[TemplateItem] = []
        # Next/前端状态
        for pat in (
            r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>',
            r"window\.__INITIAL_STATE__\s*=\s*(\{.*?\});",
        ):
            m = re.search(pat, html, re.S)
            if not m:
                continue
            try:
                data = json.loads(m.group(1))
            except json.JSONDecodeError:
                continue
            items.extend(self._walk_json(data, query, limit))
            if items:
                return items[:limit]

        doc = soup(html)
        for a in doc.select("a[href]"):
            href = a.get("href") or ""
            title = text_of(a) or a.get("title") or ""
            if not title or len(title) < 4:
                continue
            if not any(k in href.lower() for k in ("/ppt/", "/template", "detail")):
                continue
            if any(skip in title for skip in ("登录", "会员", "下载插件", "首页")):
                continue
            img = a.find("img")
            full = abs_url(BASE, href)
            items.append(
                TemplateItem(
                    source=self.source_id,
                    source_id=full.rsplit("/", 1)[-1][:40],
                    title=title[:80],
                    url=full,
                    thumbnail=abs_url(BASE, img.get("src") if img else ""),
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

    async def _from_api(self, query: str, limit: int) -> list[TemplateItem]:
        client = await get_client()
        candidates = [
            f"{BASE}/api/template/search?keyword={quote(query)}&page=1&pageSize={limit}",
            f"{BASE}/api/rl/template/list?keywords={quote(query)}&pageIndex=1&pageSize={limit}",
        ]
        for url in candidates:
            try:
                resp = await client.get(url, headers={"Accept": "application/json"})
                if resp.status_code != 200:
                    continue
                data = resp.json()
            except Exception:
                continue
            items = self._walk_json(data, query, limit)
            if items:
                return items[:limit]
        return []

    def _walk_json(self, data, query: str, limit: int) -> list[TemplateItem]:
        found: list[TemplateItem] = []

        def rec(node):
            if len(found) >= limit:
                return
            if isinstance(node, dict):
                title = node.get("title") or node.get("name") or node.get("templateName")
                cover = node.get("cover") or node.get("image") or node.get("img") or node.get("thumbnail")
                link = node.get("url") or node.get("link") or node.get("pcUrl")
                tid = node.get("id") or node.get("templateId")
                if title and (cover or link):
                    href = abs_url(BASE, str(link or f"/PPT/Detail/{tid}"))
                    found.append(
                        TemplateItem(
                            source=self.source_id,
                            source_id=str(tid or href[-24:]),
                            title=str(title),
                            url=href,
                            thumbnail=abs_url(BASE, str(cover or "")),
                            tags=infer_styles(str(title)),
                            styles=infer_styles(str(title)),
                            color_hints=infer_color_hints(str(title)),
                            color_family=infer_color_family(str(title)),
                            is_free=True,
                        )
                    )
                for v in node.values():
                    rec(v)
            elif isinstance(node, list):
                for v in node:
                    rec(v)

        rec(data)
        return found
