# VibeMap · 本地代码城市地图

[English](./README.md) | 简体中文

> Inspired by CrommaCode's VibeMap · npm: [`@7sx/vibe-map`](https://www.npmjs.com/package/@7sx/vibe-map)

把本地代码仓库渲染成可交互、可回放 Git 历史、**支持 AI 实时读写动效与镜头跟随**、可导出横向 A1 图纸（独立 SVG + PDF）的三维轴测代码城市。全仓采用 TypeScript 模块化架构，零第三方运行依赖（已预构建 `dist/` 纯 JS 产物，支持 `npx` 开箱直跑，仅需 Node >= 20）。

## 核心功能与特点

- **三维建筑制图代码城市 & 浅/深双主题**：按语言与模块角色映射 12 种建筑造型，内置浅色 `Archival Rag` 与深色 `Deep Cyanotype`（`D` 键切换）双主题、Painter 2D / WebGL 2 双渲染器、流畅环绕/平移/缩放/局部放大镜（`L` / `Z`）、视角书签、架构自动巡航（`T`），以及带矢量图鉴的说明弹窗（`i` / `?`）。
- **AAI 架构评分与依赖诊断**：多语言静态分析（可选挂载 Tree-sitter `.wasm` AST），计算 **IND（独立性）**、**INF（影响力）** 与 **AAI（综合评分）** 并以 270° SVG 弧环呈现；支持强连通循环依赖（`CYC`）、Git 共同修改隐性耦合诊断、高架依赖线与地下管廊可视化，以及虚拟滚动源码与 Diff 查看器。
- **开箱即用的 AI 实时动效与镜头跟随（`F`）**：内置只读会话尾行监听器，自动探测本机 **Codex**、**Claude Code** 与 **Antigravity** 活跃工具调用（并带 `fs.watch` 工作区变更兜底与 `POST /api/activity` 接口）；按操作类型（读取/搜索/写入/编辑/命令）触发楼体脉冲光晕，自动导演支持单楼聚焦、多模块并发合帧取景、用户手势优先接管，并与底部「实时」态深度联动。
- **动态城市交通生态与高空飞行器**：
  - 行人、5 种汽车（轿车 / 掀背车 / 轿跑 / SUV / 厢式货车）与 3 种骑行者（骑车 / 摩托 / 摩托送货员）沿模块依赖箭头（`from -> to`）对应的真实道路通行，真实呈现「从起点建筑物内部出来 → 沿路通行 → 驶入终点建筑物内部消失」的 3D 门面裁切效果；
  - 机动车道 / 非机动车道 / 最外侧人行道严格三层物理分道 + 同向编队跟车 + 防堵车自动疏解，配合自动生成的正交街区联络支路，打通全城跨模块通行；
  - 4 种建筑制图风 3D 飞行器（滑翔翼 / 螺旋桨 / 喷气机 / 飞艇）定时渐变飞越城市上空并投射地面微影。
- **Git 历史回放与平滑生长动画**：将最近 4,000 次提交压缩为 240 帧可播时间轴，切换或播放时展示楼体平滑生长与拆除残影过渡，支持持久化磁盘增量缓存秒开。
- **零依赖多项目并发与 A1 图纸导出**：零第三方运行依赖、`npx` 开箱即用，自动为多个并发仓库分配端口并复用实例，支持无头 CLI 指标复算及横向 A1 图纸导出（独立 `SVG` + `PDF` / `PNG` / `ZIP`）。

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
| `src/shared/` | 跨模块共享 TS 类型契约（零运行时代码） | [shared/README.md](./src/shared/README.md) |
| `src/analysis/` | 多语言静态分析、AST 预算掩码、Tree-sitter 适配器、Git 快照与磁盘持久化增量缓存 | [analysis/README.md](./src/analysis/README.md) |
| `src/scoring/` | 目录/语言拆楼分区、强连通分量、隐性耦合与 IND/INF/AAI 架构评分 | [scoring/README.md](./src/scoring/README.md) |
| `src/city/` | 浅/深双色板、12 种建筑造型与制图基元、街区排布、高架/地下管道/环路几何 | [city/README.md](./src/city/README.md) |
| `src/render/` | 相机运动学、Painter 2D / WebGL 2 渲染、3D 实时动效、Git 生长过渡与 A1 导出 | [render/README.md](./src/render/README.md) |
| `src/ui/` | 页面布局、270° SVG 评分弧环、详情卡、图鉴说明弹窗、虚拟滚动源码/Diff、时间轴与导演 | [ui/README.md](./src/ui/README.md) |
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
