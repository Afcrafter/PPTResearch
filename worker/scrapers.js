/**
 * Edge-native PPT template scrapers + keyword scoring + metadata for Cloudflare Workers.
 */

export const SCENES = [
  { id: "defense", label: "开题 / 答辩", query: "论文答辩", preferred: ["学术严谨", "商务简约"], avoid: ["手绘"], queries: ["论文答辩", "开题报告", "毕业设计"] },
  { id: "course", label: "课程汇报", query: "课程汇报", preferred: ["商务简约", "扁平"], avoid: [], queries: ["课程汇报", "学习汇报", "课堂展示"] },
  { id: "lab", label: "实验报告", query: "实验报告", preferred: ["学术严谨", "科技感"], avoid: ["手绘", "清新"], queries: ["实验报告", "数据分析", "科研"] },
  { id: "club", label: "社团活动", query: "社团活动", preferred: ["清新", "几何"], avoid: [], queries: ["社团活动", "校园活动", "晚会策划"] },
  { id: "pitch", label: "竞赛路演", query: "路演", preferred: ["暗色高端", "科技感", "商务简约"], avoid: ["手绘"], queries: ["路演", "商业计划书", "项目申报"] },
  { id: "book", label: "读书分享", query: "读书分享", preferred: ["杂志风", "清新"], avoid: [], queries: ["读书分享", "好书推荐", "阅读"] },
  { id: "intern", label: "实习总结", query: "实习总结", preferred: ["商务简约"], avoid: ["手绘"], queries: ["实习总结", "工作总结", "实践报告"] },
  { id: "career", label: "职业规划", query: "职业规划", preferred: ["商务简约", "扁平"], avoid: [], queries: ["职业规划", "生涯规划", "个人简历"] },
];

export const STYLES_LIST = ["学术严谨", "商务简约", "科技感", "清新", "国风", "手绘", "杂志风", "暗色高端", "扁平", "几何"];
export const COLORS_LIST = ["蓝", "绿", "红", "橙", "紫", "粉", "青", "灰", "黑金"];
export const KINDS_LIST = [
  { id: "template", label: "模板" },
  { id: "chart", label: "图表" },
  { id: "background", label: "背景" },
  { id: "asset", label: "素材" },
  { id: "mockup", label: "样机" },
  { id: "all", label: "全部" },
];
export const SORTS_LIST = [
  { id: "relevance", label: "关键词优先" },
  { id: "popular", label: "热度优先" },
  { id: "free", label: "免费优先" },
  { id: "source", label: "来源分组" },
];

export const SOURCES_META = [
  { id: "ypppt", name: "优品PPT", homepage: "https://www.ypppt.com", note: "免费、分类细，答辩/开题很齐", color: "#f97316", enabled: true, scrapable: true },
  { id: "ppt51", name: "51PPT", homepage: "https://www.51pptmoban.com", note: "免费、风格新，几何/学术风多", color: "#fb923c", enabled: true, scrapable: true },
  { id: "500d", name: "五百丁", homepage: "https://www.500d.me", note: "设计师作品，观摩配色与版式构成", color: "#5ac18e", enabled: true, scrapable: true },
  { id: "1ppt", name: "第一PPT", homepage: "https://www.1ppt.com", note: "老牌免费站，封面清晰且下载稳定", color: "#f59e0b", enabled: true, scrapable: true },
  { id: "officeplus", name: "OfficePLUS", homepage: "https://www.officeplus.cn", note: "微软官方直达入口，质量稳妥", color: "#ea580c", enabled: true, scrapable: true },
  { id: "carnival", name: "SlidesCarnival", homepage: "https://www.slidescarnival.com", note: "欧美免费版式站", color: "#ff6b6b", enabled: true, scrapable: true },
  { id: "pptpai", name: "PPT派", homepage: "https://www.pptpai.cn", note: "高端 PPT / Keynote 视觉稿", color: "#8b7cff", enabled: true, scrapable: true },
  { id: "tretars", name: "tretars", homepage: "https://www.tretars.com", note: "免费样机展示", color: "#e11d48", enabled: true, scrapable: true },
  { id: "pptplus", name: "PPT+", homepage: "https://www.islide.cc/", note: "插件 / 客户端站", color: "#64748b", enabled: false, scrapable: false },
];

export const BOOKMARKS = [
  { id: "officeplus", name: "OfficePLUS", url: "https://www.officeplus.cn/", blurb: "微软官方模板", scrapable: true },
  { id: "ypppt", name: "优品PPT", url: "https://www.ypppt.com/", blurb: "高质量免费模板", scrapable: true },
  { id: "pptplus", name: "PPT+", url: "https://www.islide.cc/", blurb: "插件 / 直播演示相关，站点偏客户端", scrapable: false },
  { id: "pptpai", name: "PPTMind / PPT派", url: "https://www.pptpai.cn/", blurb: "高端 PPT 与 Keynote", scrapable: true },
  { id: "tretars", name: "tretars", url: "https://www.tretars.com/", blurb: "免费 Mockup", scrapable: true },
  { id: "500d", name: "五百丁", url: "https://www.500d.me/", blurb: "设计师模板", scrapable: true },
];

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const STYLE_RULES = [
  ["学术严谨", ["学术", "论文", "答辩", "开题", "毕业设计", "课题", "研究报告"]],
  ["商务简约", ["商务", "汇报", "总结", "述职", "计划", "工作", "简约", "极简"]],
  ["科技感", ["科技", "互联网", "人工智能", "智能", "数据", "芯片", "编程", "计算机"]],
  ["清新", ["清新", "小清新", "森系", "绿叶", "水彩", "淡雅", "素雅"]],
  ["国风", ["中国风", "国风", "水墨", "青花", "古风", "书法", "中式"]],
  ["手绘", ["手绘", "插画", "涂鸦", "卡通", "扁平插画"]],
  ["杂志风", ["杂志", "画册", "排版", "封面"]],
  ["暗色高端", ["暗色", "黑金", "高端", "奢华", "质感", "深色"]],
  ["扁平", ["扁平", "MBE", "线性"]],
  ["几何", ["几何", "流体", "渐变", "弥散"]],
];

const COLOR_WORDS = [
  ["黑金", "黑金", "#111827"], ["莫兰迪", "灰", "#9aa7b2"], ["藏青", "蓝", "#1e3a5f"],
  ["深蓝", "蓝", "#1e3a8a"], ["浅蓝", "蓝", "#93c5fd"], ["墨绿", "绿", "#14532d"],
  ["翠绿", "绿", "22c55e"], ["朱红", "红", "#b91c1c"], ["酒红", "红", "#7f1d1d"],
  ["玫红", "粉", "#db2777"], ["蓝", "蓝", "#2563eb"], ["青", "青", "#0d9488"],
  ["绿", "绿", "#16a34a"], ["红", "红", "#dc2626"], ["橙", "橙", "#ea580c"],
  ["黄", "橙", "#ca8a04"], ["金", "黑金", "#d4af37"], ["紫", "紫", "#7c3aed"],
  ["粉", "粉", "#ec4899"], ["灰", "灰", "#64748b"], ["黑", "黑金", "#0f172a"], ["白", "灰", "#f8fafc"],
];

const SYNONYMS = {
  "答辩": ["论文答辩", "开题报告", "毕业设计"],
  "汇报": ["工作汇报", "总结汇报", "课程汇报"],
  "总结": ["工作总结", "年终总结", "实习总结"],
  "科技": ["科技", "互联网", "人工智能"],
  "ai": ["人工智能", "科技"],
  "人工智能": ["人工智能", "科技"],
  "环保": ["环保", "绿色", "生态"],
};

const circuitOpenUntil = new Map();

function refererForUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const h = u.hostname.toLowerCase();
    if (h.endsWith("1ppt.com")) return "https://www.1ppt.com/";
    if (h.endsWith("51pptmoban.com")) return "https://www.51pptmoban.com/";
    if (h.endsWith("ypppt.com")) return "https://www.ypppt.com/";
    if (h.endsWith("500d.me")) return "https://www.500d.me/";
    if (h.endsWith("pptpai.cn")) return "https://www.pptpai.cn/";
    return `${u.protocol}//${u.host}/`;
  } catch {
    return "https://www.google.com/";
  }
}

export async function fetchWithTimeout(url, { timeoutMs = 2800, encoding = "utf-8", bypassCircuit = false } = {}) {
  const host = new URL(url).hostname.toLowerCase();
  const now = Date.now();
  if (!bypassCircuit && (circuitOpenUntil.get(host) || 0) > now) {
    throw new Error(`circuit open for ${host}`);
  }
  try {
    const resp = await fetch(url, {
      headers: {
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        "Referer": refererForUrl(url),
      },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    circuitOpenUntil.delete(host);
    const buf = await resp.arrayBuffer();
    if (encoding === "bytes") return new Uint8Array(buf);
    try {
      return new TextDecoder(encoding).decode(buf);
    } catch {
      return new TextDecoder("utf-8").decode(buf);
    }
  } catch (err) {
    if (!bypassCircuit) circuitOpenUntil.set(host, Date.now() + 120_000);
    throw err;
  }
}

function absUrl(base, href) {
  if (!href) return "";
  const s = href.trim();
  if (!s || s.startsWith("data:") || s.startsWith("javascript:")) return "";
  try {
    return new URL(s, base).toString();
  } catch {
    return "";
  }
}

function cleanText(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return (m && (m[1] ?? m[2] ?? m[3] ?? "")) || "";
}

function inferStyles(title) {
  const out = [];
  for (const [style, keys] of STYLE_RULES) {
    if (keys.some((k) => title.includes(k))) out.push(style);
  }
  return out.length ? out : ["通用"];
}

function inferColors(title) {
  let family = "";
  const hints = [];
  for (const [word, fam, hex] of COLOR_WORDS) {
    if (title.includes(word)) {
      if (!family) family = fam;
      const hx = hex.startsWith("#") ? hex : `#${hex}`;
      if (!hints.includes(hx) && hints.length < 5) hints.push(hx);
    }
  }
  return { family, hints };
}

function buildItem({ source, source_id, title, url, thumbnail = "", is_free = true, price = "", popularity = 0, kind = "template", extra = {} }) {
  const styles = inferStyles(title);
  const { family, hints } = inferColors(title);
  const renderable = Boolean(thumbnail) && !extra.portal;
  return {
    id: `${source}:${source_id}`,
    source,
    source_id,
    title,
    url,
    thumbnail,
    category: "",
    kind,
    tags: styles,
    styles,
    color_hints: hints,
    palette: hints,
    color_family: family,
    price,
    is_free,
    page_count: "",
    popularity,
    extra,
    renderable,
  };
}

async function scrapeYpppt(query, page) {
  const base = "https://www.ypppt.com";
  const url =
    page <= 1
      ? `${base}/p/search.php?kwtype=1&q=${encodeURIComponent(query)}`
      : `${base}/p/search.php?keyword=${encodeURIComponent(query)}&searchtype=titlekeyword&kwtype=0&pagesize=21&typeid=0&PageNo=${page}`;
  let html = await fetchWithTimeout(url);
  let items = parseYpppt(html, base);
  if (page > 1 && items.length === 0) {
    html = await fetchWithTimeout(`${base}/moban/list-${page}.html`);
    items = parseYpppt(html, base);
  }
  return items.slice(0, 14);
}

function parseYpppt(html, base) {
  const out = [];
  const seen = new Set();
  const re = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = re.exec(html))) {
    const block = m[1];
    if (!block.includes("<img")) continue;
    const imgM = block.match(/<img\b[^>]*>/i);
    const titleM = block.match(/<a\b[^>]*class=["'][^"']*p-title[^"']*["'][^>]*>([\s\S]*?)<\/a>/i) || block.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!imgM || !titleM) continue;
    const aTag = titleM[0];
    const href = absUrl(base, attr(aTag, "href"));
    if (!href || seen.has(href)) continue;
    const title = cleanText(titleM[titleM.length - 1]) || attr(imgM[0], "alt");
    const thumb = absUrl(base, attr(imgM[0], "src") || attr(imgM[0], "data-src"));
    if (!title || !thumb) continue;
    seen.add(href);
    out.push(
      buildItem({
        source: "ypppt",
        source_id: href.split("/").pop().replace(".html", ""),
        title,
        url: href,
        thumbnail: thumb,
      })
    );
  }
  return out;
}

async function scrape51Ppt(query, kind, page) {
  const base = "https://www.51pptmoban.com";
  let cat = "/ppt/";
  const ql = query.toLowerCase();
  if (kind === "chart") cat = "/tubiao/";
  else if (kind === "background") cat = "/pic/";
  else if (kind === "asset") cat = "/sucai/";
  else if (/答辩|论文|开题|毕业|学术/.test(ql)) cat = "/zhuti/lunwendabian/";
  else if (/总结|汇报|述职|年终|计划/.test(ql)) cat = "/zhuti/gongzuozongjiePPTmoban/";
  else if (/简约|清新|文艺|读书/.test(ql)) cat = "/jianyue/";
  else if (/商务|科技|人工|智能|ai|数据|路演/.test(ql)) cat = "/shangwu/";

  const paths = cat === "/ppt/" ? ["/ppt/"] : [cat, "/ppt/"];
  const htmls = await Promise.allSettled(
    paths.map((p) => fetchWithTimeout(page <= 1 ? `${base}${p}` : `${base}${p}index_${page}.html`))
  );
  const out = [];
  const seen = new Set();
  for (const res of htmls) {
    if (res.status !== "fulfilled") continue;
    const re = /<a\b([^>]*)>\s*<img\b([^>]*)>/gi;
    let m;
    while ((m = re.exec(res.value))) {
      const aAttrs = m[1];
      const imgAttrs = m[2];
      const src = attr(imgAttrs, "src") || attr(imgAttrs, "data-src");
      if (!src.includes("/d/file/")) continue;
      const href = absUrl(base, attr(aAttrs, "href"));
      if (!href.endsWith(".html") || seen.has(href)) continue;
      const title = cleanText(attr(imgAttrs, "alt") || attr(aAttrs, "title"));
      if (!title || title.length < 4) continue;
      seen.add(href);
      out.push(
        buildItem({
          source: "ppt51",
          source_id: href.split("/").pop().replace(".html", ""),
          title,
          url: href,
          thumbnail: absUrl(base, src),
        })
      );
    }
  }
  return out.slice(0, 14);
}

async function scrape1Ppt(query, kind, page) {
  const base = "https://www.1ppt.com";
  let slug = "shangwu";
  if (/简洁|极简|学术|论文|开题/.test(query)) slug = "jianjie";
  else if (/淡雅|清新|读书/.test(query)) slug = "danya";
  else if (/自然|环保|绿色/.test(query)) slug = "ziran";
  else if (/艺术|设计|国风/.test(query)) slug = "yishu";

  const urls =
    kind === "chart"
      ? [page <= 1 ? `${base}/tubiao/` : `${base}/tubiao/ppt_tubiao_${page}.html`]
      : page <= 1
        ? [`${base}/moban/${slug}/`, `${base}/`]
        : [`${base}/moban/${slug}/ppt_${slug}_${page}.html`];

  const htmls = await Promise.allSettled(urls.map((u) => fetchWithTimeout(u, { encoding: "gbk" })));
  const out = [];
  const seen = new Set();
  for (const res of htmls) {
    if (res.status !== "fulfilled") continue;
    const re = /<a\b([^>]*href=["'][^"']*\/article\/[^"']*["'][^>]*)>\s*<img\b([^>]*)>/gi;
    let m;
    while ((m = re.exec(res.value))) {
      const aAttrs = m[1];
      const imgAttrs = m[2];
      const href = absUrl(base, attr(aAttrs, "href"));
      const thumb = absUrl(base, attr(imgAttrs, "src") || attr(imgAttrs, "data-src"));
      const title = cleanText(attr(aAttrs, "title") || attr(imgAttrs, "alt"));
      if (!href || !thumb || !title || title.length < 4 || seen.has(href)) continue;
      seen.add(href);
      out.push(
        buildItem({
          source: "1ppt",
          source_id: href.split("/").pop().replace(".html", ""),
          title,
          url: href,
          thumbnail: thumb,
        })
      );
    }
  }
  return out.slice(0, 14);
}

async function scrape500d(query, page) {
  const base = "https://www.500d.me";
  const url = `${base}/search/?type=ppt&keyword=${encodeURIComponent(query)}${page > 1 ? `&page=${page}` : ""}`;
  const html = await fetchWithTimeout(url);
  const out = [];
  const seen = new Set();
  const re = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = re.exec(html))) {
    const block = m[1];
    const linkM = block.match(/<a\b[^>]*href=["']([^"']*\/ppt\/\d+[^"']*)["'][^>]*>([\s\S]*?)<\/a>/i);
    const imgM = block.match(/<img\b[^>]*>/i);
    if (!linkM || !imgM) continue;
    const href = absUrl(base, linkM[1]);
    if (seen.has(href)) continue;
    const thumb = absUrl(base, attr(imgM[0], "src") || attr(imgM[0], "data-src"));
    const title = cleanText(attr(imgM[0], "alt") || linkM[2]).replace(/\s*￥[\d.]+\s*$/, "").trim();
    if (!thumb || !title) continue;
    seen.add(href);
    const priceM = cleanText(block).match(/￥\s*[\d.]+/);
    out.push(
      buildItem({
        source: "500d",
        source_id: href.replace(/\D/g, "") || href,
        title,
        url: href,
        thumbnail: thumb,
        is_free: false,
        price: priceM ? priceM[0].replace(/\s+/g, "") : "付费",
        extra: { designer: "五百丁" },
      })
    );
  }
  return out.slice(0, 14);
}

async function scrapePptPai(query, page) {
  const base = "https://www.pptpai.cn";
  const url =
    page <= 1
      ? `${base}/?s=${encodeURIComponent(query)}`
      : page === 2
        ? `${base}/presentation-templates/powerpoint/`
        : `${base}/presentation-templates/keynote/`;
  const html = await fetchWithTimeout(url);
  const out = [];
  const seen = new Set();
  const re = /<a\b([^>]*)>\s*<img\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(html))) {
    const aAttrs = m[1];
    const imgAttrs = m[2];
    const src = attr(imgAttrs, "src") || attr(imgAttrs, "data-src");
    if (!src.includes("/pai_img/preview/")) continue;
    const href = absUrl(base, attr(aAttrs, "href"));
    if (!href.endsWith(".html") || seen.has(href)) continue;
    const title = cleanText(attr(imgAttrs, "alt") || attr(aAttrs, "title")).replace(/\s*[-–|]\s*PPT派\s*$/, "").trim();
    if (!title || title.length < 4) continue;
    seen.add(href);
    out.push(
      buildItem({
        source: "pptpai",
        source_id: href.split("/").pop().replace(".html", "").slice(0, 40),
        title,
        url: href,
        thumbnail: absUrl(base, src),
        is_free: false,
        price: "会员",
        extra: { format: "PPT/Keynote" },
      })
    );
  }
  return out.slice(0, 14);
}

function portalFallback(source, title, url, kind = "template") {
  return [
    buildItem({
      source,
      source_id: "portal",
      title,
      url,
      thumbnail: "",
      kind,
      extra: { portal: true },
    }),
  ];
}

function scoreItem(item, query, scene) {
  const title = item.title;
  const tl = title.toLowerCase();
  const ql = query.toLowerCase();
  let score = 1;
  if (query && title.includes(query)) score += 28;
  else if (ql && tl.includes(ql)) score += 20;
  for (const tok of query.replace(/[,，]/g, " ").split(/\s+/)) {
    if (!tok) continue;
    if (title.includes(tok)) score += 10;
    else if (tl.includes(tok.toLowerCase())) score += 6;
  }
  if (scene) {
    const styles = new Set(item.styles);
    for (const t of scene.preferred || []) if (styles.has(t)) score += 5;
    for (const t of scene.avoid || []) if (styles.has(t)) score -= 7;
  }
  if (item.renderable) score += 14;
  if (item.is_free) score += 1.5;
  if (item.extra?.portal) score -= 22;
  return Number(score.toFixed(3));
}

export async function searchEdge({ q = "", sources = [], kind = "template", scene = "", color = "", style = "", free = false, sort = "relevance", page = 1 }) {
  const sceneObj = SCENES.find((s) => s.id === scene) || null;
  let query = (q || "").trim();
  if (!query && sceneObj) query = sceneObj.query;
  if (!query) query = "人工智能";

  const wanted = new Set(sources.filter(Boolean));
  const should = (id) => wanted.size === 0 || wanted.has(id);

  const runners = [];
  const run = (id, fn) => {
    if (!should(id)) return;
    const t0 = Date.now();
    runners.push(
      fn()
        .then((items) => ({ id, ok: items.length > 0, count: items.length, ms: Date.now() - t0, error: "", items }))
        .catch((e) => ({ id, ok: false, count: 0, ms: Date.now() - t0, error: e.message, items: [] }))
    );
  };

  run("ypppt", () => scrapeYpppt(query, page));
  run("ppt51", () => scrape51Ppt(query, kind, page));
  run("1ppt", () => scrape1Ppt(query, kind, page));
  run("500d", () => scrape500d(query, page));
  run("pptpai", () => scrapePptPai(query, page));
  if (page <= 1) {
    run("officeplus", async () =>
      portalFallback("officeplus", `在 OfficePLUS 官方库搜索「${query}」`, `https://www.officeplus.cn/PPT/template/?keywords=${encodeURIComponent(query)}`)
    );
    run("carnival", async () =>
      portalFallback("carnival", `在 SlidesCarnival 查看相关免费模板`, `https://www.slidescarnival.com/category/free-templates/`)
    );
    run("tretars", async () =>
      portalFallback("tretars", `在 tretars 搜索免费样机`, `https://www.tretars.com/?s=${encodeURIComponent(query)}`, "mockup")
    );
  }

  const settled = await Promise.all(runners);
  const health = settled.map(({ id, ok, count, ms, error }) => ({ id, ok, count, ms, error }));

  const seenIds = new Set();
  let items = [];
  for (const res of settled) {
    for (const it of res.items) {
      if (seenIds.has(it.id)) continue;
      seenIds.add(it.id);
      it.extra._score = scoreItem(it, query, sceneObj);
      items.push(it);
    }
  }

  if (free) items = items.filter((x) => x.is_free);
  if (color) {
    const colorSet = color.split(",").map((s) => s.trim()).filter(Boolean);
    if (colorSet.includes("黄") && !colorSet.includes("橙")) colorSet.push("橙");
    items = items.filter((x) => colorSet.includes(x.color_family) || colorSet.some((c) => x.title.includes(c)));
  }
  if (style) {
    const styleSet = new Set(style.split(",").map((s) => s.trim()).filter(Boolean));
    items = items.filter((x) => (x.styles || []).some((s) => styleSet.has(s)));
  }

  items.sort((a, b) => {
    const tierDiff = (b.renderable ? 1 : 0) - (a.renderable ? 1 : 0);
    if (tierDiff !== 0) return tierDiff;
    if (sort === "popular") return (b.popularity || 0) - (a.popularity || 0) || b.extra._score - a.extra._score;
    if (sort === "free") return (b.is_free ? 1 : 0) - (a.is_free ? 1 : 0) || b.extra._score - a.extra._score;
    if (sort === "source") return a.source.localeCompare(b.source) || b.extra._score - a.extra._score;
    return (b.extra._score || 0) - (a.extra._score || 0);
  });

  const famCounts = {};
  const swatches = [];
  for (const it of items.slice(0, 24)) {
    if (it.color_family) famCounts[it.color_family] = (famCounts[it.color_family] || 0) + 1;
    for (const c of it.palette || []) if (!swatches.includes(c)) swatches.push(c);
  }
  const topFam = Object.keys(famCounts).sort((a, b) => famCounts[b] - famCounts[a])[0] || "橙";

  const relatedSet = new Set();
  if (sceneObj) for (const rq of sceneObj.queries) if (rq !== query) relatedSet.add(rq);
  for (const [k, alts] of Object.entries(SYNONYMS)) {
    if (query.toLowerCase().includes(k)) for (const a of alts) if (a !== query) relatedSet.add(a);
  }
  for (const ft of ["科技", "工作汇报", "论文答辩", "人工智能", "极简商务"]) {
    if (ft !== query) relatedSet.add(ft);
  }

  return {
    query,
    page,
    has_more: page < 6 && settled.some((r) => r.count >= 6),
    expanded: [query, ...Array.from(relatedSet).slice(0, 3)],
    related: Array.from(relatedSet).slice(0, 8),
    scene: sceneObj,
    items,
    total: items.length,
    health,
    sources: SOURCES_META,
    cached: false,
    palette_board: {
      families: Object.entries(famCounts).sort((a, b) => b[1] - a[1]),
      top_family: topFam,
      theme: {
        background: "#fef7ed",
        title: "#1c1917",
        accent: swatches[0] || "#ea580c",
        muted: swatches[1] || "#78716c",
        body: "#334155",
        text_on_accent: "#ffffff",
        swatches: swatches.slice(0, 5).length ? swatches.slice(0, 5) : ["#ea580c", "#1c1917", "#fef3c7", "#f59e0b", "#fb923c"],
      },
      advice: `当前批次以 ${topFam} 色调居多，演示建议浅底 + 深标题 + 单强调色。`,
    },
  };
}
