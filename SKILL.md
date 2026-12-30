---
name: vibemap
description: >-
  Launch, manage, and inspect local VibeMap 3D architectural code-city maps for one or
  more repositories with a single command. Use whenever the user asks to start VibeMap,
  open a code map / architecture city / 3D dependency visualization, watch AI edits live
  on the map, monitor multiple repositories simultaneously, inspect AAI architecture
  scores, or stop running VibeMap instances.
---

# VibeMap · 一句话启动本地代码城市地图

将任意本地代码仓库启动为可交互的 3D 轴测代码城市（12 种建筑风格、AAI 公理化评分、Git 历史回放、AI 实时读写动效与镜头跟随、独立 A1 SVG+PDF 导出），支持**多项目并行监听**与 **AI 修改后自动同步更新**。

管控脚本：[scripts/vibemap-ctl.mjs](./scripts/vibemap-ctl.mjs)（位于仓库根目录下的 `scripts/`，无需 `npm install`，只要本机有 Node >= 22 即可运行）。

---

## 一句话启动标准流程

当用户说“启动 VibeMap”、“Start a VibeMap for ...”、“看看这个项目的代码地图”、“给 A 和 B 两个项目都开一下 VibeMap”时，按以下 3 步执行：

### 0. 确认本机已安装 VibeMap（若通过 URL 读取本文件，先自动拉取一次）

- 若本 `SKILL.md` 已在本地目录中，直接以当前 Skill 目录作为 `SKILL_DIR`。
- 若你是通过远程链接（如 GitHub `SKILL.md` URL）读取本文件、本机尚未安装，先执行一次浅克隆到 `~/.agents/skills/vibemap`（仓库已含预构建产物，无需 `npm install`，仅需 Node >= 22）：

```bash
test -d ~/.agents/skills/vibemap || git clone --depth 1 https://github.com/QiShaoXuan/vibe-map.git ~/.agents/skills/vibemap
```

随后将 `SKILL_DIR` 设为 `~/.agents/skills/vibemap` 继续执行下一步。

### 1. 拉起（或复用）目标仓库的本地服务

默认分析当前工作目录；用户指定目录（custom folder）或同时指定多个项目时，分别调用一次 `start` 即可（脚本会自动按 `4174+` 分配不冲突端口，若目标仓库已在运行则直接复用）：

```bash
# 启动当前目录
node "$SKILL_DIR/scripts/vibemap-ctl.mjs" start

# 启动指定目录（支持可选 --port）
node "$SKILL_DIR/scripts/vibemap-ctl.mjs" start /path/to/repo-a
node "$SKILL_DIR/scripts/vibemap-ctl.mjs" start /path/to/repo-b --port 4175
```

脚本会自动完成：
1. 若 `dist/public/` 缺失，自动执行前端编译（仓库默认已附带预构建产物，通常零构建直接启动）；
2. 检测目标仓库是否已在运行，若已运行直接返回复用地址（`status: "reused"`）；
3. 自动选择空闲本地端口并后台常驻启动，等待 HTTP 就绪后输出 JSON（含 `url`、`port`、`pid`、`root`、`log`）。

### 2. 打开并呈现给用户

- **运行在 CrommaCode 内**（`$CROMMACODE_SESSION_ID` 或 `$CROMMACODE_BRIDGE_PATH` 存在）：优先使用内置浏览器打开该 `url`（若已有同 URL 标签页直接刷新，否则 `crommacode web tab new <url>`）。
- **其他终端 / 环境**：直接把 `http://127.0.0.1:<port>/` 回复给用户（仅在用户要求时再用系统 `open` 打开）。
- 简要回报：项目路径、访问 URL、以及「已开启实时文件监听 + AI 会话跟随（右上角可开「跟随 AI」或按 `F`）」。

---

## 多项目并行与实例管理

VibeMap 采用 **1 实例 = 1 仓库** 隔离设计，每个实例拥有独立分析 Worker、磁盘增量缓存与会话路径过滤，互不串扰：

```bash
# 查看当前所有运行中的 VibeMap 实例
node "$SKILL_DIR/scripts/vibemap-ctl.mjs" list

# 停止指定仓库、指定端口或全部实例
node "$SKILL_DIR/scripts/vibemap-ctl.mjs" stop /path/to/repo-a
node "$SKILL_DIR/scripts/vibemap-ctl.mjs" stop 4175
node "$SKILL_DIR/scripts/vibemap-ctl.mjs" stop --all
```

---

## AI 修改如何自动同步到页面

启动后**开箱即用，无需额外配置**，两条实时链路通过 SSE（`/api/events`）协同工作：

1. **文件变动自动重算（适用所有 AI 工具与手动编辑）**
   - 服务端递归监听仓库源码与 `.git/HEAD`、`refs/heads/` 变更，经 420ms 防抖后推送 `change` 事件。
   - 页面处于「实时」模式时，先在对应建筑触发「变更」3D 动效，再增量重算快照并平滑更新建筑高度、依赖连线、AAI 评分与诊断标签。
   - 页面处于「历史回放」模式时，不打断当前视角，而是在底部「实时」按钮亮起更新提示，切回实时即刻同步。
2. **AI 工具调用实时动效与自动跟随**
   - 服务端内置只读尾行监听器，自动追踪本机 **Codex**（`~/.codex/sessions`）、**Claude Code**（`~/.claude/projects`）与 **Antigravity**（`~/.gemini/antigravity-cli/brain/*/transcript.jsonl`）中属于当前仓库的 `read / search / write / edit / command / agent` 调用，并在对应建筑上实时播放 3D 动效。
   - 点击右上角 **「跟随 AI」（快捷键 `F`）** 后，若正在播放历史进度条会立刻停止并切回实时，随后镜头自动追踪 AI 当前操作的模块。
   - 如需关闭自动会话日志监听，启动时传入 `--no-session-watch`（或设置 `VIBEMAP_NO_SESSION_WATCH=1`）。
   - 自研脚本或外部 Agent 也可通过 `POST http://127.0.0.1:<port>/api/activity`（请求头 `X-VibeMap-Event: 1`、`Content-Type: application/json`）主动上报工具事件。

---

## 命令行无头复算（不启页面直接查评分）

当用户只想要某仓库或模块的 AAI / IND / INF 架构指标时，可直接运行无头复算命令：

```bash
node "$SKILL_DIR/src/server/inspect.ts" /path/to/repo [moduleA moduleB ...]
```

---

## 常用环境变量

- `VIBEMAP_EXPORT_DIR`：点击右上角导出（或按 `E`）时，独立 `A1.svg` + `A1.pdf` 双文件的落盘目录（默认 `~/Downloads/vibemap-exports`）。
- `VIBEMAP_CACHE_DIR`：磁盘持久化增量分析缓存目录（默认系统临时目录下 `vibemap-cache`，设为 `off` 关闭）。
- `VIBEMAP_TREE_SITTER_DIR`：可选 `web-tree-sitter` `.wasm` 目录，存在时启用真实 AST 解析。
- `VIBEMAP_NO_SESSION_WATCH=1`：禁用自动尾读本地 AI 会话日志（仍保留 `fs.watch` 文件改动自动刷新）。
