# shared · 跨模块共享类型

本目录只包含纯 TypeScript 类型定义（零运行时代码），用于在 `analysis`、`scoring`、`city`、`render`、`ui` 和 `server` 六大模块之间统一数据契约。

## 文件说明

- [types.ts](./types.ts)：定义仓库快照（`RepoSnapshot` / `FileFact` / `FileEdge`）、架构评分（`ScoreSummary` / `BuildingMetrics` / `Building` / `CityModel`）、城市布局（`CityPlan`）、活动事件（`ActivityEvent`）与图纸导出配置（`PlateExportOptions`）。

## 设计约定

- 仅使用 `import type` 引用本目录，保证浏览器产物零额外体积。
- 严格遵循 Node 26 `erasableSyntaxOnly` 规范（不使用 `enum` / `namespace`）。
