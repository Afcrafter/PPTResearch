"""把作业口语关键词扩成各站真正能搜到的词。"""

from __future__ import annotations

SCENES: list[dict] = [
    {
        "id": "defense",
        "label": "开题 / 答辩",
        "query": "论文答辩",
        "hint": "老师更认学术蓝、留白、侧边导航，避开卡通。",
        "preferred": ["学术严谨", "商务简约"],
        "avoid": ["手绘"],
        "queries": ["论文答辩", "开题报告", "毕业设计"],
    },
    {
        "id": "course",
        "label": "课程汇报",
        "query": "课程汇报",
        "hint": "信息层级清楚即可，配色克制。",
        "preferred": ["商务简约", "扁平"],
        "avoid": [],
        "queries": ["课程汇报", "学习汇报", "课堂展示"],
    },
    {
        "id": "lab",
        "label": "实验报告",
        "query": "实验报告",
        "hint": "图表页优先，冷色更像理工。",
        "preferred": ["学术严谨", "科技感"],
        "avoid": ["手绘", "清新"],
        "queries": ["实验报告", "数据分析", "科研"],
    },
    {
        "id": "club",
        "label": "社团活动",
        "query": "社团活动",
        "hint": "可以更活泼，但仍要能投到教室大屏。",
        "preferred": ["清新", "几何"],
        "avoid": [],
        "queries": ["社团活动", "校园活动", "晚会策划"],
    },
    {
        "id": "pitch",
        "label": "竞赛路演",
        "query": "路演",
        "hint": "封面要有记忆点，内页走咨询公司结构。",
        "preferred": ["暗色高端", "科技感", "商务简约"],
        "avoid": ["手绘"],
        "queries": ["路演", "商业计划书", "项目申报"],
    },
    {
        "id": "book",
        "label": "读书分享",
        "query": "读书分享",
        "hint": "杂志风、大图、少字。",
        "preferred": ["杂志风", "清新"],
        "avoid": [],
        "queries": ["读书分享", "好书推荐", "阅读"],
    },
    {
        "id": "intern",
        "label": "实习总结",
        "query": "实习总结",
        "hint": "商务模板最稳，别太校园卡通。",
        "preferred": ["商务简约"],
        "avoid": ["手绘"],
        "queries": ["实习总结", "工作总结", "实践报告"],
    },
    {
        "id": "career",
        "label": "职业规划",
        "query": "职业规划",
        "hint": "时间轴和时间线页很有用。",
        "preferred": ["商务简约", "扁平"],
        "avoid": [],
        "queries": ["职业规划", "生涯规划", "个人简历"],
    },
]

SYNONYMS: dict[str, list[str]] = {
    "答辩": ["论文答辩", "开题报告", "毕业设计"],
    "开题": ["开题报告", "论文答辩"],
    "汇报": ["工作汇报", "总结汇报", "课程汇报"],
    "总结": ["工作总结", "年终总结", "实习总结"],
    "科技": ["科技", "互联网", "人工智能"],
    "ai": ["人工智能", "科技"],
    "人工智能": ["人工智能", "科技"],
    "环保": ["环保", "绿色", "生态"],
    "绿色": ["绿色", "环保", "清新"],
    "党建": ["党建", "党政"],
    "课件": ["课件", "教学"],
    "自我介绍": ["自我介绍", "个人简历"],
}

EN_MAP: dict[str, str] = {
    "答辩": "thesis defense",
    "论文": "academic thesis",
    "开题": "research proposal",
    "汇报": "work report",
    "总结": "summary report",
    "科技": "technology",
    "人工智能": "artificial intelligence",
    "环保": "environment",
    "绿色": "green eco",
    "教育": "education",
    "商务": "business",
    "医疗": "medical",
    "读书": "book review",
    "路演": "pitch deck",
    "实验": "science lab",
    "数据": "data analytics",
}


def scene_by_id(scene_id: str) -> dict | None:
    for s in SCENES:
        if s["id"] == scene_id:
            return s
    return None


def expand_query(query: str, scene_id: str = "") -> list[str]:
    q = (query or "").strip()
    out: list[str] = []
    if scene_id:
        scene = scene_by_id(scene_id)
        if scene:
            out.extend(scene["queries"])
    if q:
        out.insert(0, q)
        for key, alts in SYNONYMS.items():
            if key.lower() in q.lower():
                out.extend(alts)
    # 去重保序
    seen: set[str] = set()
    uniq: list[str] = []
    for item in out:
        item = item.strip()
        if item and item not in seen:
            seen.add(item)
            uniq.append(item)
    return uniq[:4] or [q or "PPT"]


def english_query(query: str) -> str:
    q = (query or "").strip()
    for zh, en in EN_MAP.items():
        if zh.lower() in q.lower():
            return en
    # 纯英文原样用
    if re_is_ascii(q):
        return q
    return "presentation template"


def re_is_ascii(text: str) -> bool:
    return all(ord(ch) < 128 for ch in text)


def color_word_in_query(query: str) -> str:
    from services.tags import COLOR_WORDS

    for word in sorted(COLOR_WORDS, key=len, reverse=True):
        if word in (query or ""):
            return COLOR_WORDS[word]
    return ""
