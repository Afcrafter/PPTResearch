# 幻灯雷达 · 真实模板即时扫描（SlideRadar）

> **真实模板站并发检索 · 零 AI 拼凑**  
> **Live Domain (Cloudflare Workers)**: [https://strongerbro.ccwu.cc/](https://strongerbro.ccwu.cc/)  
> **Vercel Mirror**: [https://ppt-afcraft.vercel.app/](https://ppt-afcraft.vercel.app/)  
> **Repository**: [https://github.com/Afcrafter/PPTResearch](https://github.com/Afcrafter/PPTResearch)

拒绝拼凑感与千篇一律的 AI 生成封面——**幻灯雷达（PPTResearch）** 专注于**实时并发扫描真实模板站点公开列表**，只索引真人设计作品与官方源站，智能抽取封面视觉、主题色板并直接跳转原站下载，同时支持一键导出可直接对照排版的 `.pptx` 配色卡。

---

## 核心特性

- **多渠道并发即时扫描**：一次输入短关键词，并行聚合优品 PPT、51PPT、第一 PPT、五百丁、PPT 派（PPTMind）、OfficePLUS、SlidesCarnival、tretars 等真实站点公开结果。
- **可渲染视觉优先与智能分层**：优先展示具备清晰封面的真实模板卡片，加载失败或仅提供官网检索入口的数据自动降级归纳至所有视觉卡片下方，界面零破图。
- **液态玻璃任务编排台（Aurora + Obsidian Glow）**：暖橙金弥散渐变背景结合高频液态玻璃控制台，支持场景、资源类型、风格、色系、来源筛选及多维度排序（关键词优先 / 热度优先 / 免费优先 / 来源分组）。
- **无限下滑加载更多**：内置页码分页抓取与滚动哨兵，触底自动追加扫描下一页真实模板。
- **批量封面取色 & 一键导出配色卡 PPT**：通过服务端批量单飞接口一次性萃取封面主色调（Pillars via Pillow `MEDIANCUT`），点击即可复制 HEX，或导出为 16:9 PowerPoint 配色参考卡。

---

## 性能优化架构

| 优化维度 | 实现方案 |
| --- | --- |
| **HTTP 连接复用与超时治理** | `httpx.AsyncClient` 维持 40/80 长连接池，拆分 `connect=2.5s` / `read=5.5s` 超时，国内站直连不走冗余代理重试 |
| **主机熔断保护（Circuit Breaker）** | 针对海外或偶发超时站点触发 150s 快速熔断，避免冷启动搜索被单个死链拖慢 15 秒 |
| **单飞请求去重（Singleflight）** | 搜索聚合与 `/api/thumb` 共享进程内单飞 Future，并发访问同 URL 仅触发 1 次上游抓取 |
| **有界 LRU 内存缓存 + 负缓存** | 搜索（128 槽，TTL 20m）与封面字节/色板（400 槽，TTL 7d）LRU 淘汰，坏图 URL 自动负缓存 120s |
| **批量取色管线 `POST /api/palettes`** | 将前端 16+ 并发取色请求合并为单次服务端并发扫描并预热缓存，消除浏览器连接队头阻塞 |

---

## 快速开始（本地运行）

1. 克隆仓库并安装依赖：
   ```bash
   git clone https://github.com/Afcrafter/PPTResearch.git
   cd PPTResearch
   pip install -r requirements.txt
   ```
2. 启动服务（Windows 也可直接双击 `start.bat`）：
   ```bash
   python -m uvicorn api.index:app --host 127.0.0.1 --port 8787
   ```
3. 浏览器打开 [http://127.0.0.1:8787](http://127.0.0.1:8787)。

---

## 部署到 Cloudflare Workers（支持绑定自定义域名，推荐）

项目已内置完整的 **Cloudflare Workers 全栈边缘运行时**（零依赖纯 ESM，`wrangler.toml` + `worker/` + `[assets]` 托管 `web/`）：

- **边缘独立全栈执行**：内建多源并发抓取（原生 `TextDecoder('gbk')` / UTF-8）、防盗链缩略图边缘缓存（`caches.default`）、纯 JS 构建 `.pptx` 配色卡下载，以及前端 Canvas 自动补全封面取色。**无需外部服务器即可直接在 CF 运行**。
- **可选扩展**：
  - 绑定 **Cloudflare KV Namespace（`FAVS_KV`）** 实现跨设备收藏持久保存；
  - 或配置 `BACKEND_ORIGIN` 环境变量将高算力取色回落至独立后端。

### 部署与绑定域名步骤

1. **方式 A · Cloudflare Git 自动集成（最省心）**：
   - 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → 连接 GitHub 仓库 `Afcrafter/PPTResearch`。
   - 部署命令保留默认 `npx wrangler deploy`（仓库根已有 `wrangler.toml`）。
   - 部署完成后进入 **Settings → Domains & Routes → Add → Custom domain**，输入你的域名（例如 `ppt.你的域名.com`），Cloudflare 会自动签发证书并完成解析。
2. **方式 B · 本地 CLI 手动推送**：
   ```bash
   npx wrangler deploy
   ```

---

## 部署到 Vercel

Vercel 原生支持 FastAPI（自动识别 `api/index.py` 导出的 `app = FastAPI()`），**无需 `vercel.json` 与额外构建命令**：

1. 导入仓库至 Vercel，Framework Preset 保持默认识别为 FastAPI（Python 3.10+）。
2. Build Command 与 Output Directory 均留空。
3. 如需跨实例持久化收藏夹，可配置环境变量 `KV_REST_API_URL` 与 `KV_REST_API_TOKEN`（兼容 Upstash Redis），未配置时自动降级为内存存储。

---

## 项目结构

```text
api/index.py         # FastAPI 主入口（/api/* 路由、单飞图片代理、批量取色与静态挂载）
worker/              # Cloudflare Workers 边缘全栈实现（index.js / scrapers.js / pptx.js）
wrangler.toml        # Cloudflare Workers 部署与静态资源 [assets] 配置
package.json         # Worker CLI 快捷脚本（dev / deploy）
config.py            # Python 端超时、连接池、缓存容量与熔断参数配置
scrapers/            # Python 多站并行解析器（支持分页、熔断与关键词优先重排）
services/            # Python 聚合、有界 LRU 缓存、Pillow 取色与 PPTX 导出
web/                 # 零构建静态前端（单胶囊搜索、展开式分类框架与浏览器端 Canvas 取色）
requirements.txt     # Python / Vercel 依赖清单
start.bat            # Windows 一键启动脚本
```
