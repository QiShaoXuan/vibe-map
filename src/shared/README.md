# shared · 跨模块共享契约与纯工具

本目录承载在 `analysis`、`scoring`、`city`、`render`、`ui` 和 `server` 六大模块之间共享的 TypeScript 类型契约与零副作用公共函数，消除跨层循环依赖。

## 文件说明

- [types.ts](./types.ts)：定义仓库快照（`RepoSnapshot` / `FileFact` / `FileEdge`）、架构评分（`ScoreSummary` / `BuildingMetrics` / `Building` / `CityModel`）、城市布局（`CityPlan`）、活动事件（`ActivityEvent`）与图纸导出配置（`PlateExportOptions`）。
- [path.ts](./path.ts)：安全相对路径校验（`safePath`），供 `analysis` 与 `server` 复用。
- [target.ts](./target.ts)：活动文件路径到城市建筑地块的归属定位（`activityTarget` / `activityTargets`），供 `render` 与 `ui` 复用。
- [node-ambient.d.ts](./node-ambient.d.ts)：无 `node_modules` 时的零依赖 Node 内置模块轻量类型声明。

## 设计约定

- 类型引用优先使用 `import type`，保证浏览器产物精简。
- 严格遵循 Node 26 `erasableSyntaxOnly` 规范（不使用 `enum` / `namespace`）。
