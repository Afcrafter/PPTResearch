"""共享 HTTP 客户端：连接池复用、分离超时、单飞去重与主机熔断器。"""

from __future__ import annotations

import asyncio
import os
import time
from typing import Optional
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

from config import CIRCUIT_COOLDOWN, CONNECT_TIMEOUT, READ_TIMEOUT, USER_AGENT

_direct: Optional[httpx.AsyncClient] = None
_proxied: Optional[httpx.AsyncClient] = None
_lock = asyncio.Lock()

# 主机熔断：host -> disabled_until (monotonic seconds)
_circuit_open_until: dict[str, float] = {}
_host_fail_streak: dict[str, int] = {}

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
    timeout = httpx.Timeout(connect=CONNECT_TIMEOUT, read=READ_TIMEOUT, write=4.0, pool=2.0)
    limits = httpx.Limits(max_keepalive_connections=40, max_connections=80, keepalive_expiry=30.0)
    kwargs = dict(
        headers=HEADERS,
        follow_redirects=True,
        timeout=timeout,
        limits=limits,
        verify=True,
        trust_env=trust_env,
    )
    if trust_env:
        proxy = _proxy_url() or ""
        if proxy.lower().startswith("socks"):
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


def _host_of(url: str) -> str:
    return (urlparse(url).hostname or "").lower()


def is_circuit_open(url: str) -> bool:
    host = _host_of(url)
    until = _circuit_open_until.get(host, 0.0)
    if until > time.monotonic():
        return True
    if host in _circuit_open_until:
        _circuit_open_until.pop(host, None)
    return False


def _record_success(url: str) -> None:
    host = _host_of(url)
    _host_fail_streak.pop(host, None)
    _circuit_open_until.pop(host, None)


def _record_failure(url: str, exc: Exception, *, immediate: bool = False) -> None:
    host = _host_of(url)
    streak = _host_fail_streak.get(host, 0) + 1
    _host_fail_streak[host] = streak
    # 单次超时 / TLS 失败立即熔断，避免后续搜索卡死 5-15 秒
    is_timeout = isinstance(exc, (httpx.TimeoutException, asyncio.TimeoutError))
    if immediate or is_timeout or streak >= 2:
        _circuit_open_until[host] = time.monotonic() + CIRCUIT_COOLDOWN


async def _request(url: str, *, headers: Optional[dict[str, str]] = None, bypass_circuit: bool = False) -> httpx.Response:
    if not bypass_circuit and is_circuit_open(url):
        raise RuntimeError(f"circuit open for {_host_of(url)}")

    direct, proxied = await get_clients()
    has_proxy = bool(_proxy_url())
    if _prefer_direct(url):
        # 国内站纯直连，绝不二次代理重试造成 2x 超时
        order = [direct]
    else:
        order = [proxied, direct] if has_proxy else [direct]

    last_exc: Exception | None = None
    parsed = urlparse(url)
    host_l = (parsed.hostname or "").lower()
    if host_l.endswith("1ppt.com"):
        referer = "https://www.1ppt.com/"
    elif host_l.endswith("51pptmoban.com"):
        referer = "https://www.51pptmoban.com/"
    elif host_l.endswith("ypppt.com"):
        referer = "https://www.ypppt.com/"
    elif host_l.endswith("500d.me"):
        referer = "https://www.500d.me/"
    elif host_l.endswith("pptpai.cn"):
        referer = "https://www.pptpai.cn/"
    else:
        referer = f"{parsed.scheme}://{parsed.netloc}/"
    req_headers = {"Referer": referer}
    if headers:
        req_headers.update(headers)

    for client in order:
        try:
            resp = await client.get(url, headers=req_headers)
            resp.raise_for_status()
            _record_success(url)
            return resp
        except httpx.HTTPStatusError as exc:
            last_exc = exc
            # 4xx 页面错误无需跨通道重试
            if 400 <= exc.response.status_code < 500:
                break
            continue
        except Exception as exc:
            last_exc = exc
            continue

    if last_exc:
        if not bypass_circuit:
            _record_failure(url, last_exc)
        raise last_exc
    raise RuntimeError(f"request failed: {url}")


async def fetch_text(
    url: str,
    *,
    encoding: Optional[str] = None,
    headers: Optional[dict[str, str]] = None,
    bypass_circuit: bool = False,
) -> str:
    resp = await _request(url, headers=headers, bypass_circuit=bypass_circuit)
    if encoding:
        return resp.content.decode(encoding, errors="replace")
    raw = resp.content
    for enc in (resp.encoding, "utf-8", "gbk", "gb2312"):
        if not enc:
            continue
        try:
            text = raw.decode(enc)
            if enc.startswith("utf") and "" in text[:500] and "模板" not in text:
                continue
            return text
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


async def fetch_bytes(url: str) -> bytes:
    # 缩略图 CDN 独立容错，不因某一张图片 404 熔断整个域名
    resp = await _request(url, bypass_circuit=True)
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
        return f"{parsed.scheme or 'https'}:{href}"
    return urljoin(base, href)


def text_of(node) -> str:
    if node is None:
        return ""
    # 不要用空格拼接子标签，否则搜索高亮会把「论文答辩」拆成「论文 答辩」
    return " ".join(node.get_text("", strip=False).split())
