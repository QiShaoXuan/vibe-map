# VibeMap · 本地代码城市地图

> Inspired by CrommaCode's VibeMap.

把本地代码仓库渲染成可交互、可回放 Git 历史、支持 AI 实时读写动效与镜头跟随、可导出横向 A1 图纸（独立 SVG + PDF）的三维轴测代码城市。全仓采用 **TypeScript 模块化架构**，零第三方运行依赖（Node >= 22 开箱运行，仓库已附带预构建浏览器产物 `dist/public/`）。

## Agent 一句话启动（推荐）

无需提前安装，直接把下面这句话发给任意支持联网的 Agent（Claude Code / Codex / Antigravity / Cursor 等），即可自动拉取并启动：

```text
Start a VibeMap for <folder-path> using https://raw.githubusercontent.com/QiShaoXuan/vibe-map/main/SKILL.md
```

也可以手动一次性安装到全局 Skill 目录（无需 `npm install`，仅需 Node >= 22）：

```bash
# Antigravity / 通用 Agent（~/.agents/skills）
git clone https://github.com/QiShaoXuan/vibe-map.git ~/.agents/skills/vibemap

# 如使用 Claude Code / Codex，也可额外软链过去：
ln -s ~/.agents/skills/vibemap ~/.claude/skills/vibemap
ln -s ~/.agents/skills/vibemap ~/.codex/skills/vibemap
```

安装完成后，在任意项目里直接对 Agent 说一句话即可启动：
- 「启动 VibeMap 看看当前项目的代码地图」
- 「同时给 repo-a 和 repo-b 两个项目开 VibeMap」
- 「关闭所有运行中的 VibeMap」

也可以直接通过命令行管控单/多项目实例：

```bash
# 启动（自动分配 4174+ 空闲端口，同仓库已运行时自动复用）
node scripts/vibemap-ctl.mjs start /path/to/your/repo

# 查看当前所有运行中的实例
node scripts/vibemap-ctl.mjs list

# 停止指定仓库、端口或全部实例
node scripts/vibemap-ctl.mjs stop --all
```

## 手动运行与开发

```bash
# 1. 启动本地服务（只读分析目标仓库，默认监听 127.0.0.1:4174）
PORT=4174 npm start -- /path/to/your/repo

# 2. 修改 TypeScript 源码后：类型检查 + 重建浏览器端产物（输出至 dist/public/）
npm run typecheck
npm run build

# 3. 运行全量单元测试
npm test

# 4. 命令行无头复算仓库与指定模块 AAI 指标
npm run inspect -- /path/to/your/repo src/lib src/features/agent
```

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
| `scripts/` | TypeScript 类型检查/构建脚本与一键启停管控脚本 | [build.ts](./scripts/build.ts) · [vibemap-ctl.mjs](./scripts/vibemap-ctl.mjs) |
| `tests/` | 按模块组织的 TypeScript 单元测试套件 | `npm test` |
| `docs/` | AAI 评分公式说明与工具活动 / Git 时间轴机制 | [SCORING.md](./docs/SCORING.md) · [ACTIVITY.md](./docs/ACTIVITY.md) |

## 可选环境变量

- `PORT`：本地服务端口（默认 `4174`）
- `VIBEMAP_EXPORT_DIR`：点击导出（或按 `E`）时独立 `A1.svg` + `A1.pdf` 双文件的落盘目录（默认 `~/Downloads/vibemap-exports`）
- `VIBEMAP_CACHE_DIR`：磁盘持久化增量分析缓存目录（默认 `os.tmpdir()/vibemap-cache`，设为 `off` 可关闭）
- `VIBEMAP_TREE_SITTER_DIR`：可选 `web-tree-sitter` 语言 `.wasm` 目录；存在时自动启用对应语言的 Tree-sitter AST 解析
- `VIBEMAP_NO_SESSION_WATCH`：设为 `1` 时禁用自动尾读本地 AI 会话日志（仍保留 `fs.watch` 文件改动自动同步）
- `TS_LIB`：手动指定 `typescript.js` 路径（开发重建时未设置会自动探测本地或 VS Code 内置编译器）
