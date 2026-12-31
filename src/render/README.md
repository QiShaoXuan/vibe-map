# render · 相机、渲染引擎与 A1 图纸导出模块

负责三维投影、相机交互物理、高分屏 2D 深度排序画家渲染（及可选 WebGL 2 后端）、三维实时动效、Git 平滑生长动画以及横向 A1 图纸（SVG + PDF）生成。

## 文件说明

- [camera.ts](./camera.ts)：360° 等轴环绕与 4 方向柔和吸附、惯性滑行、远近抛物线飞行、以及兼顾右侧详情卡宽度的聚焦取景（`framing`）。
- [renderer.ts](./renderer.ts)：可选 WebGL 2 渲染管线，以及用于精准楼层拾取的三角形深度插值（`depthAt`）。
- [view.ts](./view.ts)（拆分为 `view-types.ts`、`view-building.ts`、`view-ambient.ts`、`view-vfx.ts`、`view-scene.ts`、`view-input.ts`）：主视口控制器（`city()`）：
  - 默认 `Painter 2D` 深度排序画家后端 + 静态底图/标注双离屏缓存（`groundCache` / `overlayCache`）+ 自适应帧率节流，低配机器与复杂仓库也能保持顺滑流畅。
  - `CycleHubMarker` 双环红圈（`CYC ×N`）、地下管道标高（`-3.8m`）、紧凑仓 `SEC.01` 街区前缀、庭院喷泉/配景人物与语义楼层剖切标高（`SEC FL.`）。
  - 五类 3D 轴测工具实时动效、多 Agent 轨迹流光与新建/增高/退场幽灵（Removal Ghosts）平滑 Git 生长过渡。
  - 与楼体深度穿插遮挡的送货员（搬货）、闲散人等、5 种 3D 汽车与 3 种骑行者绘制，以及天空层 4 种 3D 飞行器（含渐隐尾迹与地面投影）。
- [plate.ts](./plate.ts)：A1（`841 × 594 mm`）建筑图纸排版器，支持双主题、多级网格、风格图例、AAI 指标栏与 `<circle>` 转 PDF 曲线；提供 `buildPlateFiles()` 输出独立 SVG + PDF 供服务端双文件落盘，及 `exportPlate()` 打包 ZIP。
