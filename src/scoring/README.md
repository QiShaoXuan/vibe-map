# scoring · 架构分组与公理化评分模块

将文件级快照聚合成「街区 → 建筑模块」图结构，计算每个模块及整个仓库的独立性（IND）、信息质量（INF）、综合架构指数（AAI）和结构诊断。

## 文件说明

- [modules.ts](./modules.ts)：按目录、包清单（`package.json` / `Cargo.toml` / `go.mod` / `Package.swift` 等）与编程语言拆楼，支持大仓库超过 40 个街区或 208 栋楼时的确定性压缩合并。
- [model.ts](./model.ts)：
  - 非递归 Kosaraju 算法提取强连通分量（SCC）与跨区/区内循环依赖。
  - 位集逆拓扑遍历计算模块可达比例（reachability）。
  - 结合 Git 历史提取时间共同修改与隐性耦合（Jaccard ≥ 0.35、同改 ≥ 5 次、前 512 对）。
  - 计算 `IND`、`INF`、`AAI = min(ceiling, IND^0.58 × INF^0.42)` 与 S/A/B/C/D 判级。

## 关键入口

- `partition(files, project, limit)`：将文件列表划分为 `PartitionedModule[]`。
- `model(snapshot, history, includeTypes, options)`：生成完整的 `CityModel` 供 `city` 和 `ui` 消费。
