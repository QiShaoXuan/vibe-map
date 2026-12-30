---
name: vibemap
description: >-
  Launch, manage, and inspect local VibeMap 3D architectural code-city maps for one or
  more repositories with a single npx command. Use whenever the user asks to start
  VibeMap, open a code map / architecture city / 3D dependency visualization, watch AI
  edits live on the map, monitor multiple repositories simultaneously, inspect AAI
  architecture scores, or stop running VibeMap instances.
---

# VibeMap · One-Sentence Local 3D Code-City Map

Render any local repository into an interactive 3D axonometric code city featuring 12 architectural building styles, AAI axiomatic architecture scoring, Git history replay, **live AI read/write VFX and camera following**, and standalone A1 SVG + PDF plate export. Supports **multi-repository parallel watching** and **automatic live updates when AI edits code**.

Powered by a zero-dependency prebuilt npm package via `npx -y @7sx/vibe-map` — **no `git clone` and no `npm install` required** (Node >= 20; if npm registry access is restricted, fall back to `npx -y github:QiShaoXuan/vibe-map`).

---

## Standard One-Sentence Launch Workflow

Whenever the user asks to start VibeMap, visualize a repository's architecture, or launch VibeMap for one or more folders, follow these 2 steps:

### 1. Start (or Reuse) the Local VibeMap Server via `npx`

Defaults to the current working directory. If the user specifies a custom folder or multiple repositories, invoke the command once per repository (automatically assigns free ports starting at `4174` and reuses an existing instance if that repository is already running):

```bash
# Launch for the current working directory
npx -y @7sx/vibe-map

# Launch for specific folders (`start` is optional; `--port` is optional)
npx -y @7sx/vibe-map /path/to/repo-a
npx -y @7sx/vibe-map /path/to/repo-b --port 4175
```

The CLI automatically:
1. Reuses an already-running instance for the same repository (`status: "reused"`).
2. Picks an available loopback port, spawns a detached background server, waits until HTTP is ready, and prints JSON (`url`, `port`, `pid`, `root`, `log`).

### 2. Open and Present the Map to the User

- **Inside CrommaCode** (`$CROMMACODE_SESSION_ID` or `$CROMMACODE_BRIDGE_PATH` is set): open the URL in the native in-app browser (reuse a matching tab via `crommacode web nav`, or open a new tab via `crommacode web tab new <url>`).
- **Other terminals / environments**: reply directly with the `http://127.0.0.1:<port>/` URL (only run system `open` if the user asks).
- Briefly confirm the repository path, URL, and that live file watching + AI follow mode (`F` or the Follow AI toggle in the top-right toolbar) are active.

---

## Multi-Project Management

VibeMap isolates each repository in its own instance (dedicated analysis Worker, incremental disk cache, and scoped session-log filtering):

```bash
# List all running VibeMap instances
npx -y @7sx/vibe-map list

# Stop by repository path, port, or stop all instances
npx -y @7sx/vibe-map stop /path/to/repo-a
npx -y @7sx/vibe-map stop 4175
npx -y @7sx/vibe-map stop --all
```

---

## Live Sync When AI Modifies Code

Works out of the box with zero extra setup via two real-time SSE (`/api/events`) pipelines:

1. **Automatic Re-Analysis on File Changes (Works with Any AI Tool or Manual Edits)**
   - The server recursively watches repository source files plus `.git/HEAD` and `refs/heads/`, debouncing by 420ms before broadcasting a `change` event.
   - In **Live** mode, the map plays a 3D change highlight on the affected building, incrementally recomputes the snapshot via file-stamp and disk cache, and smoothly updates building heights, dependency links, AAI scores, and diagnostics.
   - While reviewing **Git history**, playback is never interrupted — the Live button highlights to indicate new workspace changes and syncs immediately upon returning to Live.
2. **Real-Time AI Tool VFX & Camera Following**
   - A built-in read-only tail watcher automatically tracks active local **Codex** (`~/.codex/sessions`), **Claude Code** (`~/.claude/projects`), and **Antigravity** (`~/.gemini/antigravity-cli/brain/*/transcript.jsonl`) tool calls (`read`, `search`, `write`, `edit`, `command`, `agent`) scoped strictly to the target repository.
   - Enabling **Follow AI** (`F`) immediately stops Git playback (if active), switches to Live, and flies the camera to follow whichever module the AI is reading or editing.
   - Pass `--no-session-watch` (or set `VIBEMAP_NO_SESSION_WATCH=1`) to disable automatic session-log tailing while keeping file-change syncing.
   - Custom agents or scripts can also push tool events directly to `POST http://127.0.0.1:<port>/api/activity` with headers `X-VibeMap-Event: 1` and `Content-Type: application/json`.

---

## Headless Architecture Inspection (No Browser Needed)

When the user only wants AAI / IND / INF scores or module diagnostics without opening the UI:

```bash
npx -y @7sx/vibe-map inspect /path/to/repo [moduleA moduleB ...]
```

---

## Environment Variables

- `VIBEMAP_EXPORT_DIR`: Directory where standalone `A1.svg` + `A1.pdf` plates are saved on Export / `E` (default `~/Downloads/vibemap-exports`).
- `VIBEMAP_CACHE_DIR`: Persistent incremental analysis cache directory (default `os.tmpdir()/vibemap-cache`; set to `off` to disable).
- `VIBEMAP_TREE_SITTER_DIR`: Optional directory with `web-tree-sitter` `.wasm` grammars for native Tree-sitter AST parsing.
- `VIBEMAP_NO_SESSION_WATCH=1`: Disable automatic local AI session-log tailing (keeps `fs.watch` live reload active).
