# server · 本地只读服务、活动转发与 CLI 工具

负责在本地回环地址（`127.0.0.1`）安全托管前端与分析 Worker，接收外部工具活动事件，并将 A1 图纸直接作为独立双文件写入本机磁盘。

## 文件说明

- [server.ts](./server.ts)：HTTP + SSE 本地服务。
  - 使用 `worker_threads` 隔离运行 `repository.ts`，避免大仓扫描阻塞页面与 SSE 心跳。
  - 提供 `/api/history`、`/api/snapshot`、`/api/file`、`/api/events`、`POST /api/activity`。
  - 提供 `POST /api/export-plates`，校验同源与安全前缀后将 `<prefix>-A1.svg` 和 `<prefix>-A1.pdf` 独立写入导出目录（默认 `~/Downloads/vibemap-exports`，可用 `VIBEMAP_EXPORT_DIR` 覆盖）。
- [session-watcher.ts](./session-watcher.ts)：开箱即用的只读本地 AI 会话尾行监听器。自动发现本机 Codex（`~/.codex/sessions`）、Claude Code（`~/.claude/projects`）与 Antigravity（`~/.gemini/antigravity-cli/brain/*/transcript.jsonl`）中操作当前仓库的活跃会话 JSONL，按字节偏移增量追踪工具调用（含 Codex `apply_patch` / `function_call` / `custom_tool_call`、Claude `tool_use` 与 Antigravity 工具调用）并实时推送给 SSE，无需手动包装命令行（可通过 `VIBEMAP_NO_SESSION_WATCH=1` 关闭）。
- [activity.ts](./activity.ts)：安全路径校验（`safePath`）、Claude / Codex / 通用 JSONL 工具事件解析归一化与命令行活动转发器。
- [inspect.ts](./inspect.ts)：无头 CLI 复算器，直接输出 JSON 格式的仓库/模块评分、地块坐标、高架和立面参数。
