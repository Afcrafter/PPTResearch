const state = {
  meta: null,
  scene: "",
  kind: "template",
  style: "",
  color: "",
  sources: [],
  last: null,
  view: "home",
  hydrated: new Set(),
};

const $ = (id) => document.getElementById(id);

function pill(label, value, group, current) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "pill" + (current === value ? " active" : "");
  b.textContent = label;
  b.addEventListener("click", () => {
    if (group === "sources") {
      if (!value) {
        state.sources = [];
      } else if (state.sources.includes(value)) {
        state.sources = state.sources.filter((x) => x !== value);
      } else {
        state.sources.push(value);
      }
    } else {
      state[group] = state[group] === value ? (group === "kind" ? "template" : "") : value;
    }
    renderFilters();
    if (state.last || $("q").value.trim() || state.scene) runSearch();
  });
  return b;
}

function renderFilters() {
  if (!state.meta) return;
  $("scenes").innerHTML = "";
  state.meta.scenes.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip" + (state.scene === s.id ? " active" : "");
    b.textContent = s.label;
    b.title = s.hint;
    b.addEventListener("click", () => {
      state.scene = state.scene === s.id ? "" : s.id;
      if (!$("q").value.trim()) $("q").value = s.query;
      renderFilters();
      runSearch();
    });
    $("scenes").appendChild(b);
  });

  $("kinds").innerHTML = "";
  state.meta.kinds.forEach((k) => $("kinds").appendChild(pill(k.label, k.id, "kind", state.kind)));

  $("styles").innerHTML = "";
  $("styles").appendChild(pill("不限", "", "style", state.style));
  state.meta.styles.forEach((s) => $("styles").appendChild(pill(s, s, "style", state.style)));

  $("colors").innerHTML = "";
  $("colors").appendChild(pill("不限", "", "color", state.color));
  state.meta.colors.forEach((s) => $("colors").appendChild(pill(s, s, "color", state.color)));

  $("sources").innerHTML = "";
  $("sources").appendChild(pill("全部可抓站", "", "sources", state.sources.length ? "x" : ""));
  state.meta.sources.filter((s) => s.scrapable).forEach((s) => {
    const b = pill(s.name, s.id, "sources", state.sources.includes(s.id) ? s.id : "");
    if (state.sources.includes(s.id)) b.classList.add("active");
    $("sources").appendChild(b);
  });

  $("bookmarks").innerHTML = "";
  (state.meta.bookmarks || []).forEach((b) => {
    const a = document.createElement("a");
    a.className = "bookmark";
    a.href = b.url;
    a.target = "_blank";
    a.innerHTML = `<b>${b.name}</b><br><small>${b.blurb}</small>`;
    $("bookmarks").appendChild(a);
  });
}

function thumbUrl(url) {
  if (!url) return "";
  return "/api/thumb?url=" + encodeURIComponent(url);
}

function cardEl(item) {
  const el = document.createElement("article");
  el.className = "card";
  el.dataset.id = item.id;
  const pal = (item.palette || []).slice(0, 5);
  el.innerHTML = `
    <div class="thumb" style="background-image:url('${item.thumbnail ? thumbUrl(item.thumbnail) : ""}')">
      <span class="src">${item.source}</span>
      ${item.is_free ? "" : `<span class="price">${item.price || "付费"}</span>`}
    </div>
    <div class="meta">
      <h3>${escapeHtml(item.title)}</h3>
      <div class="tags">${(item.styles || []).slice(0, 3).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>
      <div class="palette">${pal.map((c) => `<i style="background:${c}" title="${c}"></i>`).join("")}</div>
    </div>`;
  el.addEventListener("click", () => openDrawer(item));
  return el;
}

function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function renderResults(data) {
  state.last = data;
  const items = data.items || [];
  $("status").textContent = items.length
    ? `「${data.query}」扫到 ${items.length} 套真实模板。展开词：${(data.expanded || []).join(" / ")}`
    : "这一轮是空的。试试更短的词，或勾选强制刷新。";
  $("health").innerHTML = (data.health || []).map((h) => {
    const name = (data.sources || []).find((s) => s.id === h.id)?.name || h.id;
    return `<span class="dot ${h.ok ? "ok" : "bad"}">${name} ${h.ok ? h.count : "失败"}</span>`;
  }).join("");
  $("cards").innerHTML = "";
  if (!items.length) {
    $("cards").innerHTML = `<div class="empty">没有命中。常见原因：站点超时、关键词太长、或该站正在防爬。可以先用优品PPT / 51PPT 这两个源。</div>`;
  } else {
    items.forEach((it) => $("cards").appendChild(cardEl(it)));
    items.slice(0, 16).forEach((it) => hydratePalette(it));
  }
  renderBoard(data.palette_board, items);
}

function renderBoard(board, items) {
  if (!board) return;
  $("board-advice").textContent = board.advice || "";
  $("board-swatches").innerHTML = (board.theme?.swatches || []).map((c) =>
    `<div class="swatch hex" data-hex="${c}" style="background:${c}" title="点击复制 ${c}"></div>`
  ).join("");
  const t = board.theme || {};
  $("board-theme").innerHTML = [
    ["背景", t.background],
    ["标题", t.title],
    ["强调", t.accent],
    ["辅助", t.muted],
  ].map(([k, v]) => `<dt>${k}</dt><dd class="hex" data-hex="${v}">${v || "-"}</dd>`).join("");
  $("board-swatches").querySelectorAll(".hex").forEach(bindCopy);
  $("board-theme").querySelectorAll(".hex").forEach(bindCopy);
}

function bindCopy(el) {
  el.addEventListener("click", async (e) => {
    e.stopPropagation();
    const hex = el.dataset.hex;
    if (!hex) return;
    await navigator.clipboard.writeText(hex);
    const old = el.textContent;
    if (el.tagName === "DD") el.textContent = "已复制";
    setTimeout(() => { if (el.tagName === "DD") el.textContent = old; }, 900);
  });
}

async function hydratePalette(item) {
  if (!item.thumbnail || state.hydrated.has(item.id)) return;
  state.hydrated.add(item.id);
  try {
    const res = await fetch("/api/palette?url=" + encodeURIComponent(item.thumbnail));
    if (!res.ok) return;
    const data = await res.json();
    item.palette = data.palette || item.palette;
    item.color_family = data.family || item.color_family;
    const card = document.querySelector(`.card[data-id="${CSS.escape(item.id)}"] .palette`);
    if (card) {
      card.innerHTML = (item.palette || []).slice(0, 5).map((c) => `<i style="background:${c}" title="${c}"></i>`).join("");
    }
  } catch (_) {}
}

function closeDrawer() {
  $("drawer").classList.remove("open");
}

function openDrawer(item) {
  const d = $("drawer");
  const theme = (state.last?.palette_board?.theme) || {};
  $("drawer-body").innerHTML = `
    ${item.thumbnail ? `<img class="preview" src="${thumbUrl(item.thumbnail)}" alt="">` : ""}
    <h2>${escapeHtml(item.title)}</h2>
    <p class="muted">${escapeHtml(item.source)} · ${item.is_free ? "免费/原站下载" : (item.price || "原站可能收费")} · ${escapeHtml((item.styles || []).join(" / "))}</p>
    <div class="swatch-row">${(item.palette || []).map((c) => `<div class="swatch hex" data-hex="${c}" style="background:${c}"></div>`).join("")}</div>
    <p class="muted">点击色块复制色号。建议：标题 ${theme.title || "#0f172a"}，强调 ${item.palette?.[0] || theme.accent || "#2563eb"}，投影用浅底。</p>
    <div class="actions">
      <a href="${item.url}" target="_blank" rel="noopener">打开原站</a>
      <button class="alt" type="button" id="fav-btn">收藏这套</button>
      <button class="alt" type="button" id="copy-palette">复制配色 JSON</button>
    </div>
  `;
  d.classList.add("open");
  $("drawer-body").querySelectorAll(".hex").forEach(bindCopy);
  $("fav-btn").addEventListener("click", async () => {
    await fetch("/api/favorites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item }) });
    $("fav-btn").textContent = "已收藏";
  });
  $("copy-palette").addEventListener("click", async () => {
    await navigator.clipboard.writeText(JSON.stringify({ title: item.title, palette: item.palette, url: item.url }, null, 2));
    $("copy-palette").textContent = "已复制";
  });
}

async function runSearch() {
  const q = $("q").value.trim();
  const params = new URLSearchParams();
  params.set("q", q);
  params.set("kind", state.kind);
  if (state.scene) params.set("scene", state.scene);
  if (state.style) params.set("style", state.style);
  if (state.color) params.set("color", state.color);
  if (state.sources.length) params.set("sources", state.sources.join(","));
  if ($("free").checked) params.set("free", "true");
  if ($("refresh").checked) params.set("refresh", "true");
  $("status").textContent = "正在并行扫描模板站…";
  $("cards").innerHTML = "";
  try {
    const res = await fetch("/api/search?" + params.toString());
    const data = await res.json();
    renderResults(data);
  } catch (err) {
    $("status").textContent = "搜索失败：" + err;
  }
}

async function loadFavs() {
  const res = await fetch("/api/favorites");
  const data = await res.json();
  $("fav-cards").innerHTML = "";
  (data.items || []).forEach((it) => $("fav-cards").appendChild(cardEl(it)));
  if (!(data.items || []).length) $("fav-cards").innerHTML = `<div class="empty">还没有收藏。看到顺眼的封面就收，下次作业直接复用配色。</div>`;
}

function setView(view) {
  state.view = view;
  $("home-panel").hidden = view !== "home";
  $("fav-panel").hidden = view !== "favs";
  if (view === "favs") loadFavs();
}

$("search-form").addEventListener("submit", (e) => {
  e.preventDefault();
  setView("home");
  runSearch();
});
document.querySelectorAll("nav [data-view]").forEach((b) => {
  b.addEventListener("click", () => setView(b.dataset.view));
});
$("drawer-close").addEventListener("click", closeDrawer);
$("drawer").addEventListener("click", (e) => { if (e.target === $("drawer")) closeDrawer(); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeDrawer();
});
$("export-board").addEventListener("click", async () => {
  if (!state.last?.palette_board?.theme) return;
  const res = await fetch("/api/color-board", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: state.last.query,
      theme: state.last.palette_board.theme,
      samples: (state.last.items || []).slice(0, 6),
    }),
  });
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "幻灯雷达-配色卡.pptx";
  a.click();
});

(async function init() {
  const res = await fetch("/api/meta");
  state.meta = await res.json();
  renderFilters();
})();
