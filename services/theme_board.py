"""把当前配色导出成一页可打开的 PPT 色卡，方便对着做作业。"""

from __future__ import annotations

import io
from datetime import datetime

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt


def _rgb(hex_code: str) -> RGBColor:
    h = hex_code.lstrip("#")
    return RGBColor(int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def _box(slide, x, y, w, h, fill, line=None):
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, y, w, h)
    shape.fill.solid()
    shape.fill.fore_color.rgb = _rgb(fill)
    shape.line.fill.background()
    if line:
        shape.line.fill.solid()
        shape.line.color.rgb = _rgb(line)
    try:
        shape.adjustments[0] = 0.08
    except Exception:
        pass
    return shape


def _text(shape, text, size, color, bold=False, align=PP_ALIGN.LEFT):
    tf = shape.text_frame
    tf.clear()
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = _rgb(color)
    run.font.name = "Microsoft YaHei"


def build_color_board(query: str, theme: dict, samples: list[dict]) -> bytes:
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]
    slide = prs.slides.add_slide(blank)

    bg = theme.get("background") or "#f7f8fb"
    title_c = theme.get("title") or "#0f172a"
    accent = theme.get("accent") or "#2563eb"
    muted = theme.get("muted") or "#64748b"
    swatches = theme.get("swatches") or []

    # 整页底
    fill = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(7.5)
    )
    fill.fill.solid()
    fill.fill.fore_color.rgb = _rgb(bg)
    fill.line.fill.background()

    # 顶条
    bar = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.12)
    )
    bar.fill.solid()
    bar.fill.fore_color.rgb = _rgb(accent)
    bar.line.fill.background()

    head = _box(slide, Inches(0.6), Inches(0.4), Inches(8.4), Inches(1.1), bg)
    _text(head, f"幻灯雷达 · 配色卡  /  {query}", 26, title_c, bold=True)

    sub = _box(slide, Inches(0.6), Inches(1.2), Inches(8.4), Inches(0.5), bg)
    _text(sub, datetime.now().strftime("从真实模板封面抽取  ·  %Y-%m-%d %H:%M"), 12, muted)

    # 色块
    labels = ["强调色", "标题色", "辅助色", "背景", "点缀"]
    mapped = [
        theme.get("accent") or (swatches[0] if swatches else accent),
        theme.get("title") or title_c,
        theme.get("muted") or muted,
        theme.get("background") or bg,
        swatches[1] if len(swatches) > 1 else accent,
    ]
    for i, (lab, col) in enumerate(zip(labels, mapped)):
        x = Inches(0.6 + i * 2.5)
        card = _box(slide, x, Inches(2.0), Inches(2.25), Inches(2.35), col)
        caption = _box(slide, x, Inches(4.45), Inches(2.25), Inches(0.7), bg)
        _text(caption, f"{lab}\n{col.upper()}", 12, title_c, bold=True, align=PP_ALIGN.CENTER)

    # 右侧使用建议
    panel = _box(slide, Inches(9.2), Inches(0.45), Inches(3.55), Inches(6.5), "#ffffff", line="#e5e7eb")
    tf = panel.text_frame
    tf.clear()
    tf.word_wrap = True
    lines = [
        ("课堂用法", True, 16, title_c),
        ("封面标题用最深色，不要描边。", False, 12, muted),
        ("正文保持一种字体，标题可比正文大 14–18pt。", False, 12, muted),
        ("强调色只给数字、关键词、按钮。", False, 12, muted),
        ("", False, 10, muted),
        ("参考来源", True, 16, title_c),
    ]
    for sample in samples[:6]:
        lines.append((f"· {sample.get('title','')[:18]}", False, 11, title_c))
    first = True
    for text, bold, size, color in lines:
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.space_after = Pt(6)
        run = p.add_run()
        run.text = text
        run.font.bold = bold
        run.font.size = Pt(size)
        run.font.color.rgb = _rgb(color)
        run.font.name = "Microsoft YaHei"

    # 第二页：标题/正文示意
    slide2 = prs.slides.add_slide(blank)
    bg2 = slide2.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(7.5)
    )
    bg2.fill.solid()
    bg2.fill.fore_color.rgb = _rgb(bg)
    bg2.line.fill.background()
    accent_bar = slide2.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(0.18), Inches(7.5)
    )
    accent_bar.fill.solid()
    accent_bar.fill.fore_color.rgb = _rgb(accent)
    accent_bar.line.fill.background()

    t = _box(slide2, Inches(0.8), Inches(1.6), Inches(11.5), Inches(1.2), bg)
    _text(t, query or "作业标题放这里", 36, title_c, bold=True)
    b = _box(slide2, Inches(0.8), Inches(3.0), Inches(11.5), Inches(1.6), bg)
    _text(
        b,
        "这是建议的正文颜色与字号。一页只讲一件事：结论先行，数据用强调色标出，其余保持克制。",
        18,
        theme.get("body") or title_c,
    )
    chip = _box(slide2, Inches(0.8), Inches(5.1), Inches(2.4), Inches(0.55), accent)
    _text(chip, "关键数据 87%", 14, theme.get("text_on_accent") or "#ffffff", bold=True, align=PP_ALIGN.CENTER)

    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()
