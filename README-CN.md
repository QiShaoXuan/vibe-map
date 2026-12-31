# VibeMap · 本地代码城市地图

[English](./README.md) | 简体中文

> Inspired by CrommaCode's VibeMap · npm: [`@7sx/vibe-map`](https://www.npmjs.com/package/@7sx/vibe-map)

把本地代码仓库渲染成可交互、可回放 Git 历史、**支持 AI 实时读写动效与镜头跟随**、可导出横向 A1 图纸（独立 SVG + PDF）的三维轴测代码城市。全仓采用 TypeScript 模块化架构，零第三方运行依赖（已预构建 `dist/` 纯 JS 产物，支持 `npx` 开箱直跑，仅需 Node >= 20）。

## 功能简介

- **把代码变成一座看得懂的城市**：不同语言和职责的模块会长成 12 种风格各异的建筑，支持浅色纸纹与深色蓝图两套主题，以及根据系统语言自动切换的中英双语界面，随时旋转缩放、点楼看源码。
- **一眼看出代码健不健康**：自动给整个仓库和每个模块打分，哪块代码太臃肿、哪几个模块互相缠着依赖、哪些文件总是一起改，直接标在地图上。
- **像看直播一样围观 AI 写代码**：开着它让 Codex、Claude Code 或 Antigravity 干活，AI 读到哪、改到哪，对应的楼就会亮起来；打开「跟随 AI」，镜头还会自动追着它跑。
- **整座城市是活的**：搬货的送货员、5 种汽车和 3 种骑手会按模块依赖从起点楼里出来、沿真实街道送达终点楼里；闲散人等则在全城道路与广场自由漫步，天上时不时还有小飞机悠闲掠过。
- **回放项目是怎么一步步长大的**：拖动底部时间轴，就能看到这座城市从第一次提交慢慢拔地而起的完整过程。
- **零配置、多项目同开、还能出海报**：一条 `npx` 命令直接跑，同时盯好几个项目也不打架，喜欢的话还能一键导出高清横向 A1 建筑图纸。

## 一句话启动（Agent Skill / `npx`）

### 方式 A：直接让 Agent 一句话启动（无需提前安装）

把下面任意一句发给支持联网的 Agent（Claude Code / Codex / Antigravity / Cursor 等），即可自动通过 `npx -y @7sx/vibe-map` 拉起服务并打开地图：

```text
# 针对当前项目
Start a VibeMap for this project using https://unpkg.com/@7sx/vibe-map/SKILL.md

# 针对指定目录
Start a VibeMap for <folder-path> using https://unpkg.com/@7sx/vibe-map/SKILL.md

# 中文版
用 https://unpkg.com/@7sx/vibe-map/SKILL.md 为 <目录路径> 启动一个 VibeMap
```

### 方式 B：终端直接 `npx` 启动（无需 clone / `npm install`）

```bash
# 启动当前目录（自动分配 4174+ 空闲端口，同仓库已运行时自动复用）
npx -y @7sx/vibe-map

# 启动指定目录（支持同时启动多个项目）
npx -y @7sx/vibe-map /path/to/repo-a
npx -y @7sx/vibe-map /path/to/repo-b --port 4175

# 查看当前所有运行中的实例
npx -y @7sx/vibe-map list

# 停止指定仓库、端口或全部实例
npx -y @7sx/vibe-map stop /path/to/repo-a
npx -y @7sx/vibe-map stop --all

# 无头复算仓库与指定模块 AAI 指标
npx -y @7sx/vibe-map inspect /path/to/repo src/lib
```

### 方式 C：安装为本地全局 Skill（以后无需每次传链接）

```bash
# Antigravity / 通用 Agent
npx skills add QiShaoXuan/vibe-map
# 或手动下载单个 SKILL.md 即可（底层由 npx 自动拉起）
```

安装完成后，在任意项目里对 Agent 直接说：「启动 VibeMap 看看当前项目的代码地图」即可。

## 本地开发与发布

```bash
# 1. 类型检查 + 编译浏览器与服务端产物至 dist/（需要 TypeScript 6，例如 npm install --no-save typescript@6）
npm run typecheck
npm run build

# 2. 启动本地服务（默认监听 127.0.0.1:4174）
PORT=4174 npm start -- /path/to/your/repo

# 3. 运行全量单元测试（需 Node >= 22）
npm test
```

发布通过 GitHub Actions OIDC Trusted Publishing（[.github/workflows/publish.yml](./.github/workflows/publish.yml)）自动完成，更新 `package.json` 版本号后推送对应 `v*` 标签即可。

## 模块目录说明

每个核心模块目录内都配有独立的 `README.md`，说明模块职责、数据流与扩展点：

| 目录 | 职责 | 说明 |
| --- | --- | --- |
| `SKILL.md` | Agent 一句话启动与多项目管控技能文档 | [SKILL.md](./SKILL.md) |
| `src/shared/` | 跨模块共享 TS 类型契约与纯工具函数（`path` / `target`） | [shared/README.md](./src/shared/README.md) |
| `src/analysis/` | 多语言静态分析、AST 预算掩码、Tree-sitter 适配器、Git 快照与磁盘持久化增量缓存 | [analysis/README.md](./src/analysis/README.md) |
| `src/scoring/` | 目录/语言拆楼分区、强连通分量、隐性耦合与 IND/INF/AAI 架构评分 | [scoring/README.md](./src/scoring/README.md) |
| `src/city/` | 浅/深双色板、12 种建筑造型与制图基元、街区排布、高架/地下管道/环路几何 | [city/README.md](./src/city/README.md) |
| `src/render/` | 相机运动学、Painter 2D / WebGL 2 渲染、3D 实时动效、Git 生长过渡与 A1 导出 | [render/README.md](./src/render/README.md) |
| `src/ui/` | 页面布局、中英双语 i18n、270° SVG 评分弧环、详情卡、图鉴说明弹窗、虚拟滚动源码/Diff、时间轴与导演 | [ui/README.md](./src/ui/README.md) |
| `src/server/` | 本地只读 HTTP/SSE 服务、AI 会话只读尾行监听、双文件 A1 落盘、活动转发与 CLI 复算器 | [server/README.md](./src/server/README.md) |
| `scripts/` | TypeScript 类型检查/构建脚本与 `npx` 一键启停管控脚本 | [build.ts](./scripts/build.ts) · [vibemap-ctl.mjs](./scripts/vibemap-ctl.mjs) |
| `tests/` | 按模块组织的 TypeScript 单元测试套件 | `npm test` |
| `docs/` | AAI 评分公式说明与工具活动 / Git 时间轴机制 | [SCORING.md](./docs/SCORING.md) · [ACTIVITY.md](./docs/ACTIVITY.md) |

## 可选环境变量

- `PORT`：本地服务端口（默认 `4174`）
- `VIBEMAP_EXPORT_DIR`：点击导出（或按 `E`）时独立 `A1.svg` + `A1.pdf` 双文件的落盘目录（默认 `~/Downloads/vibemap-exports`）
- `VIBEMAP_CACHE_DIR`：磁盘持久化增量分析缓存目录（默认 `os.tmpdir()/vibemap-cache`，设为 `off` 可关闭）
- `VIBEMAP_TREE_SITTER_DIR`：可选 `web-tree-sitter` 语言 `.wasm` 目录；存在时自动启用对应语言的 Tree-sitter AST 解析
- `VIBEMAP_NO_SESSION_WATCH`：设为 `1` 时禁用自动尾读本地 AI 会话日志（仍保留 `fs.watch` 文件改动自动同步）
- `TS_LIB`：手动指定 `typescript.js` 路径（开发重建时未设置会自动探测本地或 VS Code 内置编译器）
