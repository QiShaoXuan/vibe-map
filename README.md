# VibeMap · Local 3D Code-City Map

English | [简体中文](./README-CN.md)

> Inspired by CrommaCode's VibeMap · npm: [`@7sx/vibe-map`](https://www.npmjs.com/package/@7sx/vibe-map)

Render any local repository into an interactive 3D axonometric code city with Git history replay, **live AI read/write VFX and camera following**, AAI architectural scoring, and landscape A1 architectural plate exports (standalone SVG + PDF). Built with a TypeScript modular architecture and zero runtime dependencies (ships with prebuilt `dist/` pure JS artifacts for instant `npx` execution on Node >= 20).

## Core Features & Highlights

- **3D Architectural Code City & Dual Theme**: Maps modules to 12 drafting-style architectural archetypes by language and role, with Light (`Archival Rag`) & Dark (`Deep Cyanotype`, toggle via `D`) themes, Painter 2D / WebGL 2 dual renderers, smooth camera orbit/pan/zoom/loupe (`L` / `Z`), camera bookmarks, architecture tour (`T`), and a visual Guide modal (`i` / `?`) with live SVG illustrations.
- **AAI Architectural Scoring & Diagnostics**: Multi-language static analysis (with optional Tree-sitter `.wasm` AST support) computing **IND** (Independence), **INF** (Influence), and **AAI** scores displayed in a 270° SVG score ring, plus SCC cycle detection (`CYC`), hidden temporal coupling (Git co-change), elevated viaducts, underground conduits, and a virtualized source/Diff reader.
- **Live AI Activity VFX & Zero-Config Camera Following (`F`)**: Built-in read-only tail watcher auto-detects active **Codex**, **Claude Code**, and **Antigravity** sessions (with `fs.watch` workspace fallback and `POST /api/activity` hook), renders tool-specific building pulses/glows (`read`/`search`/`write`/`edit`/`command`), and drives a smart camera director with multi-module auto-framing, manual gesture priority, and synchronized Live indicator.
- **Living City Traffic & Sky Craft**:
  - Ground commuters — pedestrians, 5 car models (`sedan`, `hatchback`, `coupe`, `suv`, `truck`), and 3 riders (`cyclist`, `moto`, `delivery`) — emerge from inside source buildings, travel along real roads following module dependency arrows (`from -> to`), and enter inside destination buildings with 3D doorway-plane clipping.
  - Strict 3-tier physical lane separation (carriageway / bike & moto lane / outer sidewalk), smooth platoon following, anti-congestion yield recovery, and orthogonal inter-district connector streets ensuring full cross-module road connectivity.
  - 4 architectural-drafting 3D aircraft (`glider`, `prop`, `jet`, `airship`) cruising smoothly overhead with fade-in/out and ground shadows.
- **Git History Replay & Smooth Growth**: Compresses up to 4,000 commits into 240 playable timeline frames with smooth building growth and removal-ghost transitions, timeline-linked ambient motion, and persistent incremental disk caching for instant restarts.
- **Zero-Dependency Multi-Project Runtime & A1 Plate Export**: Ships with prebuilt pure JS artifacts for instant `npx` execution, auto-allocates ports for concurrent repositories, includes headless CLI AAI inspection, and exports landscape A1 architectural plates (standalone `SVG` + `PDF`, `PNG`, and `ZIP`).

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
| `src/shared/` | Shared TypeScript contracts across modules (zero runtime code) | [shared/README.md](./src/shared/README.md) |
| `src/analysis/` | Multi-language static analysis, AST budget gating, Tree-sitter adapter, Git snapshots, and persistent disk cache | [analysis/README.md](./src/analysis/README.md) |
| `src/scoring/` | Directory/language building partitioning, SCC cycle detection, hidden temporal coupling, and IND/INF/AAI scoring | [scoring/README.md](./src/scoring/README.md) |
| `src/city/` | Light/dark architectural palettes, 12 building styles & drafting primitives, district layout, viaduct/conduit/cycle geometry | [city/README.md](./src/city/README.md) |
| `src/render/` | Camera kinematics, Painter 2D / WebGL 2 rendering, 3D live VFX, smooth Git growth transitions, and A1 plate export | [render/README.md](./src/render/README.md) |
| `src/ui/` | Shell layout, 270° SVG score ring, inspector card, visual guide modal, virtualized source/diff reader, timeline, and director | [ui/README.md](./src/ui/README.md) |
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
