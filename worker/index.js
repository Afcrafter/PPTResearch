/**
 * 幻灯雷达 SlideRadar — Cloudflare Worker Edge Full-Stack Entrypoint
 * 支持自定义域名独立运行（Workers + [assets] 静态托管 + KV 可选收藏持久化 + 边缘缓存）。
 */

import { buildColorBoardPptx } from "./pptx.js";
import {
  BOOKMARKS,
  COLORS_LIST,
  KINDS_LIST,
  SCENES,
  SORTS_LIST,
  SOURCES_META,
  STYLES_LIST,
  fetchWithTimeout,
  searchEdge,
} from "./scrapers.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

// Isolate 级内存收藏回退池（未绑定 FAVS_KV 时兜底使用）
const MEM_FAVS = new Map();
const KV_KEY = "slideradar:favorites:v1";

function jsonResp(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Runtime": "cloudflare-worker",
      ...CORS,
      ...extraHeaders,
    },
  });
}

async function readFavs(env) {
  if (env?.FAVS_KV) {
    try {
      const raw = await env.FAVS_KV.get(KV_KEY, { type: "json" });
      if (Array.isArray(raw)) return raw;
    } catch {
      // fallback to memory
    }
  }
  return Array.from(MEM_FAVS.values()).sort((a, b) => b.ts - a.ts).map((v) => v.item);
}

async function writeFavs(env, items) {
  if (env?.FAVS_KV) {
    try {
      await env.FAVS_KV.put(KV_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
  }
}

async function proxyBackendIfConfigured(request, env, pathAndSearch) {
  const backend = (env?.BACKEND_ORIGIN || "").trim().replace(/\/+$/, "");
  if (!backend) return null;
  try {
    const target = `${backend}${pathAndSearch}`;
    const init = {
      method: request.method,
      headers: { "Content-Type": request.headers.get("Content-Type") || "application/json" },
      signal: AbortSignal.timeout(9000),
    };
    if (!["GET", "HEAD"].includes(request.method)) {
      init.body = await request.arrayBuffer();
    }
    const resp = await fetch(target, init);
    if (resp.ok) return resp;
  } catch {
    // 后端不可用时平滑回落至 Worker 原生执行
  }
  return null;
}

function getEdgeCache() {
  return typeof caches !== "undefined" && caches.default ? caches.default : null;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    // 1. 静态前端与首页路由（绑定 Cloudflare Workers Assets）
    // 注意：不能将 "/" 改写为 "/index.html" 再喂给 ASSETS.fetch，否则 CF Assets 默认会把 /index.html 307 重定向回 "/" 造成循环
    if (!path.startsWith("/api/")) {
      if (env?.ASSETS) {
        const assetPath = path.startsWith("/static/") ? path.slice(7) : path;
        const assetUrl = new URL(assetPath || "/", url.origin);
        return env.ASSETS.fetch(new Request(assetUrl.toString(), request));
      }
      return new Response("SlideRadar Cloudflare Worker is active. Bind [assets] in wrangler.toml.", { status: 200 });
    }

    // 2. 元数据接口
    if (path === "/api/meta") {
      return jsonResp({
        runtime: "cloudflare-worker",
        scenes: SCENES,
        sources: SOURCES_META,
        bookmarks: BOOKMARKS,
        styles: STYLES_LIST,
        colors: COLORS_LIST,
        kinds: KINDS_LIST,
        sorts: SORTS_LIST,
      });
    }

    // 3. 并发模板扫描接口（带 Cloudflare Edge Cache）
    if (path === "/api/search") {
      const refresh = url.searchParams.get("refresh") === "true";
      const edgeCache = getEdgeCache();
      const cacheKey = new Request(url.toString(), { method: "GET" });

      if (!refresh && edgeCache) {
        const hit = await edgeCache.match(cacheKey);
        if (hit) {
          const data = await hit.json();
          data.cached = true;
          return jsonResp(data, 200, { "X-Edge-Cache": "HIT" });
        }
      }

      const upstream = await proxyBackendIfConfigured(request, env, url.pathname + url.search);
      if (upstream) {
        const body = await upstream.json();
        return jsonResp(body, 200, { "X-Edge-Proxy": "backend" });
      }

      const payload = await searchEdge({
        q: url.searchParams.get("q") || "",
        sources: (url.searchParams.get("sources") || "").split(",").filter(Boolean),
        kind: url.searchParams.get("kind") || "template",
        scene: url.searchParams.get("scene") || "",
        color: url.searchParams.get("color") || "",
        style: url.searchParams.get("style") || "",
        free: url.searchParams.get("free") === "true",
        sort: url.searchParams.get("sort") || "relevance",
        page: Math.max(1, Math.min(10, Number(url.searchParams.get("page") || 1))),
      });

      const resp = jsonResp(payload, 200, { "Cache-Control": "public, max-age=600", "X-Edge-Cache": "MISS" });
      if (edgeCache && payload.items.length && ctx?.waitUntil) {
        ctx.waitUntil(edgeCache.put(cacheKey, resp.clone()));
      }
      return resp;
    }

    // 4. 同源缩略图边缘代理（解决防盗链 & HTTPS 混合内容 & Edge 缓存 7 天）
    if (path === "/api/thumb") {
      const targetUrl = url.searchParams.get("url") || "";
      if (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://")) {
        return jsonResp({ detail: "invalid url" }, 400);
      }

      const edgeCache = getEdgeCache();
      const cacheKey = new Request(url.toString(), { method: "GET" });
      if (edgeCache) {
        const hit = await edgeCache.match(cacheKey);
        if (hit) return hit;
      }

      try {
        const raw = await fetchWithTimeout(targetUrl, { timeoutMs: 5500, encoding: "bytes", bypassCircuit: true });
        if (!raw || raw.length < 120) return jsonResp({ detail: "empty image" }, 502);
        const lower = targetUrl.toLowerCase();
        const media = lower.endsWith(".png")
          ? "image/png"
          : lower.endsWith(".webp")
            ? "image/webp"
            : lower.endsWith(".gif")
              ? "image/gif"
              : "image/jpeg";
        const imgResp = new Response(raw, {
          status: 200,
          headers: {
            "Content-Type": media,
            "Cache-Control": "public, max-age=86400, s-maxage=604800",
            ...CORS,
          },
        });
        if (edgeCache && ctx?.waitUntil) {
          ctx.waitUntil(edgeCache.put(cacheKey, imgResp.clone()));
        }
        return imgResp;
      } catch (err) {
        return jsonResp({ detail: `thumb fetch failed: ${err.message}` }, 502);
      }
    }

    // 5. 批量取色（无后端时由客户端 Canvas 实时量化封面主色）
    if (path === "/api/palettes" && request.method === "POST") {
      const upstream = await proxyBackendIfConfigured(request.clone(), env, url.pathname);
      if (upstream) return upstream;
      const body = await request.json().catch(() => ({}));
      const urls = Array.isArray(body.urls) ? body.urls.slice(0, 24) : [];
      const palettes = {};
      for (const u of urls) {
        palettes[u] = { ok: true, palette: [], theme: {}, family: "", client_extract: true };
      }
      return jsonResp({ palettes });
    }

    // 6. 收藏夹 CRUD（CF KV / Isolate 内存 + 前端 localStorage 同步）
    if (path === "/api/favorites") {
      if (request.method === "GET") {
        const items = await readFavs(env);
        return jsonResp({ items });
      }
      if (request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const item = body.item;
        if (!item?.id) return jsonResp({ detail: "missing id" }, 400);
        MEM_FAVS.set(item.id, { item, ts: Date.now() });
        const cur = await readFavs(env);
        const merged = [item, ...cur.filter((x) => x.id !== item.id)];
        await writeFavs(env, merged);
        return jsonResp({ ok: true });
      }
      if (request.method === "DELETE") {
        const id = url.searchParams.get("id") || "";
        MEM_FAVS.delete(id);
        const cur = await readFavs(env);
        await writeFavs(env, cur.filter((x) => x.id !== id));
        return jsonResp({ ok: true });
      }
    }

    // 7. 导出 16:9 配色卡 PPTX（纯 JS OOXML ZIP 构建）
    if (path === "/api/color-board" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const pptxBytes = buildColorBoardPptx(body.query || "", body.theme || {}, body.samples || []);
      const filename = "幻灯雷达-配色卡.pptx";
      return new Response(pptxBytes, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
          "Cache-Control": "no-store",
          ...CORS,
        },
      });
    }

    return jsonResp({ detail: "Not Found" }, 404);
  },
};
