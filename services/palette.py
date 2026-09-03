"""从封面图提取 5 色配色，并映射成 PPT 主题槽位。"""

from __future__ import annotations

import colorsys
import io
from collections import Counter
from typing import Iterable

from PIL import Image

from services.tags import COLOR_HEX


def _hex(rgb: tuple[int, int, int]) -> str:
    return "#{:02x}{:02x}{:02x}".format(*rgb)


def _rgb(hex_code: str) -> tuple[int, int, int]:
    h = hex_code.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _hsl(rgb: tuple[int, int, int]) -> tuple[float, float, float]:
    r, g, b = [c / 255.0 for c in rgb]
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    return h * 360, s, l


def _dist(a: tuple[int, int, int], b: tuple[int, int, int]) -> float:
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5


def family_of(hex_code: str) -> str:
    r, g, b = _rgb(hex_code)
    h, s, l = _hsl((r, g, b))
    if s < 0.14:
        if l < 0.18:
            return "黑金"
        if l > 0.86:
            return "灰"
        return "灰"
    if l < 0.16:
        return "黑金"
    if 20 <= h < 50:
        return "橙"
    if 50 <= h < 85:
        return "橙" if s > 0.5 else "绿"
    if 85 <= h < 170:
        return "绿"
    if 170 <= h < 200:
        return "青"
    if 200 <= h < 255:
        return "蓝"
    if 255 <= h < 290:
        return "紫"
    if 290 <= h < 340:
        return "粉"
    return "红"


def contrast_text(bg: str) -> str:
    r, g, b = _rgb(bg)
    # 相对亮度
    lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
    return "#f8fafc" if lum < 0.55 else "#0f172a"


def extract_from_bytes(data: bytes, n: int = 5) -> list[str]:
    img = Image.open(io.BytesIO(data))
    img = img.convert("RGB")
    img = img.resize((96, 64), Image.Resampling.BOX)
    quantized = img.quantize(colors=18, method=Image.Quantize.MEDIANCUT)
    palette = quantized.getpalette() or []
    counts = Counter(quantized.getdata())
    ranked: list[tuple[int, tuple[int, int, int]]] = []
    for idx, freq in counts.most_common():
        base = idx * 3
        if base + 2 >= len(palette):
            continue
        rgb = (palette[base], palette[base + 1], palette[base + 2])
        h, s, l = _hsl(rgb)
        # 丢掉脏灰和极端噪点
        if 0.35 < l < 0.7 and s < 0.06:
            continue
        ranked.append((freq, rgb))

    picked: list[tuple[int, int, int]] = []
    for _, rgb in ranked:
        if any(_dist(rgb, p) < 42 for p in picked):
            continue
        picked.append(rgb)
        if len(picked) >= n:
            break
    if not picked:
        return ["#1e3a8a", "#2563eb", "#e2e8f0", "#0f172a", "#38bdf8"]
    for rgb in ((247, 248, 251), (15, 23, 42), (37, 99, 235), (14, 116, 144)):
        if len(picked) >= n:
            break
        if any(_dist(rgb, p) < 42 for p in picked):
            continue
        picked.append(rgb)
    return [_hex(p) for p in picked[:n]]


def merge_hints(hints: Iterable[str], extracted: list[str]) -> list[str]:
    out: list[str] = []
    for c in list(hints) + list(extracted):
        if not c:
            continue
        c = c.lower()
        if not c.startswith("#"):
            c = COLOR_HEX.get(c, c)
        if c not in out:
            out.append(c)
    return out[:5]


def as_theme(palette: list[str]) -> dict:
    colors = palette[:] or ["#1e3a8a", "#2563eb", "#e2e8f0", "#0f172a", "#38bdf8"]
    while len(colors) < 5:
        colors.append(colors[-1])
    # 按亮度排：最浅当背景候选，最深当标题
    ordered = sorted(colors, key=lambda c: _hsl(_rgb(c))[2], reverse=True)
    bg = ordered[0]
    title = ordered[-1]
    accent = colors[0]
    # 若背景不够浅，强制浅底，更适合课堂投影
    if _hsl(_rgb(bg))[2] < 0.78:
        bg_use = "#f7f8fb"
        title_use = title if _hsl(_rgb(title))[2] < 0.4 else "#0f172a"
    else:
        bg_use = bg
        title_use = title
    muted = ordered[len(ordered) // 2]
    return {
        "background": bg_use,
        "title": title_use,
        "body": contrast_text(bg_use) if title_use == bg_use else title_use,
        "accent": accent,
        "muted": muted,
        "text_on_accent": contrast_text(accent),
        "swatches": colors[:5],
        "family": family_of(accent),
    }
