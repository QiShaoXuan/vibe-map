# ui · 前端交互壳与面板模块

负责浏览器界面的 DOM 编排、快捷键绑定、本地状态持久化、评分与模块详情卡片、源码/Diff 弹窗以及时间轴和自动镜头调度。

## 文件说明

- [index.html](./index.html) / [style.css](./style.css) / [inspector.css](./inspector.css) / [reader.css](./reader.css)：页面结构与浅/深双主题样式。
- [i18n.ts](./i18n.ts)：中英双语国际化模块，默认根据系统/浏览器语言自动匹配（中文环境默认中文，其余默认英文），支持右上角 `中 / EN` 快捷切换与图层菜单设置持久化。
- [main.ts](./main.ts)：前端入口，串联画布、搜索（`⌘K`）、图层开关、中英双语切换、演示实时动效、`localStorage` 偏好与书签持久化、以及 `POST /api/export-plates` 独立双文件 A1 导出。
- [inspector.ts](./inspector.ts)：左下角仓库评分卡（平滑 270° 圆头 SVG 弧环）与右下角模块详情卡（按权重排序的文件列表、单行省略路径、依赖/被依赖/共变标签页，支持双语诊断翻译）。
- [reader.ts](./reader.ts)：虚拟滚动只读源码与统一 Diff 查看器，支持文件内搜索（`⌘F`）与跳行（`⌘G`）。
- [guide.ts](./guide.ts) / [guide-content.ts](./guide-content.ts) / [guide.css](./guide.css)：右上角说明图标按钮（`i`，快捷键 `?`）打开的双语架构图鉴与评分说明弹窗（无黑底、保留背景模糊），完整展示 AAI / IND / INF 评分体系、基于真实 3D 建筑引擎渲染的 12 种建筑等轴测 SVG 图鉴（含当前仓库动态栋数统计）、11 项建筑诊断提示、9 类连线与 3D 实时动效矢量图示及快捷键。
- [timeline.ts](./timeline.ts)：Git 历史时间轴控制器，无 Git 历史时自动隐藏底栏，隔离历史回放与工作区实时活动。
- [director.ts](./director.ts)：跟随 AI（`F`）、架构巡航（`T`）与用户手动操作的互斥状态机。
