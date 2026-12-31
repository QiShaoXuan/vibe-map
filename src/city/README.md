# city · 城市排布、12 种建筑制图与路网几何

负责将抽象的模块依赖图转译为具有建筑图纸美学的三维城市几何：街区道路、广场、12 种编程语言对应的建筑造型、高架桥、地下四层管道与双股循环红线。

## 文件说明

- [palette.ts](./palette.ts)：`ARCHIVAL RAG`（浅色纸纹）与 `DEEP CYANOTYPE`（深色蓝图）双色板。
- [architecture.ts](./architecture.ts) / [architecture-styles.ts](./architecture-styles.ts)：12 种建筑造型生成器（玻璃幕墙、包豪斯悬挑、赛博堆叠、装饰艺术退台、斗拱木塔、数寄屋、螺旋网塔、测地穹顶、未来主义、哥特尖塔、柱廊圆顶、须弥层塔），内置草图出头线（`overshoot`）、室外楼梯（`stairFlight`）、双柱（`doubleColumn`）、受光棱台（`sunlitFrustum`）与高风险构造应力叠层。
- [layout.ts](./layout.ts)：两级街区与地块排布算法、风格化楼高曲线（`heightFor`）与跨 Git 历史帧的地块坐标锁定（删除的模块保留占位，不重排整座城市）。
- [viaduct.ts](./viaduct.ts)：按方向合并模块依赖对，自动分配高架桥（`viaduct`）、地下四层埋深管道（`conduit`）与 36 段双股循环红线（`cycleKnot`）。
- [ambient.ts](./ambient.ts)（含 `ambient-types.ts`、`ambient-spatial.ts`、`ambient-network.ts`、`ambient-state.ts`、`ambient-pedestrians.ts`、`ambient-vehicles.ts`、`ambient-geometry.ts`）：城市动态生态模拟，包含全连通正交街区联络道、三层物理分道与 1.8 秒反拥堵疏解；搬货的送货员、5 种 3D 汽车（轿车、掀背车、轿跑、SUV、厢式货车）与 3 种骑行者（骑车、骑摩托、摩托送货）沿模块依赖进出建筑物，闲散人等脱离依赖链路在全城道路与广场自由漫步；以及 4 种建筑图纸风 3D 飞行器（折纸滑翔机、螺旋桨测绘机、后掠翼喷气机、经纬线飞艇）的定时巡航与地面投影。
