"""数据源注册表。新增网站时在此挂上即可。"""

from __future__ import annotations

from scrapers.base import BaseScraper
from scrapers.firstppt import FirstPptScraper
from scrapers.fivehundred import FiveHundredScraper
from scrapers.officeplus import OfficePlusScraper
from scrapers.ppt51 import Ppt51Scraper
from scrapers.pptpai import PptPaiScraper
from scrapers.slidescarnival import SlidesCarnivalScraper
from scrapers.tretars import TretarsScraper
from scrapers.ypppt import YpPptScraper

# 用户桌面收藏夹里的站 + 能稳定抓到公开列表的补充源
BOOKMARKS = [
    {
        "id": "officeplus",
        "name": "OfficePLUS",
        "url": "https://www.officeplus.cn/",
        "blurb": "微软官方模板",
        "scrapable": True,
    },
    {
        "id": "ypppt",
        "name": "优品PPT",
        "url": "https://www.ypppt.com/",
        "blurb": "高质量免费模板",
        "scrapable": True,
    },
    {
        "id": "pptplus",
        "name": "PPT+",
        "url": "https://www.islide.cc/",
        "blurb": "插件 / 直播演示相关，站点偏客户端",
        "scrapable": False,
    },
    {
        "id": "pptpai",
        "name": "PPTMind / PPT派",
        "url": "https://www.pptpai.cn/",
        "blurb": "高端 PPT 与 Keynote",
        "scrapable": True,
    },
    {
        "id": "tretars",
        "name": "tretars",
        "url": "https://www.tretars.com/",
        "blurb": "免费 Mockup",
        "scrapable": True,
    },
    {
        "id": "500d",
        "name": "五百丁",
        "url": "https://www.500d.me/",
        "blurb": "设计师模板",
        "scrapable": True,
    },
]

_SCRAPERS: dict[str, BaseScraper] = {
    s.source_id: s
    for s in (
        YpPptScraper(),
        Ppt51Scraper(),
        FiveHundredScraper(),
        FirstPptScraper(),
        OfficePlusScraper(),
        SlidesCarnivalScraper(),
        PptPaiScraper(),
        TretarsScraper(),
    )
}


def get_scraper(source_id: str) -> BaseScraper | None:
    return _SCRAPERS.get(source_id)


def list_sources() -> list[dict]:
    out = []
    for s in _SCRAPERS.values():
        out.append(
            {
                "id": s.source_id,
                "name": s.name,
                "homepage": s.homepage,
                "note": s.note,
                "color": s.color,
                "enabled": s.enabled,
                "scrapable": True,
            }
        )
    # 无法稳定抓列表的收藏站也展示入口
    for b in BOOKMARKS:
        if b["id"] not in _SCRAPERS:
            out.append(
                {
                    "id": b["id"],
                    "name": b["name"],
                    "homepage": b["url"],
                    "note": b["blurb"],
                    "color": "#8b99a8",
                    "enabled": False,
                    "scrapable": False,
                }
            )
    return out


def scrapers_for(source_ids: list[str] | None) -> list[BaseScraper]:
    if not source_ids:
        return list(_SCRAPERS.values())
    picked = []
    for sid in source_ids:
        s = _SCRAPERS.get(sid)
        if s:
            picked.append(s)
    return picked or list(_SCRAPERS.values())
