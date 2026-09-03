"""从标题/分类推断风格、色系、资源类型。不走大模型。"""

from __future__ import annotations

import re

STYLE_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("学术严谨", ("学术", "论文", "答辩", "开题", "毕业设计", "课题", "研究报告")),
    ("商务简约", ("商务", "汇报", "总结", "述职", "计划", "工作", "简约", "极简")),
    ("科技感", ("科技", "互联网", "人工智能", "智能", "数据", "芯片", "编程", "计算机")),
    ("清新", ("清新", "小清新", "森系", "绿叶", "水彩", "淡雅", "素雅")),
    ("国风", ("中国风", "国风", "水墨", "青花", "古风", "书法", "中式")),
    ("手绘", ("手绘", "插画", "涂鸦", "卡通", "扁平插画")),
    ("杂志风", ("杂志", "画册", "排版", "封面")),
    ("暗色高端", ("暗色", "黑金", "高端", "奢华", "质感", "深色")),
    ("扁平", ("扁平", "MBE", "线性")),
    ("几何", ("几何", "流体", "渐变", "弥散")),
]

COLOR_WORDS: dict[str, str] = {
    "蓝": "蓝",
    "深蓝": "蓝",
    "浅蓝": "蓝",
    "藏青": "蓝",
    "青": "青",
    "绿": "绿",
    "墨绿": "绿",
    "翠绿": "绿",
    "红": "红",
    "朱红": "红",
    "酒红": "红",
    "橙": "橙",
    "黄": "橙",
    "金": "黑金",
    "黑金": "黑金",
    "紫": "紫",
    "粉": "粉",
    "玫红": "粉",
    "灰": "灰",
    "黑": "黑金",
    "白": "灰",
    "莫兰迪": "灰",
}

COLOR_HEX: dict[str, str] = {
    "蓝": "#2563eb",
    "深蓝": "#1e3a8a",
    "浅蓝": "#93c5fd",
    "藏青": "#1e3a5f",
    "青": "#0d9488",
    "绿": "#16a34a",
    "墨绿": "#14532d",
    "翠绿": "#22c55e",
    "红": "#dc2626",
    "朱红": "#b91c1c",
    "酒红": "#7f1d1d",
    "橙": "#ea580c",
    "黄": "#ca8a04",
    "金": "#d4af37",
    "黑金": "#111827",
    "紫": "#7c3aed",
    "粉": "#ec4899",
    "玫红": "#db2777",
    "灰": "#64748b",
    "黑": "#0f172a",
    "白": "#f8fafc",
    "莫兰迪": "#9aa7b2",
}

KIND_PATHS = {
    "chart": ("/tubiao/", "/chart", "图表"),
    "background": ("/beijing/", "/pic/", "背景"),
    "asset": ("/sucai/", "素材"),
    "mockup": ("mockup", "样机"),
}


def infer_styles(title: str, category: str = "") -> list[str]:
    blob = f"{title} {category}"
    found: list[str] = []
    for style, keys in STYLE_RULES:
        if any(k in blob for k in keys):
            found.append(style)
    return found or ["通用"]


def infer_color_family(title: str) -> str:
    # 先匹配更长的词
    for word in sorted(COLOR_WORDS, key=len, reverse=True):
        if word in title:
            return COLOR_WORDS[word]
    return ""


def infer_color_hints(title: str) -> list[str]:
    hints: list[str] = []
    for word, hex_code in COLOR_HEX.items():
        if word in title and hex_code not in hints:
            hints.append(hex_code)
    return hints[:5]


def infer_kind(url: str, title: str, default: str = "template") -> str:
    blob = f"{url} {title}"
    for kind, keys in KIND_PATHS.items():
        if any(k in blob for k in keys):
            return kind
    return default


def popularity_from_text(text: str) -> int:
    digits = re.sub(r"[^\d]", "", text or "")
    if not digits:
        return 0
    try:
        return int(digits[:8])
    except ValueError:
        return 0
