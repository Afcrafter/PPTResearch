/* 幻灯雷达 SlideRadar Frontend Controller */

// 精简总归类映射：将细分场景、风格与三原色收敛为清晰直观的归类
const SCENE_GROUPS = [
  { id: "", label: "全部", query: "" },
  { id: "defense", label: "学术答辩", query: "论文答辩" },
  { id: "course", label: "汇报总结", query: "工作汇报" },
  { id: "lab", label: "科研实验", query: "实验报告" },
  { id: "pitch", label: "竞赛路演", query: "路演" },
  { id: "book", label: "读书社团", query: "读书分享" },
];

const STYLE_GROUPS = [
  { id: "", label: "不限" },
  { id: "商务简约,扁平", label: "商务简约" },
  { id: "学术严谨", label: "学术严谨" },
  { id: "科技感,暗色高端,几何", label: "科技暗色" },
  { id: "清新,手绘,国风,杂志风", label: "清新创意" },
];

const KIND_GROUPS = [
  { id: "template", label: "模板" },
  { id: "chart", label: "图表" },
  { id: "background", label: "背景" },
  { id: "all", label: "全部" },
];

const PRIMARY_COLORS = [
  { id: "", label: "不限", hex: "" },
  { id: "红", label: "红", hex: "#ef4444" },
  { id: "黄", label: "黄", hex: "#eab308" },
  { id: "蓝", label: "蓝", hex: "#3b82f6" },
];

function hexToNearestFamily(hex) {
  const clean = String(hex || "").replace(/^#/, "");
  if (clean.length !== 6) return "橙";
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (max < 0.22) return "黑金";
  if (d < 0.14) return "灰";
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  if (h < 18 || h >= 340) return "红";
  if (h < 68) return "橙";
  if (h < 162) return "绿";
  if (h < 198) return "青";
  if (h < 258) return "蓝";
  if (h < 305) return "紫";
  return "粉";
}

const state = {
  meta: null,
  q: "人工智能",
  scene: "",
  kind: "template",
  style: "",
  color: "",
  customColorHex: "#f97316",
  customColorActive: false,
  sources: new Set(), // empty = all
  freeOnly: false,
  refresh: false,
  sort: "relevance",
  reversed: false,
  searchAbort: null,

  page: 1,
  hasMore: false,
  loading: false,
  loadingMore: false,

  items: [],
  failedThumbs: new Set(),
  favIds: new Set(),
  favItems: [],
  board: null,
  lastSearchMs: 0,
  cached: false,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 2200);
}

function sourceMeta(id) {
  const list = state.meta?.sources || [];
  return list.find((s) => s.id === id) || { name: id, color: "#f97316" };
}

/* ==========================================================================
   Mouse Spotlight Tracking (Interactive Glow Feedback)
   ========================================================================== */
function bindMouseFeedback() {
  document.addEventListener("pointermove", (e) => {
    const target = e.target.closest(".interactive-glow");
    if (!target) return;
    const r = target.getBoundingClientRect();
    target.style.setProperty("--mx", `${e.clientX - r.left}px`);
    target.style.setProperty("--my", `${e.clientY - r.top}px`);
  });
}

/* ==========================================================================
   Unified Expandable Filter Framework Drawer (Major + Sub Categories)
   ========================================================================== */
function setFrameworkOpen(open) {
  const drawer = $("#filterFramework");
  const btn = $("#frameworkBtn");
  if (!drawer || !btn) return;
  drawer.classList.toggle("hidden", !open);
  btn.classList.toggle("is-open", open);
  btn.setAttribute("aria-expanded", String(open));
}

function setupFrameworkDrawer() {
  const btn = $("#frameworkBtn");
  const closeBtn = $("#fwCloseBtn");
  const resetBtn = $("#fwResetBtn");

  btn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isClosed = $("#filterFramework").classList.contains("hidden");
    setFrameworkOpen(isClosed);
  });

  // 防止框架内部重绘 DOM 后冒泡触发外部点击收起
  $("#filterFramework")?.addEventListener("click", (e) => e.stopPropagation());

  closeBtn?.addEventListener("click", () => setFrameworkOpen(false));
  resetBtn?.addEventListener("click", () => resetAllFilters());

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#filterFramework") && !e.target.closest("#frameworkBtn")) {
      setFrameworkOpen(false);
    }
    if (!e.target.closest("#paletteBoard")) {
      setPaletteOpen(false);
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setFrameworkOpen(false);
      setPaletteOpen(false);
      closeModal("favModal");
      closeModal("helpModal");
    }
  });
}

function setPaletteOpen(open) {
  const pop = $("#palettePopover");
  const btn = $("#paletteDetailBtn");
  if (!pop || !btn) return;
  pop.classList.toggle("hidden", !open);
  btn.classList.toggle("is-open", open);
  btn.setAttribute("aria-expanded", String(open));
}

function updateFrameworkSummary() {
  const activeCount =
    (state.scene ? 1 : 0) +
    (state.kind !== "template" ? 1 : 0) +
    (state.style ? 1 : 0) +
    (state.color ? 1 : 0) +
    (state.sources.size > 0 ? 1 : 0) +
    (state.freeOnly ? 1 : 0);

  const btn = $("#frameworkBtn");
  const badge = $("#fwBadge");
  const label = $("#fwLabel");

  if (!btn || !badge || !label) return;
  btn.classList.toggle("has-filters", activeCount > 0);
  badge.classList.toggle("hidden", activeCount === 0);
  badge.textContent = String(activeCount);

  const sceneObj = SCENE_GROUPS.find((s) => s.id === state.scene);
  if (sceneObj && sceneObj.id) {
    label.textContent = sceneObj.label;
  } else if (activeCount > 0) {
    label.textContent = "已选分类";
  } else {
    label.textContent = "全部分类";
  }
}

function renderFilterFramework() {
  const m = state.meta;
  if (!m) return;

  // 1. 主题场景（总归类）
  const sceneBox = $("#fwSceneGrid");
  sceneBox.innerHTML = SCENE_GROUPS.map(
    (sc) =>
      `<button type="button" class="fw-chip ${state.scene === sc.id ? "selected" : ""}" data-scene="${esc(sc.id)}">${esc(sc.label)}</button>`
  ).join("");
  sceneBox.querySelectorAll("[data-scene]").forEach((b) =>
    b.addEventListener("click", () => {
      const id = b.dataset.scene;
      state.scene = id;
      const picked = SCENE_GROUPS.find((s) => s.id === id);
      if (picked?.query && !$("#qInput").value.trim()) {
        $("#qInput").value = picked.query;
        syncClearBtn();
      }
      renderFilterFramework();
      runSearch({ page: 1 });
    })
  );

  // 2. 视觉风格（总归类）
  const styleBox = $("#fwStyleGrid");
  styleBox.innerHTML = STYLE_GROUPS.map(
    (st) =>
      `<button type="button" class="fw-chip ${state.style === st.id ? "selected" : ""}" data-style="${esc(st.id)}">${esc(st.label)}</button>`
  ).join("");
  styleBox.querySelectorAll("[data-style]").forEach((b) =>
    b.addEventListener("click", () => {
      state.style = b.dataset.style;
      renderFilterFramework();
      runSearch({ page: 1 });
    })
  );

  // 3. 资源类型
  const kindBox = $("#fwKindGrid");
  kindBox.innerHTML = KIND_GROUPS.map(
    (k) =>
      `<button type="button" class="fw-chip ${state.kind === k.id ? "selected" : ""}" data-kind="${esc(k.id)}">${esc(k.label)}</button>`
  ).join("");
  kindBox.querySelectorAll("[data-kind]").forEach((b) =>
    b.addEventListener("click", () => {
      state.kind = b.dataset.kind;
      renderFilterFramework();
      runSearch({ page: 1 });
    })
  );

  // 4. 主题色系：三原色（红/黄/蓝）+ 自定义调色盘
  const colorBox = $("#fwColorGrid");
  colorBox.innerHTML =
    PRIMARY_COLORS.map((c) => {
      const selected = !state.customColorActive && state.color === c.id;
      const dot = c.hex ? `<span class="color-dot" style="background:${c.hex}"></span>` : "";
      return `<button type="button" class="fw-chip ${selected ? "selected" : ""}" data-color="${esc(c.id)}">${dot}<span>${esc(c.label)}</span></button>`;
    }).join("") +
    `<label class="fw-chip custom-palette-chip ${state.customColorActive ? "selected" : ""}" title="点击打开自定义调色盘">
      <span class="color-dot" style="background:${esc(state.customColorHex)}"></span>
      <span>自定义调色盘</span>
      <input type="color" id="customColorInput" value="${esc(state.customColorHex)}" />
    </label>`;

  colorBox.querySelectorAll("[data-color]").forEach((b) =>
    b.addEventListener("click", () => {
      state.customColorActive = false;
      state.color = b.dataset.color;
      renderFilterFramework();
      runSearch({ page: 1 });
    })
  );
  const cp = $("#customColorInput");
  cp?.addEventListener("input", (e) => {
    state.customColorHex = e.target.value;
    state.customColorActive = true;
    state.color = hexToNearestFamily(state.customColorHex);
    const dot = e.target.closest("label")?.querySelector(".color-dot");
    if (dot) dot.style.background = state.customColorHex;
  });
  cp?.addEventListener("change", () => {
    renderFilterFramework();
    runSearch({ page: 1 });
  });

  // 5. 抓取来源（纯文字胶囊，无圆点）
  const srcBox = $("#fwSourceGrid");
  const scrapableSources = (m.sources || []).filter((s) => s.scrapable !== false);
  const allSelected = state.sources.size === 0;
  srcBox.innerHTML =
    `<button type="button" class="fw-chip ${allSelected ? "selected" : ""}" data-src="">全部站点</button>` +
    scrapableSources
      .map((s) => {
        const picked = state.sources.has(s.id);
        return `<button type="button" class="fw-chip ${picked ? "selected" : ""}" data-src="${esc(s.id)}">${esc(s.name)}</button>`;
      })
      .join("");
  srcBox.querySelectorAll("[data-src]").forEach((b) =>
    b.addEventListener("click", () => {
      const sid = b.dataset.src;
      if (!sid) state.sources.clear();
      else if (state.sources.has(sid)) state.sources.delete(sid);
      else state.sources.add(sid);
      renderFilterFramework();
      runSearch({ page: 1 });
    })
  );

  updateFrameworkSummary();
}

function resetAllFilters() {
  state.scene = "";
  state.kind = "template";
  state.style = "";
  state.color = "";
  state.customColorActive = false;
  state.sources.clear();
  state.freeOnly = false;
  $("#freeOnly").checked = false;
  $("#freeChip").classList.remove("active");
  renderFilterFramework();
  runSearch({ page: 1 });
}

/* ==========================================================================
   Search, Pagination & Batched Server Palette Extraction
   ========================================================================== */
async function runSearch({ page = 1, append = false } = {}) {
  if (append && state.loadingMore) return;
  if (!append && state.searchAbort) {
    state.searchAbort.abort();
  }

  const q = ($("#qInput").value || "").trim() || state.q || "人工智能";
  state.q = q;

  const ctrl = new AbortController();
  if (!append) state.searchAbort = ctrl;

  if (append) {
    state.loadingMore = true;
    $("#skeletonMore").classList.remove("hidden");
    $("#loadingFooter").classList.remove("hidden");
    $("#loadMoreBtn").classList.add("hidden");
    $("#endDivider").classList.add("hidden");
  } else {
    state.loading = true;
    state.page = 1;
    $("#submitBtn").disabled = true;
    $("#btnSpin")?.classList.remove("hidden");
    $("#submitBtn .btn-arrow")?.classList.add("hidden");
    $("#submitBtn .btn-label").textContent = "扫描中...";
    $("#skeletonMore").classList.remove("hidden");
    $("#loadingFooter").classList.remove("hidden");
    $("#loadMoreBtn").classList.add("hidden");
    $("#endDivider").classList.add("hidden");
  }

  const params = new URLSearchParams({
    q,
    kind: state.kind,
    scene: state.scene,
    color: state.color,
    style: state.style,
    free: String(state.freeOnly),
    sort: state.sort,
    page: String(page),
    refresh: String(state.refresh),
  });
  if (state.sources.size > 0) {
    params.set("sources", Array.from(state.sources).join(","));
  }

  const t0 = performance.now();
  try {
    const res = await fetch(`/api/search?${params.toString()}`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.lastSearchMs = Math.round(performance.now() - t0);
    state.cached = Boolean(data.cached);
    state.page = page;
    state.hasMore = Boolean(data.has_more);

    const incoming = data.items || [];
    if (append) {
      const existing = new Set(state.items.map((x) => x.id));
      incoming.forEach((it) => {
        if (!existing.has(it.id)) {
          existing.add(it.id);
          state.items.push(it);
        }
      });
    } else {
      state.items = incoming;
      state.failedThumbs.clear();
    }

    if (data.palette_board) state.board = data.palette_board;
    renderRelated(data.related || data.expanded || []);
    renderHealth(data.health || []);
    renderResults();
    renderBoard();
    updateFooterState();

    // 若非 CF Edge 运行时（例如 FastAPI），批处理服务端量化；CF Worker 上由浏览器 Canvas 零额外请求取色
    if (state.meta?.runtime !== "cloudflare-worker") {
      enrichPalettesBatch(incoming);
    }
  } catch (err) {
    if (err.name === "AbortError") return;
    showToast(`扫描异常：${err.message || err}`);
  } finally {
    if (!append && state.searchAbort === ctrl) state.searchAbort = null;
    state.loading = false;
    state.loadingMore = false;
    $("#submitBtn").disabled = false;
    $("#btnSpin")?.classList.add("hidden");
    $("#submitBtn .btn-arrow")?.classList.remove("hidden");
    $("#submitBtn .btn-label").textContent = "立即扫描";
    $("#skeletonMore").classList.add("hidden");
    $("#loadingFooter").classList.add("hidden");
    updateFooterState();
  }
}

async function enrichPalettesBatch(items) {
  const urls = items
    .filter((it) => it.thumbnail && !it.extra?.portal && !state.failedThumbs.has(it.thumbnail))
    .slice(0, 12)
    .map((it) => it.thumbnail);
  if (!urls.length) return;

  try {
    const res = await fetch("/api/palettes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ urls }),
    });
    if (!res.ok) return;
    const data = await res.json();
    const palMap = data.palettes || {};

    let changedRenderable = false;
    let paletteUpdated = false;
    state.items.forEach((it) => {
      const info = palMap[it.thumbnail];
      if (!info) return;
      if (!info.ok) {
        state.failedThumbs.add(it.thumbnail);
        changedRenderable = true;
      } else if (info.palette?.length) {
        it.palette = info.palette;
        if (info.family && !it.color_family) it.color_family = info.family;
        paletteUpdated = true;
      }
    });

    if (changedRenderable) {
      renderResults();
    } else if (paletteUpdated) {
      updateCardDotsInDom();
      recomputeBoardFromLivePalettes();
    }
  } catch {
    // 静默忽略取色批处理异常
  }
}

const FAV_LS_KEY = "slideradar:favorites:v1";
let _paletteCanvas = null;

function extractPaletteFromImg(imgEl) {
  try {
    if (!imgEl.naturalWidth || !imgEl.naturalHeight) return [];
    if (!_paletteCanvas) _paletteCanvas = document.createElement("canvas");
    const w = 24;
    const h = 14;
    _paletteCanvas.width = w;
    _paletteCanvas.height = h;
    const ctx = _paletteCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return [];
    ctx.drawImage(imgEl, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);

    // 量化桶分箱统计（32步长），优先保留有一定饱和度与差异度的高识别色
    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 180) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const key = `${r >> 5},${g >> 5},${b >> 5}`;
      const cur = buckets.get(key) || { count: 0, r: 0, g: 0, b: 0 };
      cur.count += 1;
      cur.r += r;
      cur.g += g;
      cur.b += b;
      buckets.set(key, cur);
    }

    const sorted = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
    const picked = [];
    for (const c of sorted) {
      const r = Math.round(c.r / c.count);
      const g = Math.round(c.g / c.count);
      const b = Math.round(c.b / c.count);
      // 过滤间距过近的颜色
      if (picked.some((p) => Math.abs(p.r - r) + Math.abs(p.g - g) + Math.abs(p.b - b) < 75)) {
        continue;
      }
      picked.push({ r, g, b });
      if (picked.length >= 5) break;
    }
    return picked.map(
      ({ r, g, b }) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`
    );
  } catch {
    return [];
  }
}

let _boardRecomputeTimer = null;
function scheduleBoardRecompute() {
  clearTimeout(_boardRecomputeTimer);
  _boardRecomputeTimer = setTimeout(recomputeBoardFromLivePalettes, 220);
}

function maybeExtractClientPalette(imgEl) {
  const rawUrl = imgEl.dataset.thumbUrl;
  if (!rawUrl) return;
  const item = state.items.find((it) => it.thumbnail === rawUrl);
  if (!item || (item.palette && item.palette.length >= 3)) return;
  const pal = extractPaletteFromImg(imgEl);
  if (pal.length) {
    item.palette = pal;
    const row = imgEl.closest(".card")?.querySelector(".card-dots");
    if (row) {
      row.innerHTML = pal
        .slice(0, 5)
        .map(
          (hex) =>
            `<span class="card-dot" style="background:${esc(hex)}" data-hex="${esc(hex)}" title="复制 ${esc(hex)}"></span>`
        )
        .join("");
    }
    scheduleBoardRecompute();
  }
}

function recomputeBoardFromLivePalettes() {
  const swatches = [];
  const fams = {};
  state.items.slice(0, 24).forEach((it) => {
    if (it.color_family) fams[it.color_family] = (fams[it.color_family] || 0) + 1;
    (it.palette || []).forEach((hex) => {
      if (!swatches.includes(hex)) swatches.push(hex);
    });
  });
  if (swatches.length >= 3 && state.board) {
    const topFam = Object.keys(fams).sort((a, b) => fams[b] - fams[a])[0] || state.board.top_family;
    state.board = {
      ...state.board,
      top_family: topFam,
      theme: {
        ...state.board.theme,
        accent: swatches[0] || state.board.theme.accent,
        muted: swatches[1] || state.board.theme.muted,
        swatches: swatches.slice(0, 5),
      },
    };
    renderBoard();
  }
}

function updateCardDotsInDom() {
  state.items.forEach((it) => {
    const row = document.querySelector(`[data-item-id="${CSS.escape(it.id)}"] .card-dots`);
    if (!row || !(it.palette || []).length) return;
    row.innerHTML = it.palette
      .slice(0, 5)
      .map(
        (hex) =>
          `<span class="card-dot" style="background:${esc(hex)}" data-hex="${esc(hex)}" title="复制 ${esc(hex)}"></span>`
      )
      .join("");
  });
}

/* ==========================================================================
   Rendering: Renderable First -> Non-Renderable Below + Sorting + Related
   ========================================================================== */
function isItemRenderable(it) {
  return Boolean(it.thumbnail) && !it.extra?.portal && !state.failedThumbs.has(it.thumbnail);
}

function getSortedGroups() {
  const renderable = [];
  const nonRenderable = [];

  for (const it of state.items) {
    if (isItemRenderable(it)) renderable.push(it);
    else nonRenderable.push(it);
  }

  const cmp = (a, b) => {
    const scoreA = Number(a.extra?._score || 0);
    const scoreB = Number(b.extra?._score || 0);
    if (state.sort === "popular") return (b.popularity || 0) - (a.popularity || 0) || scoreB - scoreA;
    if (state.sort === "free") return (b.is_free ? 1 : 0) - (a.is_free ? 1 : 0) || scoreB - scoreA;
    if (state.sort === "source") return (a.source || "").localeCompare(b.source || "") || scoreB - scoreA;
    return scoreB - scoreA;
  };

  renderable.sort(cmp);
  nonRenderable.sort(cmp);

  if (state.reversed) {
    renderable.reverse();
    nonRenderable.reverse();
  }
  return { renderable, nonRenderable };
}

function renderResults() {
  const { renderable, nonRenderable } = getSortedGroups();

  const total = renderable.length + nonRenderable.length;
  const cacheLabel = state.cached ? "内存秒出" : `${state.lastSearchMs} ms`;
  $("#statsLine").textContent = `共扫描 ${total} 项 · 可渲染 ${renderable.length} 张 · ${cacheLabel}`;

  const grid = $("#gridRenderable");
  const rCap = $("#renderableCap");
  $("#renderableCount").textContent = String(renderable.length);

  if (total === 0) {
    grid.innerHTML = "";
    rCap.classList.add("hidden");
    $("#nonRenderableSection").classList.add("hidden");
    $("#emptyState").classList.remove("hidden");
    return;
  }

  $("#emptyState").classList.add("hidden");

  if (renderable.length > 0) {
    rCap.classList.remove("hidden");
    grid.innerHTML = renderable.map(renderVisualCard).join("");
    // 监听图片加载错误：一旦破图自动降级至下方非渲染列表，保证展示区零破图
    // 若运行于 Cloudflare Worker 等无 Pillow 环境，图片加载后直接由浏览器 Canvas 补全取色
    grid.querySelectorAll("img[data-thumb-url]").forEach((img) => {
      img.addEventListener("error", () => {
        const rawUrl = img.dataset.thumbUrl;
        if (rawUrl && !state.failedThumbs.has(rawUrl)) {
          state.failedThumbs.add(rawUrl);
          renderResults();
        }
      });
      img.addEventListener("load", () => maybeExtractClientPalette(img));
      if (img.complete && img.naturalWidth > 0) maybeExtractClientPalette(img);
    });
  } else {
    rCap.classList.add("hidden");
    grid.innerHTML = "";
  }

  const nrSec = $("#nonRenderableSection");
  const nrList = $("#listNonRenderable");
  $("#nonRenderableCount").textContent = String(nonRenderable.length);

  if (nonRenderable.length > 0) {
    nrSec.classList.remove("hidden");
    nrList.innerHTML = nonRenderable.map(renderCompactEntry).join("");
  } else {
    nrSec.classList.add("hidden");
    nrList.innerHTML = "";
  }
}

function renderVisualCard(it) {
  const src = sourceMeta(it.source);
  const faved = state.favIds.has(it.id);
  const thumbSrc = `/api/thumb?url=${encodeURIComponent(it.thumbnail)}`;
  const dots = (it.palette || [])
    .slice(0, 5)
    .map(
      (hex) =>
        `<span class="card-dot" style="background:${esc(hex)}" data-hex="${esc(hex)}" title="复制 ${esc(hex)}"></span>`
    )
    .join("");
  const tags = (it.styles || []).slice(0, 2).map((t) => `<span class="tag-pill">${esc(t)}</span>`).join("");
  const badgeCls = it.is_free ? "free" : "paid";
  const badgeText = it.is_free ? "免费" : esc(it.price || "付费");

  return `
    <article class="card interactive-glow" data-item-id="${esc(it.id)}">
      <a class="card-thumb-link" href="${esc(it.url)}" target="_blank" rel="noopener">
        <img src="${thumbSrc}" data-thumb-url="${esc(it.thumbnail)}" alt="${esc(it.title)}" loading="lazy" decoding="async" />
        <span class="thumb-overlay"></span>
        <span class="source-badge">${esc(src.name)}</span>
        <span class="price-badge ${badgeCls}">${badgeText}</span>
      </a>
      <div class="card-body">
        <a class="card-title-link" href="${esc(it.url)}" target="_blank" rel="noopener" title="${esc(it.title)}">${esc(it.title)}</a>
        <div class="card-tags">${tags}</div>
        <div class="card-footer">
          <div class="card-dots">${dots}</div>
          <div class="card-actions">
            <button type="button" class="icon-action-btn ${faved ? "is-faved" : ""}" data-fav-id="${esc(it.id)}" title="${faved ? "取消收藏" : "加入收藏夹"}">★</button>
            <a class="icon-action-btn" href="${esc(it.url)}" target="_blank" rel="noopener" title="前往原站查看">↗</a>
          </div>
        </div>
      </div>
    </article>`;
}

function renderCompactEntry(it) {
  const src = sourceMeta(it.source);
  const faved = state.favIds.has(it.id);
  return `
    <div class="entry-row" data-item-id="${esc(it.id)}">
      <div class="entry-info">
        <div class="entry-top">
          <span class="entry-src">${esc(src.name)}</span>
          <span class="tag-pill">${it.is_free ? "免费直达" : esc(it.price || "原站查看")}</span>
        </div>
        <span class="entry-title" title="${esc(it.title)}">${esc(it.title)}</span>
      </div>
      <div class="card-actions">
        <button type="button" class="icon-action-btn ${faved ? "is-faved" : ""}" data-fav-id="${esc(it.id)}" title="收藏">★</button>
        <a class="entry-visit-btn" href="${esc(it.url)}" target="_blank" rel="noopener">前往 ↗</a>
      </div>
    </div>`;
}

function renderRelated(terms) {
  const box = $("#relatedChips");
  if (!box) return;
  box.innerHTML = (terms || [])
    .slice(0, 5)
    .map((t) => `<button type="button" class="rel-chip" data-rel-q="${esc(t)}">${esc(t)}</button>`)
    .join("");
}

function renderHealth(health) {
  const el = $("#healthBar");
  if (!el || !health.length) return;
  const okCount = health.filter((h) => h.ok).length;
  el.textContent = `${okCount}/${health.length} 渠道有回传`;
}

function updateFooterState() {
  const btn = $("#loadMoreBtn");
  const end = $("#endDivider");
  if (state.loading || state.loadingMore) {
    btn.classList.add("hidden");
    end.classList.add("hidden");
    return;
  }
  if (state.items.length === 0) {
    btn.classList.add("hidden");
    end.classList.add("hidden");
    return;
  }
  if (state.hasMore) {
    btn.classList.remove("hidden");
    end.classList.add("hidden");
  } else {
    btn.classList.add("hidden");
    end.classList.remove("hidden");
  }
}

/* ==========================================================================
   Compact Functional Palette Widget & PPTX Export
   ========================================================================== */
function renderBoard() {
  const b = state.board;
  if (!b) return;
  const theme = b.theme || {};
  const swatches = theme.swatches || [theme.accent, theme.title, theme.muted, theme.background, "#fb923c"].filter(Boolean);

  $("#topFamilyBadge").textContent = `${b.top_family || "橙"}系`;
  $("#advice").textContent = `${b.top_family || "橙"}色主导 · 建议：浅底 + 深标题 + 单强调色`;

  $("#boardSwatches").innerHTML = swatches
    .slice(0, 5)
    .map(
      (hex) =>
        `<span class="pw-dot" style="background:${esc(hex)}" data-hex="${esc(hex)}" title="复制 ${esc(hex)}"></span>`
    )
    .join("");

  const slots = [
    ["底色", theme.background || "#fef7ed"],
    ["主标题", theme.title || "#1c1917"],
    ["强调色", theme.accent || "#ea580c"],
    ["辅助色", theme.muted || "#78716c"],
  ];
  $("#themeSlots").innerHTML = slots
    .map(
      ([label, hex]) => `
      <div class="token-row">
        <span class="token-key">${esc(label)}</span>
        <span class="token-val" data-hex="${esc(hex)}" title="点击复制 HEX">
          <span class="token-chip" style="background:${esc(hex)}"></span>
          <span>${esc(String(hex).toUpperCase())}</span>
        </span>
      </div>`
    )
    .join("");
}

async function copyHex(hex) {
  try {
    await navigator.clipboard.writeText(hex.toUpperCase());
    showToast(`已复制色值 ${hex.toUpperCase()}`);
  } catch {
    showToast(`色值：${hex.toUpperCase()}`);
  }
}

async function exportBoardPptx() {
  const b = state.board;
  if (!b?.theme) return showToast("请先扫描一组模板后再导出");
  const btn = $("#exportBoard");
  btn.disabled = true;
  try {
    const samples = state.items
      .filter(isItemRenderable)
      .slice(0, 4)
      .map((it) => ({
        title: it.title,
        source: sourceMeta(it.source).name,
        url: it.url,
      }));
    const res = await fetch("/api/color-board", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: state.q, theme: b.theme, samples }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `幻灯雷达-配色卡-${state.q}.pptx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("已导出 PPTX 配色卡");
  } catch (err) {
    showToast(`导出失败：${err.message || err}`);
  } finally {
    btn.disabled = false;
  }
}

/* ==========================================================================
   Favorites Modal & Persistence
   ========================================================================== */
function saveFavsLocal(items) {
  try {
    localStorage.setItem(FAV_LS_KEY, JSON.stringify(items.slice(0, 120)));
  } catch {
    // ignore quota errors
  }
}

function readFavsLocal() {
  try {
    const raw = localStorage.getItem(FAV_LS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function loadFavs() {
  const local = readFavsLocal();
  try {
    const res = await fetch("/api/favorites");
    if (res.ok) {
      const data = await res.json();
      const server = data.items || [];
      const seen = new Set();
      const merged = [];
      for (const it of [...server, ...local]) {
        if (it?.id && !seen.has(it.id)) {
          seen.add(it.id);
          merged.push(it);
        }
      }
      state.favItems = merged;
    } else {
      state.favItems = local;
    }
  } catch {
    state.favItems = local;
  }
  state.favIds = new Set(state.favItems.map((x) => x.id));
  $("#favCount").textContent = String(state.favItems.length);
}

async function toggleFavorite(itemId) {
  const item = state.items.find((x) => x.id === itemId) || state.favItems.find((x) => x.id === itemId);
  if (!item) return;

  if (state.favIds.has(itemId)) {
    state.favIds.delete(itemId);
    state.favItems = state.favItems.filter((x) => x.id !== itemId);
    saveFavsLocal(state.favItems);
    fetch(`/api/favorites?id=${encodeURIComponent(itemId)}`, { method: "DELETE" }).catch(() => {});
    showToast("已从收藏夹移除");
  } else {
    state.favIds.add(itemId);
    state.favItems.unshift(item);
    saveFavsLocal(state.favItems);
    fetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item }),
    }).catch(() => {});
    showToast("已保存至收藏夹 ★");
  }

  $("#favCount").textContent = String(state.favItems.length);
  $$(`[data-fav-id="${CSS.escape(itemId)}"]`).forEach((b) => {
    b.classList.toggle("is-faved", state.favIds.has(itemId));
  });
  if (!$("#favModal").classList.contains("hidden")) {
    renderFavModal();
  }
}

function renderFavModal() {
  const grid = $("#favGrid");
  if (!state.favItems.length) {
    grid.innerHTML = `<div class="empty-glass" style="grid-column:1/-1;padding:28px;"><h3>暂无收藏模板</h3><p>在任意卡片右下角点击 ★ 即可加入收藏夹。</p></div>`;
    return;
  }
  grid.innerHTML = state.favItems
    .map((it) => (isItemRenderable(it) ? renderVisualCard(it) : renderCompactEntry(it)))
    .join("");
}

function openModal(id) {
  $(`#${id}`).classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeModal(id) {
  $(`#${id}`).classList.add("hidden");
  document.body.style.overflow = "";
}

/* ==========================================================================
   Infinite Scroll Sentinel + Event Wiring
   ========================================================================== */
function syncClearBtn() {
  $("#clearInputBtn").classList.toggle("hidden", !$("#qInput").value.trim());
}

function setupInfiniteScroll() {
  const target = $("#loadMoreArea");
  if (!target || typeof IntersectionObserver === "undefined") return;
  const io = new IntersectionObserver(
    (entries) => {
      if (entries[0].isIntersecting && state.hasMore && !state.loading && !state.loadingMore) {
        runSearch({ page: state.page + 1, append: true });
      }
    },
    { rootMargin: "220px" }
  );
  io.observe(target);
}

function wireEvents() {
  $("#searchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    runSearch({ page: 1 });
  });

  $("#qInput").addEventListener("input", syncClearBtn);
  $("#clearInputBtn").addEventListener("click", () => {
    $("#qInput").value = "";
    syncClearBtn();
    $("#qInput").focus();
  });

  // Toggles
  $("#freeOnly").addEventListener("change", (e) => {
    state.freeOnly = e.target.checked;
    $("#freeChip").classList.toggle("active", state.freeOnly);
    updateFrameworkSummary();
    runSearch({ page: 1 });
  });
  $("#forceRefresh").addEventListener("change", (e) => {
    state.refresh = e.target.checked;
    $("#refreshChip").classList.toggle("active", state.refresh);
  });

  // Related chips delegation
  $("#relatedChips").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-rel-q]");
    if (!chip) return;
    $("#qInput").value = chip.dataset.relQ;
    syncClearBtn();
    runSearch({ page: 1 });
  });

  // Sort buttons & order flip
  $$(".sort-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$(".sort-btn").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      state.sort = btn.dataset.sort;
      state.reversed = false;
      $("#reverseOrderBtn").classList.remove("is-flipped");
      renderResults();
    });
  });

  $("#reverseOrderBtn").addEventListener("click", () => {
    state.reversed = !state.reversed;
    $("#reverseOrderBtn").classList.toggle("is-flipped", state.reversed);
    renderResults();
    showToast(state.reversed ? "已反序排列当前结果" : "已恢复默认排序方向");
  });

  $("#resetFiltersBtn").addEventListener("click", resetAllFilters);

  $("#loadMoreBtn").addEventListener("click", () => {
    if (state.hasMore && !state.loadingMore) {
      runSearch({ page: state.page + 1, append: true });
    }
  });

  // Global delegation for HEX copy + favorite toggle
  document.addEventListener("click", (e) => {
    const hexEl = e.target.closest("[data-hex]");
    if (hexEl) {
      copyHex(hexEl.dataset.hex);
      return;
    }
    const favBtn = e.target.closest("[data-fav-id]");
    if (favBtn) {
      e.preventDefault();
      toggleFavorite(favBtn.dataset.favId);
    }
  });

  $("#exportBoard").addEventListener("click", exportBoardPptx);
  $("#paletteDetailBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = $("#palettePopover").classList.contains("hidden");
    setPaletteOpen(isHidden);
  });
  $("#paletteCloseBtn")?.addEventListener("click", () => setPaletteOpen(false));

  // Modals
  $("#openFavsBtn").addEventListener("click", async () => {
    await loadFavs();
    renderFavModal();
    openModal("favModal");
  });
  $("#openHelpBtn").addEventListener("click", () => openModal("helpModal"));

  $$("[data-close]").forEach((btn) =>
    btn.addEventListener("click", () => closeModal(btn.dataset.close))
  );
  $$(".modal-backdrop").forEach((bg) =>
    bg.addEventListener("click", (e) => {
      if (e.target === bg) closeModal(bg.id);
    })
  );
}

async function init() {
  bindMouseFeedback();
  setupFrameworkDrawer();
  wireEvents();
  setupInfiniteScroll();

  $("#qInput").value = state.q;
  syncClearBtn();

  try {
    const [metaRes] = await Promise.all([fetch("/api/meta"), loadFavs()]);
    if (metaRes.ok) {
      state.meta = await metaRes.json();
      renderFilterFramework();
    }
  } catch {
    showToast("初始化元数据失败，请刷新重试");
  }

  await runSearch({ page: 1 });
}

document.addEventListener("DOMContentLoaded", init);
