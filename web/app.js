/* 幻灯雷达 SlideRadar Frontend Controller */

const COLOR_SWATCH_MAP = {
  "蓝": "#2563eb",
  "绿": "#16a34a",
  "红": "#dc2626",
  "橙": "#ea580c",
  "紫": "#7c3aed",
  "粉": "#ec4899",
  "青": "#0d9488",
  "灰": "#64748b",
  "黑金": "#d4af37",
};

const state = {
  meta: null,
  q: "人工智能",
  scene: "",
  kind: "template",
  style: "",
  color: "",
  sources: new Set(), // empty = all
  freeOnly: false,
  refresh: false,
  sort: "relevance",
  reversed: false,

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
   Compact Liquid Glass Dropdown System
   ========================================================================== */
function closeAllDropdowns(exceptWrap = null) {
  $$(".dd-wrap.open").forEach((w) => {
    if (w !== exceptWrap) {
      w.classList.remove("open");
      const btn = w.querySelector(".dd-trigger");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
  });
}

function setupDropdowns() {
  $$(".dd-trigger").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const wrap = btn.closest(".dd-wrap");
      const isOpen = wrap.classList.contains("open");
      closeAllDropdowns(isOpen ? null : wrap);
      if (!isOpen) {
        wrap.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
      }
    });
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".dd-wrap")) closeAllDropdowns();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeAllDropdowns();
      closeModal("favModal");
      closeModal("helpModal");
    }
  });
}

function renderDropdownMenus() {
  const m = state.meta;
  if (!m) return;

  // 1. 场景
  const menuScene = $("#menuScene");
  const sceneOpts = [{ id: "", label: "全部场景" }, ...(m.scenes || [])];
  menuScene.innerHTML = sceneOpts
    .map(
      (sc) => `
      <button type="button" class="dd-option ${state.scene === sc.id ? "selected" : ""}" data-scene="${esc(sc.id)}">
        <span>${esc(sc.label)}</span>
        ${state.scene === sc.id ? "<span>✓</span>" : ""}
      </button>`
    )
    .join("");
  menuScene.querySelectorAll("[data-scene]").forEach((b) =>
    b.addEventListener("click", () => {
      const id = b.dataset.scene;
      state.scene = id;
      const picked = sceneOpts.find((s) => s.id === id);
      $("#valScene").textContent = picked ? picked.label : "全部场景";
      b.closest(".dd-wrap").classList.toggle("has-value", Boolean(id));
      if (picked?.query && !$("#qInput").value.trim()) {
        $("#qInput").value = picked.query;
        syncClearBtn();
      }
      closeAllDropdowns();
      renderDropdownMenus();
      runSearch({ page: 1 });
    })
  );

  // 2. 资源类型
  const menuKind = $("#menuKind");
  const kinds = m.kinds || [];
  menuKind.innerHTML = kinds
    .map(
      (k) => `
      <button type="button" class="dd-option ${state.kind === k.id ? "selected" : ""}" data-kind="${esc(k.id)}">
        <span>${esc(k.label)}</span>
        ${state.kind === k.id ? "<span>✓</span>" : ""}
      </button>`
    )
    .join("");
  menuKind.querySelectorAll("[data-kind]").forEach((b) =>
    b.addEventListener("click", () => {
      state.kind = b.dataset.kind;
      const kObj = kinds.find((k) => k.id === state.kind);
      $("#valKind").textContent = kObj ? kObj.label : "模板";
      b.closest(".dd-wrap").classList.toggle("has-value", state.kind !== "template");
      closeAllDropdowns();
      renderDropdownMenus();
      runSearch({ page: 1 });
    })
  );

  // 3. 风格
  const menuStyle = $("#menuStyle");
  const styles = ["", ...(m.styles || [])];
  menuStyle.innerHTML = styles
    .map(
      (st) => `
      <button type="button" class="dd-option ${state.style === st ? "selected" : ""}" data-style="${esc(st)}">
        <span>${esc(st || "不限风格")}</span>
        ${state.style === st ? "<span>✓</span>" : ""}
      </button>`
    )
    .join("");
  menuStyle.querySelectorAll("[data-style]").forEach((b) =>
    b.addEventListener("click", () => {
      state.style = b.dataset.style;
      $("#valStyle").textContent = state.style || "不限";
      b.closest(".dd-wrap").classList.toggle("has-value", Boolean(state.style));
      closeAllDropdowns();
      renderDropdownMenus();
      runSearch({ page: 1 });
    })
  );

  // 4. 色系
  const menuColor = $("#menuColor");
  const colors = ["", ...(m.colors || [])];
  menuColor.innerHTML = colors
    .map((c) => {
      const dot = c ? `<span class="color-dot" style="background:${COLOR_SWATCH_MAP[c] || "#fbbf24"}"></span>` : "";
      return `
      <button type="button" class="dd-option ${state.color === c ? "selected" : ""}" data-color="${esc(c)}">
        <span class="dd-opt-left">${dot}<span>${esc(c || "不限色系")}</span></span>
        ${state.color === c ? "<span>✓</span>" : ""}
      </button>`;
    })
    .join("");
  menuColor.querySelectorAll("[data-color]").forEach((b) =>
    b.addEventListener("click", () => {
      state.color = b.dataset.color;
      $("#valColor").textContent = state.color || "不限";
      b.closest(".dd-wrap").classList.toggle("has-value", Boolean(state.color));
      closeAllDropdowns();
      renderDropdownMenus();
      runSearch({ page: 1 });
    })
  );

  // 5. 来源站点（支持多选不立即关闭）
  const menuSource = $("#menuSource");
  const scrapableSources = (m.sources || []).filter((s) => s.scrapable !== false);
  const allSelected = state.sources.size === 0;
  menuSource.innerHTML =
    `<button type="button" class="dd-option ${allSelected ? "selected" : ""}" data-src="">
      <span>全部可抓站</span>
      ${allSelected ? "<span>✓</span>" : ""}
    </button>` +
    scrapableSources
      .map((s) => {
        const picked = state.sources.has(s.id);
        return `
        <button type="button" class="dd-option ${picked ? "selected" : ""}" data-src="${esc(s.id)}">
          <span class="dd-opt-left">
            <span class="color-dot" style="background:${esc(s.color || "#f97316")}"></span>
            <span>${esc(s.name)}</span>
          </span>
          ${picked ? "<span>✓</span>" : ""}
        </button>`;
      })
      .join("");
  menuSource.querySelectorAll("[data-src]").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const sid = b.dataset.src;
      if (!sid) {
        state.sources.clear();
      } else if (state.sources.has(sid)) {
        state.sources.delete(sid);
      } else {
        state.sources.add(sid);
      }
      updateSourceTriggerLabel();
      renderDropdownMenus();
      runSearch({ page: 1 });
    })
  );
}

function updateSourceTriggerLabel() {
  const wrap = $('[data-dd="source"]');
  if (state.sources.size === 0) {
    $("#valSource").textContent = "全部可抓站";
    wrap?.classList.remove("has-value");
  } else if (state.sources.size === 1) {
    const only = Array.from(state.sources)[0];
    $("#valSource").textContent = sourceMeta(only).name;
    wrap?.classList.add("has-value");
  } else {
    $("#valSource").textContent = `已选 ${state.sources.size} 站`;
    wrap?.classList.add("has-value");
  }
}

/* ==========================================================================
   Search, Pagination & Batched Server Palette Extraction
   ========================================================================== */
async function runSearch({ page = 1, append = false } = {}) {
  if (state.loading || (append && state.loadingMore)) return;

  const q = ($("#qInput").value || "").trim() || state.q || "人工智能";
  state.q = q;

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
    const res = await fetch(`/api/search?${params.toString()}`);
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

    // 批量预取封面主色（单飞 + 消除浏览器并发请求队列）
    enrichPalettesBatch(incoming);
  } catch (err) {
    showToast(`扫描异常：${err.message || err}`);
  } finally {
    state.loading = false;
    state.loadingMore = false;
    $("#submitBtn").disabled = false;
    $("#submitBtn .btn-label").textContent = "立即扫描";
    $("#skeletonMore").classList.add("hidden");
    $("#loadingFooter").classList.add("hidden");
    updateFooterState();
  }
}

async function enrichPalettesBatch(items) {
  const urls = items
    .filter((it) => it.thumbnail && !it.extra?.portal && !state.failedThumbs.has(it.thumbnail))
    .slice(0, 24)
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
    grid.querySelectorAll("img[data-thumb-url]").forEach((img) => {
      img.addEventListener("error", () => {
        const rawUrl = img.dataset.thumbUrl;
        if (rawUrl && !state.failedThumbs.has(rawUrl)) {
          state.failedThumbs.add(rawUrl);
          renderResults();
        }
      });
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
    .slice(0, 8)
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
   Right Sticky Palette Board & PPTX Export (图五优化)
   ========================================================================== */
function renderBoard() {
  const b = state.board;
  if (!b) return;
  const theme = b.theme || {};
  const swatches = theme.swatches || [theme.accent, theme.title, theme.muted, theme.background, "#fb923c"].filter(Boolean);

  $("#topFamilyBadge").textContent = `${b.top_family || "橙"} 系主导`;
  $("#advice").textContent = b.advice || "";

  $("#boardSwatches").innerHTML = swatches
    .slice(0, 5)
    .map(
      (hex) =>
        `<div class="swatch-tile" style="background:${esc(hex)}" data-hex="${esc(hex)}" title="点击复制 ${esc(hex)}"></div>`
    )
    .join("");

  const slots = [
    ["页面底色", theme.background || "#fef7ed"],
    ["主标题色", theme.title || "#1c1917"],
    ["核心强调", theme.accent || "#ea580c"],
    ["次级辅助", theme.muted || "#78716c"],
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
async function loadFavs() {
  try {
    const res = await fetch("/api/favorites");
    if (!res.ok) return;
    const data = await res.json();
    state.favItems = data.items || [];
    state.favIds = new Set(state.favItems.map((x) => x.id));
    $("#favCount").textContent = String(state.favItems.length);
  } catch {
    // ignore
  }
}

async function toggleFavorite(itemId) {
  const item = state.items.find((x) => x.id === itemId) || state.favItems.find((x) => x.id === itemId);
  if (!item) return;

  if (state.favIds.has(itemId)) {
    state.favIds.delete(itemId);
    state.favItems = state.favItems.filter((x) => x.id !== itemId);
    fetch(`/api/favorites?id=${encodeURIComponent(itemId)}`, { method: "DELETE" }).catch(() => {});
    showToast("已从收藏夹移除");
  } else {
    state.favIds.add(itemId);
    state.favItems.unshift(item);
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

  $("#resetFiltersBtn").addEventListener("click", () => {
    state.scene = "";
    state.kind = "template";
    state.style = "";
    state.color = "";
    state.sources.clear();
    state.freeOnly = false;
    $("#freeOnly").checked = false;
    $("#freeChip").classList.remove("active");
    $("#valScene").textContent = "全部场景";
    $("#valKind").textContent = "模板";
    $("#valStyle").textContent = "不限";
    $("#valColor").textContent = "不限";
    $$(".dd-wrap").forEach((w) => w.classList.remove("has-value"));
    updateSourceTriggerLabel();
    renderDropdownMenus();
    runSearch({ page: 1 });
  });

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
  setupDropdowns();
  wireEvents();
  setupInfiniteScroll();

  $("#qInput").value = state.q;
  syncClearBtn();

  try {
    const [metaRes] = await Promise.all([fetch("/api/meta"), loadFavs()]);
    if (metaRes.ok) {
      state.meta = await metaRes.json();
      renderDropdownMenus();
    }
  } catch {
    showToast("初始化元数据失败，请刷新重试");
  }

  await runSearch({ page: 1 });
}

document.addEventListener("DOMContentLoaded", init);
