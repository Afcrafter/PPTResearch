"""共享 HTTP 客户端：超时、编码、绝对 URL。国内站直连，国外站走系统代理。"""

from __future__ import annotations

import asyncio
import os
from typing import Optional
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

from config import REQUEST_TIMEOUT, USER_AGENT

_direct: Optional[httpx.AsyncClient] = None
_proxied: Optional[httpx.AsyncClient] = None
_lock = asyncio.Lock()

HEADERS = {
    "User-Agent": USER_AGENT,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Cache-Control": "no-cache",
}

CN_HOSTS = (
    "ypppt.com",
    "51pptmoban.com",
    "500d.me",
    "1ppt.com",
    "officeplus.cn",
    "pptpai.cn",
    "islide.cc",
    "woodo.cn",
)


def _proxy_url() -> Optional[str]:
    for key in ("HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "https_proxy", "http_proxy", "all_proxy"):
        val = os.environ.get(key)
        if val:
            return val
    return None


async def _make(trust_env: bool) -> httpx.AsyncClient:
    kwargs = dict(
        headers=HEADERS,
        follow_redirects=True,
        timeout=httpx.Timeout(REQUEST_TIMEOUT),
        verify=True,
        trust_env=trust_env,
    )
    # 有 SOCKS 环境变量但没装 socksio 时，退回直连
    if trust_env:
        proxy = _proxy_url() or ""
        if proxy.lower().startswith("socks") :
            try:
                import socksio  # noqa: F401
            except ImportError:
                kwargs["trust_env"] = False
    return httpx.AsyncClient(**kwargs)


async def get_clients() -> tuple[httpx.AsyncClient, httpx.AsyncClient]:
    global _direct, _proxied
    if _direct is None or _proxied is None:
        async with _lock:
            if _direct is None:
                _direct = await _make(False)
            if _proxied is None:
                _proxied = await _make(True)
    return _direct, _proxied


async def get_client() -> httpx.AsyncClient:
    direct, proxied = await get_clients()
    return proxied if _proxy_url() else direct


async def close_client() -> None:
    global _direct, _proxied
    for c in (_direct, _proxied):
        if c is not None:
            await c.aclose()
    _direct = None
    _proxied = None


def _prefer_direct(url: str) -> bool:
    host = urlparse(url).hostname or ""
    return any(host.endswith(h) for h in CN_HOSTS)


async def _request(url: str) -> httpx.Response:
    direct, proxied = await get_clients()
    order = [direct, proxied] if _prefer_direct(url) else [proxied, direct]
    last_exc: Exception | None = None
    for client in order:
        try:
            resp = await client.get(url)
            resp.raise_for_status()
            return resp
        except Exception as exc:
            last_exc = exc
            continue
    if last_exc:
        raise last_exc
    raise RuntimeError(f"request failed: {url}")


async def fetch_text(url: str, *, encoding: Optional[str] = None) -> str:
    resp = await _request(url)
    if encoding:
        return resp.content.decode(encoding, errors="replace")
    raw = resp.content
    for enc in (resp.encoding, "utf-8", "gbk", "gb2312"):
        if not enc:
            continue
        try:
            text = raw.decode(enc)
            if enc.startswith("utf") and "�" in text[:500] and "模板" not in text:
                continue
            return text
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


async def fetch_bytes(url: str) -> bytes:
    resp = await _request(url)
    return resp.content


def soup(html: str) -> BeautifulSoup:
    return BeautifulSoup(html, "lxml")


def abs_url(base: str, href: Optional[str]) -> str:
    if not href:
        return ""
    href = href.strip()
    if href.startswith("data:"):
        return ""
    if href.startswith("//"):
        parsed = urlparse(base)
        return f"{parsed.scheme}:{href}"
    return urljoin(base, href)


def text_of(node) -> str:
    if node is None:
        return ""
    # 不要用空格拼接子标签，否则搜索高亮会把「论文答辩」拆成「论文 答辩」
    return " ".join(node.get_text("", strip=False).split())
