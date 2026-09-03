# 幻灯雷达 SlideRadar

大学作业最耗时间的不是写字，是翻六个模板站、看八百张封面、最后还被说「这个像 AI 生成的」。

幻灯雷达不做生成，只做检索：你输入关键词，它并行扫描你本来就在用的模板站公开列表，抽出封面、风格标签和配色，点一下跳回原站下载。

对应桌面收藏夹「PPT 资源」：

- OfficePLUS
- 优品 PPT
- PPT+（插件站，只给入口）
- PPTMind / PPT派
- tretars（样机）
- 五百丁

另外补了两个公开列表很稳的源：51PPT、第一 PPT，以及一个欧美免费版式源 SlidesCarnival。

## 它解决什么

| 痛点 | 做法 |
| --- | --- |
| 每个站都要搜一遍 | 一次关键词，并行抓公开搜索页 |
| AI 模板老师不认 | 只索引真人设计站的现成封面 |
| 配色要从头挑 | 从封面量化 5 色，映射成 PPT 主题槽 |
| 素材/图表/背景分散 | 用「资源」过滤：模板 / 图表 / 背景 / 素材 / 样机 |
| 下载踩付费墙 | 本工具不存 pptx，只跳原站 |

## 怎么用（本地）

1. 双击 `start.bat`（等价于 `python -m uvicorn api.index:app --host 127.0.0.1 --port 8787`）
2. 浏览器打开 http://127.0.0.1:8787
3. 点场景花片（开题答辩、课程汇报…）或自己输入短词
4. 看封面和色点，点开原站下载
5. 需要的话「导出配色卡 PPT」，对着色卡改自己的作业页

关键词要短：搜 `答辩`、`绿色低碳`，不要搜 `大学生毕业设计论文答辩PPT模板`。

## 部署到 Vercel

Vercel 对 FastAPI 是原生支持（零配置）：入口文件导出顶层 `app = FastAPI()` 实例即可被自动识别。本项目入口为 `api/index.py`，**不需要 vercel.json、不需要构建命令、不需要输出目录**。

1. 把仓库导入 Vercel（Framework Preset 会自动识别为 FastAPI）
2. 项目设置里确认：
   - 框架预设：FastAPI（自动）
   - 构建命令：留空
   - 输出目录：留空（根目录无静态站构建）
   - Python 版本：3.10+
3. 部署后 `https://<你的项目>.vercel.app/` 即前端页面，`/api/*` 全部走 `api/index.py`

Vercel 会自动把 `app.mount("/static", StaticFiles(directory="web"))` 的目录在构建期提升到 CDN，所以 `/static/*` 静态资源也由边缘网络直接返回。

> 为什么没有 vercel.json rewrites？新版 Vercel Python Runtime 会把所有请求直接路由到检测到的 FastAPI 入口（含全部 `/api/*`），再加 `"/api/(.*)" → "/api/index"` 这类 rewrite 反而会把原始路径改写掉、导致 404。

### Serverless 适配说明

- **文件系统只读**：python-pptx 配色卡全程在内存（`io.BytesIO`）构建，用 `StreamingResponse` 返回；封面图/取色也不落盘（原 `data/thumbs/`、`data/radar.db` 已废弃）
- **缓存**：搜索缓存、封面缓存为进程内存（TTL 20 分钟 / 7 天），随实例生灭，丢缓存只是重新抓取
- **收藏持久化（可选）**：配置 Vercel KV（环境变量 `KV_REST_API_URL` + `KV_REST_API_TOKEN`，Upstash 格式也兼容）后收藏跨实例持久；未配置时降级为内存，冷启动会丢
- **限制**：搜索会并发抓取模板站公开搜索页，海外节点访问国内站点可能慢或被反爬；Vercel 函数有执行时长限制，个别慢源偶发超时会自动跳过（`health` 字段可见）。最稳的还是本地跑

## 项目结构（Vercel 版）

```
api/index.py         # FastAPI 入口（全部 /api/* 路由 + 静态挂载），无 uvicorn.run
config.py            # 配置（路径/超时/UA）
scrapers/            # 各模板站爬虫（纯 httpx，无磁盘 I/O）
services/            # 聚合/缓存/取色/主题板（缓存已 Serverless 化）
web/                 # 纯静态前端（无构建步骤）
requirements.txt     # Vercel 依赖声明（置于仓库根）
```

## 设计原则

- 只抓公开列表和封面图，不批量下载模板文件
- 付费站（如五百丁）只展示信息和原站链接
- 结果缓存 20 分钟，勾选「强制刷新」才重抓
- 封面图进程内存缓存，重复搜索秒开

## 自己加网站

1. 在 `scrapers/` 新建一个类，继承 `BaseScraper`，实现 `search()`
2. 到 `scrapers/registry.py` 注册
3. 重启即可

## 技术栈

Python 3.10 + FastAPI + httpx + BeautifulSoup + Pillow + python-pptx，前端是无构建步骤的静态页。本地双击 `start.bat`，线上原生部署到 Vercel。
