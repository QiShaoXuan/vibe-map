# VibeMap · Local 3D Code-City Map

English | [简体中文](./README-CN.md)

> Inspired by CrommaCode's VibeMap · npm: [`@7sx/vibe-map`](https://www.npmjs.com/package/@7sx/vibe-map)

Render any local repository into an interactive 3D axonometric code city with Git history replay, **live AI read/write VFX and camera following**, AAI architectural scoring, and landscape A1 architectural plate exports (standalone SVG + PDF). Built with a TypeScript modular architecture and zero runtime dependencies (ships with prebuilt `dist/` pure JS artifacts for instant `npx` execution on Node >= 20).

## What It Does

- **Turn your codebase into a living city**: Modules grow into 12 distinct architectural styles based on their language and role, with crisp light and dark themes plus built-in English/Chinese UI (auto-detected from system language) you can freely orbit, zoom, and inspect.
- **Spot messy architecture at a glance**: Scores your whole repo and every module, highlighting oversized hotspots, tangled circular dependencies, and files that always change together right on the map.
- **Watch your AI code live**: Works out of the box with Codex, Claude Code, and Antigravity — buildings light up as your agent reads or edits files, and Follow AI smoothly tracks its work like a live camera director.
- **A city full of motion**: Cargo-carrying porters, 5 car models, and 3 rider types emerge from source buildings, follow real streets along your module dependencies, and head inside destination buildings; free-roaming wanderers stroll across streets and plazas while aircraft drift across the sky.
- **Replay how your project grew**: Scrub or play the Git timeline to watch the city grow building by building from its earliest commits.
- **Zero setup, multi-project, poster-ready**: Launch with a single `npx` command, run multiple repositories side by side, and export crisp landscape A1 architectural posters anytime.

## One-Sentence Launch (Agent Skill / `npx`)

### Option A: Launch via Any AI Agent (Zero Pre-Install)

Send either prompt below to any web-enabled coding agent (Claude Code, Codex, Antigravity, Cursor, etc.) and it will automatically start VibeMap via `npx -y @7sx/vibe-map`:

```text
# Current project
Start a VibeMap for this project using https://unpkg.com/@7sx/vibe-map/SKILL.md

# Custom folder
Start a VibeMap for <folder-path> using https://unpkg.com/@7sx/vibe-map/SKILL.md
```

### Option B: Run Directly via `npx` (No Clone / No `npm install`)

```bash
# Start for the current directory (auto-picks a free port from 4174+, reuses existing instance)
npx -y @7sx/vibe-map

# Start for specific folders (supports running multiple repositories simultaneously)
npx -y @7sx/vibe-map /path/to/repo-a
npx -y @7sx/vibe-map /path/to/repo-b --port 4175

# List all running VibeMap instances
npx -y @7sx/vibe-map list

# Stop by repository path, port, or stop all instances
npx -y @7sx/vibe-map stop /path/to/repo-a
npx -y @7sx/vibe-map stop --all

# Headless CLI inspection for repository & module AAI metrics
npx -y @7sx/vibe-map inspect /path/to/repo src/lib
```

### Option C: Install as a Global Agent Skill

```bash
npx skills add QiShaoXuan/vibe-map
# Or simply place SKILL.md into your agent's global skills directory (powered by npx under the hood)
```

Once installed, just tell your agent in any repository: *"Start a VibeMap for this project."*

## Local Development & Release

```bash
# 1. Typecheck + compile browser and server artifacts to dist/ (requires TypeScript 6, e.g. npm install --no-save typescript@6)
npm run typecheck
npm run build

# 2. Start the local server (listens on 127.0.0.1:4174 by default)
PORT=4174 npm start -- /path/to/your/repo

# 3. Run the full test suite (requires Node >= 22)
npm test
```

Releases are published automatically via GitHub Actions OIDC Trusted Publishing ([.github/workflows/publish.yml](./.github/workflows/publish.yml)): bump `version` in `package.json`, commit, and push the matching `v*` tag.

## Module Overview

Each core module includes its own `README.md` detailing responsibilities, data flow, and extension points:

| Directory | Responsibility | Docs |
| --- | --- | --- |
| `SKILL.md` | Agent skill for one-sentence launch and multi-project control | [SKILL.md](./SKILL.md) |
| `src/shared/` | Shared TypeScript contracts and pure cross-module helpers (`path`, `target`) | [shared/README.md](./src/shared/README.md) |
| `src/analysis/` | Multi-language static analysis, AST budget gating, Tree-sitter adapter, Git snapshots, and persistent disk cache | [analysis/README.md](./src/analysis/README.md) |
| `src/scoring/` | Directory/language building partitioning, SCC cycle detection, hidden temporal coupling, and IND/INF/AAI scoring | [scoring/README.md](./src/scoring/README.md) |
| `src/city/` | Light/dark architectural palettes, 12 building styles & drafting primitives, district layout, viaduct/conduit/cycle geometry | [city/README.md](./src/city/README.md) |
| `src/render/` | Camera kinematics, Painter 2D / WebGL 2 rendering, 3D live VFX, smooth Git growth transitions, and A1 plate export | [render/README.md](./src/render/README.md) |
| `src/ui/` | Shell layout, English/Chinese i18n, 270° SVG score ring, inspector card, visual guide modal, virtualized source/diff reader, timeline, and director | [ui/README.md](./src/ui/README.md) |
| `src/server/` | Local loopback HTTP/SSE server, read-only AI session tail watcher, dual-file A1 export endpoint, activity forwarder, and CLI inspector | [server/README.md](./src/server/README.md) |
| `scripts/` | TypeScript typecheck/build script and `npx` instance manager CLI | [build.ts](./scripts/build.ts) · [vibemap-ctl.mjs](./scripts/vibemap-ctl.mjs) |
| `tests/` | Modular TypeScript test suite | `npm test` |
| `docs/` | AAI scoring specification, tool activity forwarding, and Git timeline notes | [SCORING.md](./docs/SCORING.md) · [ACTIVITY.md](./docs/ACTIVITY.md) |

## Environment Variables

- `PORT`: Local server port (default `4174`).
- `VIBEMAP_EXPORT_DIR`: Output directory for standalone `A1.svg` + `A1.pdf` plate exports triggered via Export / `E` (default `~/Downloads/vibemap-exports`).
- `VIBEMAP_CACHE_DIR`: Persistent incremental analysis cache directory (default `os.tmpdir()/vibemap-cache`; set to `off` to disable).
- `VIBEMAP_TREE_SITTER_DIR`: Optional directory containing `web-tree-sitter` `.wasm` language grammars to enable real Tree-sitter AST parsing.
- `VIBEMAP_NO_SESSION_WATCH`: Set to `1` to disable automatic read-only tailing of local AI session logs (`fs.watch` file-change syncing remains enabled).
- `TS_LIB`: Optional explicit path to `typescript.js` for local development builds (auto-detects local `typescript` or VS Code's bundled compiler when unset).
