"""统一的模板卡片结构与爬虫基类。"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class TemplateItem:
    source: str
    source_id: str
    title: str
    url: str
    thumbnail: str = ""
    category: str = ""
    kind: str = "template"  # template | chart | background | asset | mockup
    tags: list[str] = field(default_factory=list)
    styles: list[str] = field(default_factory=list)
    color_hints: list[str] = field(default_factory=list)
    palette: list[str] = field(default_factory=list)
    color_family: str = ""
    price: str = ""
    is_free: bool = True
    page_count: str = ""
    popularity: int = 0
    extra: dict[str, Any] = field(default_factory=dict)

    @property
    def id(self) -> str:
        return f"{self.source}:{self.source_id}"

    @property
    def renderable(self) -> bool:
        return bool(self.thumbnail) and not bool(self.extra.get("portal"))

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["id"] = self.id
        data["renderable"] = self.renderable
        return data


class BaseScraper:
    source_id = "base"
    name = "未命名"
    homepage = ""
    kind_default = "template"
    enabled = True
    note = ""
    color = "#f97316"
    supports_pagination = False

    async def search(
        self,
        query: str,
        *,
        limit: int = 12,
        kind: str = "template",
        page: int = 1,
    ) -> list[TemplateItem]:
        raise NotImplementedError
