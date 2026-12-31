// VibeMap 架构图鉴与评分体系说明弹窗。
// 与源码阅读弹窗（reader.ts）共用一致的建筑图纸视觉语言，支持浅色 ARCHIVAL RAG 与深色 DEEP CYANOTYPE。
import { building, family, styleColor } from "../city/architecture.js";
import { aircraftGeometry, vehicleGeometry } from "../city/ambient.js";
import { resolvePalette } from "../city/palette.js";
export const ARCH_CATALOG = [
    { key: 'glass', name: '玻璃幕墙', code: 'SKIN', sampleLang: 'TypeScript', languages: 'TypeScript / TSX / Vue / Svelte / CSS / HTML', desc: '通透玻璃立面与收分腰线，可透视内部核心筒与楼层彩条；高层带斜撑与塔冠。' },
    { key: 'bauhaus', name: '包豪斯悬挑', code: 'BAUHAUS', sampleLang: 'JavaScript', languages: 'JavaScript / JSX / Dart', desc: '三层错落悬挑体块、九格水平带形窗、底层四根独立柱（Pilotis）与室外台阶。' },
    { key: 'cyber', name: '赛博堆叠体', code: 'CYBERPUNK', sampleLang: 'Rust', languages: 'Rust / Zig', desc: '厚重基座搭配非对称双塔与上层悬挑舱体，配斜撑肋骨与室外折跑楼梯。' },
    { key: 'deco', name: '装饰艺术退台塔', code: 'ART DECO', sampleLang: 'Go', languages: 'Go', desc: '逐层退台金字塔轮廓、竖向双柱壁柱与受光棱台尖顶。' },
    { key: 'pagoda', name: '斗拱木塔', code: 'DOUGONG', sampleLang: 'Java', languages: 'Java / Scala / Groovy / Clojure', desc: '每三层挑出一重飞檐（2–5 檐），首层双柱承托，顶部塔刹收尖。' },
    { key: 'sukiya', name: '数寄屋', code: 'SUKIYA', sampleLang: 'C++', languages: 'C++ / HPP', desc: '深出檐歇山坡顶、缘侧廊柱、障子格栅立面与四级踏步。' },
    { key: 'helix', name: '螺旋网塔', code: 'HELIX', sampleLang: 'Swift', languages: 'Swift / Kotlin / Objective-C', desc: '祖母绿晶莹斜交网格，方形楼板绕中央服务核螺旋旋转上升。' },
    { key: 'dome', name: '测地穹顶', code: 'GEODESIC', sampleLang: 'Python', languages: 'Python / Julia / R / Shader', desc: '多面体三角晶格穹壳与顶部采光灯笼，适合数据/算法模块。' },
    { key: 'future', name: '未来主义', code: 'FUTURIST', sampleLang: 'C', languages: 'C / CUDA / Assembly', desc: '前倾流线型楔体、飞翼挑檐出头线与侧翼倾斜进气道。' },
    { key: 'gothic', name: '哥特尖塔', code: 'GOTHIC', sampleLang: 'Ruby', languages: 'Ruby / PHP / C# / Elixir / Lua', desc: '四角双层飞扶壁、双柱壁柱、尖拱花窗中棂与高耸尖塔顶。' },
    { key: 'rotunda', name: '柱廊圆顶', code: 'ROTUNDA', sampleLang: 'JSON', languages: 'JSON / YAML / TOML / SQL / Markdown / 其他', desc: '十六根环廊竖柱、经线肋条穹顶与顶部采光眼（Oculus），用于配置与文档模块。' },
    { key: 'meru', name: '须弥层塔', code: 'MERU', sampleLang: 'Shell', languages: 'Shell / Dockerfile / Makefile / HCL / Nix', desc: '多层须弥坛座、中轴仪礼阶梯、八角受光莲冠与顶刹，用于脚本与基础设施。' },
];
export const DIAGNOSTIC_CATALOG = [
    { tag: 'Cross-district SCC (N)', title: '跨区循环依赖（最高优先级）', color: '#c84336', desc: 'N 个跨越不同街区/包的模块形成强连通闭环。单模块 AAI 封顶 61 分；当跨区循环权重占比 ≥ 35% 时，全仓封顶 61 分。' },
    { tag: 'Intra-district SCC (N)', title: '区内循环依赖', color: '#d46b2c', desc: 'N 个同一街区内的模块互相可达形成闭环。单模块 AAI 封顶 77 分；若仅为 ≥9 节点的弱单向连入且无直接双向边则豁免封顶。' },
    { tag: 'God-file x.xK SLOC', title: '超大复杂文件（上帝文件）', color: '#c84336', desc: '模块内最大单文件 ≥ 2000 有效行且复杂度 P95 > 40。单模块 AAI 封顶 68 分；与跨区循环同时超 50% 权重时全仓封顶 39 分。' },
    { tag: 'Cognitive tail P95=N', title: '认知复杂度长尾', color: '#b85f36', desc: '文件函数认知复杂度第 95 百分位偏高（20 起扣、75 满扣），表示存在难以理解和维护的深层嵌套逻辑。' },
    { tag: 'Hidden temporal coupling', title: '隐性时间耦合', color: '#9462a2', desc: '与无直接静态引用的其他模块频繁在同一次 Git 提交中共改（同改 ≥ 5 次且 Jaccard ≥ 0.35），暗示隐藏约定或重复逻辑。' },
    { tag: 'Mutable state leak', title: '可变状态泄漏', color: '#c44d3e', desc: '对外依赖中状态写入/内部穿透占比高，或模块内全局/静态可变声明密集，容易引发跨模块副作用。' },
    { tag: 'High propagation fan-out', title: '高传播影响面', color: '#cfa354', desc: '沿依赖方向可达比例过高，或入度 × 出度乘积过大，一处改动容易波及大量下游模块。' },
    { tag: 'Cohesion fracture', title: '内聚性断裂', color: '#5b7ea6', desc: '目录内部文件彼此孤立（连通分组过多），或对外依赖过于分散（高信息熵），建议按职责拆分目录。' },
    { tag: 'Churn complexity hotspot', title: '高频修改复杂热点', color: '#bf7248', desc: '高复杂度长尾与近期高频 Git 改动叠加，属于最容易引入回归缺陷的热点区域。' },
    { tag: 'Main-sequence drift', title: '主序列偏离', color: '#416b94', desc: '抽象度（接口/协议/抽象类占比）与不稳定度（出度 / 总度数）失衡，偏离“稳定且抽象、易变且具体”的理想主序列。' },
    { tag: 'Balanced axiomatic module', title: '结构均衡健康', color: '#1e8154', desc: '未命中封顶红线且各项惩罚均低于 0.25，模块边界清晰、复杂度与耦合度健康。' },
];
let currentDialog = null;
function el(tag, cls = '', text) {
    const node = document.createElement(tag);
    if (cls)
        node.className = cls;
    if (text != null)
        node.textContent = text;
    return node;
}
function renderScoringTab() {
    const wrap = el('div', 'vg-section');
    wrap.append(el('p', 'vg-lead', 'VibeMap 使用公理化架构指数（AAI）评估每个模块与整个仓库的健康度，由「独立性 IND」与「信息质量 INF」按几何加权合成，并对严重结构风险施加封顶。'));
    const formula = el('div', 'vg-formula');
    formula.textContent = 'AAI = min( 封顶上限 ,  IND ^ 0.58  ×  INF ^ 0.42 )';
    wrap.append(formula);
    const grades = el('div', 'vg-grades');
    for (const [g, range, desc, color] of [
        ['S', '≥ 88', '典范架构', '#2f7865'],
        ['A', '78–87', '结构优良', '#1e8154'],
        ['B', '62–77', '基本健康', '#416b94'],
        ['C', '42–61', '存在风险', '#b85f36'],
        ['D', '< 42', '严重腐化', '#a63a2b'],
    ]) {
        const card = el('div', 'vg-grade-card');
        card.style.setProperty('--g', color);
        card.append(el('b', '', g), el('span', '', range), el('small', '', desc));
        grades.append(card);
    }
    wrap.append(grades);
    const grid = el('div', 'vg-grid-2');
    const indCard = el('div', 'vg-card');
    indCard.append(el('h4', '', '独立性 · IND（占 58% 指数权重）'));
    const indList = el('div', 'vg-weights');
    for (const [name, pct, detail] of [
        ['循环依赖（SCC）', '46%', '检测模块级强连通分量与双向死锁；跨区环路额外加重惩罚。'],
        ['变更传播（Propagation）', '28%', '综合下游可达比例（40%）、入出度乘积（30%）与可变状态因子（30%）。'],
        ['隐性耦合（Temporal）', '15%', '从 Git 历史提取无直接引用却高频同改的文件对（≥5 次，Jaccard ≥ 0.35）。'],
        ['主序列偏离（Drift）', '11%', '衡量 |不稳定度 + 抽象度 − 1|，避免稳定模块缺乏抽象或死板僵化。'],
    ]) {
        const row = el('div', 'vg-wrow');
        const top = el('div', 'vg-wrow-top');
        top.append(el('span', '', name), el('em', '', '−' + pct));
        row.append(top, el('small', '', detail));
        indList.append(row);
    }
    indCard.append(indList);
    const infCard = el('div', 'vg-card');
    infCard.append(el('h4', '', '信息质量 · INF（占 42% 指数权重）'));
    const infList = el('div', 'vg-weights');
    for (const [name, pct, detail] of [
        ['复杂度长尾（Tail）', '38%', '按函数累计认知复杂度计算 P95（55%）与均值（45%），20 起扣、75 满扣。'],
        ['文件规模（Size）', '26%', '最大单文件行数（76%，800–2500 行）与文件行数基尼系数（24%）。'],
        ['内聚性（Cohesion）', '20%', '目录内文件连通断裂度（50%）与对外依赖信息熵分散度（50%）。'],
        ['修改热点（Hotspot）', '16%', '复杂度/规模 × 文件近期修改热度（频率对数 62% + 最近度平方 38%）。'],
    ]) {
        const row = el('div', 'vg-wrow');
        const top = el('div', 'vg-wrow-top');
        top.append(el('span', '', name), el('em', '', '−' + pct));
        row.append(top, el('small', '', detail));
        infList.append(row);
    }
    infCard.append(infList);
    grid.append(indCard, infCard);
    wrap.append(grid);
    const repoCard = el('div', 'vg-card');
    repoCard.append(el('h4', '', '仓库综合汇总与红线封顶'), el('p', '', '全仓 IND 与 INF 按 √max(10, 模块行数) 加权，各取 60% 加权算术均值 + 40% 加权调和均值（放大木桶短板），全仓 IND 另扣平均可达比例超出 42% 的部分（最多 20 分）。跨区循环（61）、区内循环（77）与超大复杂文件（68）会触发模块与全仓封顶。'));
    wrap.append(repoCard);
    return wrap;
}
const PREVIEW_PROFILES = {
    glass: { w: 9, d: 9, h: 24, tiers: 12 },
    bauhaus: { w: 10, d: 9.5, h: 17, tiers: 8 },
    cyber: { w: 9.5, d: 9.5, h: 21, tiers: 10 },
    deco: { w: 9, d: 9, h: 23, tiers: 11 },
    pagoda: { w: 10, d: 10, h: 21, tiers: 10 },
    sukiya: { w: 11, d: 9.5, h: 13.5, tiers: 6 },
    helix: { w: 9, d: 9, h: 24, tiers: 11 },
    dome: { w: 10.5, d: 10.5, h: 15, tiers: 7 },
    future: { w: 9.5, d: 9.5, h: 21, tiers: 9 },
    gothic: { w: 9.5, d: 9.5, h: 23, tiers: 10 },
    rotunda: { w: 11, d: 11, h: 13, tiers: 5 },
    meru: { w: 10, d: 10, h: 19, tiers: 8 },
};
/**
 * 调用真实 3D 建筑生成器（architecture.ts）为图鉴卡片实时渲染等轴测矢量建筑缩略图。
 * 自动适配浅色 ARCHIVAL RAG 与深色 DEEP CYANOTYPE 主题。
 */
export function renderArchSvg(item, theme = 'light') {
    const pal = resolvePalette(theme);
    const spec = PREVIEW_PROFILES[item.key];
    const mesh = building({
        id: 'preview/' + item.key,
        path: 'preview/' + item.key,
        name: item.key,
        language: item.sampleLang,
        detail: 2,
        cut: 1,
        selected: false,
        tiers: spec.tiers,
        files: Array.from({ length: 8 }, (_, i) => ({ path: `f${i}.src`, loc: 120 })),
        w: spec.w,
        d: spec.d,
        h: spec.h,
        theme,
    });
    const yaw = Math.PI / 4, pitch = Math.atan(Math.SQRT1_2);
    const co = Math.cos(yaw), si = Math.sin(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const proj = ([x, y, z]) => [
        x * co - y * si,
        (x * si + y * co) * sp - z * cp,
        (x * si + y * co) * cp + z * sp,
    ];
    const lotPts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([ix, iy]) => proj([ix * spec.w * .56, iy * spec.d * .56, 0]));
    const allPts = [...lotPts];
    const back = [];
    const front = [];
    for (const f of mesh.faces) {
        const ps = f.p.map(proj);
        allPts.push(...ps);
        const [[x, y], [u, v], [m, n]] = ps;
        const cross = (u - x) * (n - y) - (v - y) * (m - x);
        const avg = ps.reduce((a, p) => a + p[2], 0) / ps.length;
        const d = 'M' + ps.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(' L') + 'Z';
        if (cross < -.0001) {
            if (f.fill)
                back.push({ d, fill: f.fill, z: avg });
        }
        else {
            front.push({ d, fill: f.fill || 'none', stroke: f.stroke || 'none', width: f.width || 0, z: avg });
        }
    }
    const segs = mesh.lines.map(l => {
        const ps = l.p.map(proj);
        allPts.push(...ps);
        const avg = ps.reduce((a, p) => a + p[2], 0) / ps.length;
        const d = 'M' + ps.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(' L');
        return { d, stroke: l.stroke, width: l.width || .6, z: avg };
    });
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of allPts) {
        if (x < minX)
            minX = x;
        if (x > maxX)
            maxX = x;
        if (y < minY)
            minY = y;
        if (y > maxY)
            maxY = y;
    }
    const padX = Math.max(1.4, (maxX - minX) * .12);
    const padY = Math.max(1.6, (maxY - minY) * .12);
    const vbW = Math.max(1, maxX - minX + padX * 2);
    const vbH = Math.max(1, maxY - minY + padY * 2);
    const sw = vbW / 82; // 1px screen-normalized stroke width
    back.sort((a, b) => a.z - b.z);
    front.sort((a, b) => a.z - b.z);
    segs.sort((a, b) => a.z - b.z);
    const lotD = 'M' + lotPts.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(' L') + 'Z';
    const out = [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(minX - padX).toFixed(2)} ${(minY - padY).toFixed(2)} ${vbW.toFixed(2)} ${vbH.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round">`,
        `<path d="${lotD}" fill="${pal.slabFill}" stroke="${pal.slabStroke}" stroke-width="${(sw * .65).toFixed(3)}"/>`,
    ];
    if (back.length) {
        out.push('<g opacity=".22">');
        for (const f of back)
            out.push(`<path d="${f.d}" fill="${f.fill}"/>`);
        out.push('</g>');
    }
    for (const f of front) {
        out.push(`<path d="${f.d}" fill="${f.fill}" stroke="${f.stroke}" stroke-width="${(f.width * sw * .72).toFixed(3)}"/>`);
    }
    for (const l of segs) {
        out.push(`<path d="${l.d}" fill="none" stroke="${l.stroke}" stroke-width="${(l.width * sw * .85).toFixed(3)}"/>`);
    }
    out.push('</svg>');
    return out.join('');
}
function visualGlyphSvg(kind, color) {
    switch (kind) {
        case 'viaduct':
            return `<svg viewBox="0 0 58 36" fill="none"><path d="M5 26 Q29 4 53 26" stroke="${color}" stroke-width="2"/><path d="M5 29 Q29 8 53 29" stroke="${color}" stroke-opacity=".45" stroke-width="1"/><path d="M27 12 L33 15.5 L27 19Z" fill="${color}"/></svg>`;
        case 'conduit':
            return `<svg viewBox="0 0 58 36" fill="none"><path d="M6 12 V24 H52 V12" stroke="${color}" stroke-width="1.6" stroke-dasharray="4 3"/><text x="29" y="19" fill="${color}" font-size="8.5" font-weight="600" text-anchor="middle" font-family="ui-monospace,monospace">-3.8m</text></svg>`;
        case 'cycle':
            return `<svg viewBox="0 0 58 36" fill="none"><path d="M7 27 Q29 2 51 27" stroke="${color}" stroke-width="1.6"/><path d="M7 27 Q29 9 51 27" stroke="${color}" stroke-width="1.4" stroke-opacity=".75"/><circle cx="29" cy="11" r="6.5" stroke="${color}" stroke-width="1.2"/><circle cx="29" cy="11" r="3.6" stroke="${color}" stroke-width="1"/></svg>`;
        case 'temporal':
            return `<svg viewBox="0 0 58 36" fill="none"><path d="M6 25 Q29 5 52 25" stroke="${color}" stroke-width="1.8" stroke-dasharray="4 3"/><circle cx="6" cy="25" r="2.5" fill="${color}"/><circle cx="52" cy="25" r="2.5" fill="${color}"/></svg>`;
        case 'read':
            return `<svg viewBox="0 0 58 36" fill="none"><line x1="29" y1="4" x2="29" y2="28" stroke="${color}" stroke-width="1.8" stroke-dasharray="2.5 2"/><polygon points="29,11 45,18 29,25 13,18" fill="${color}" fill-opacity=".22" stroke="${color}" stroke-width="1.3"/><ellipse cx="29" cy="28" rx="16" ry="5" stroke="${color}" stroke-opacity=".65" stroke-width="1"/></svg>`;
        case 'write':
            return `<svg viewBox="0 0 58 36" fill="none"><polygon points="29,9 43,16 29,23 15,16" fill="${color}" fill-opacity=".2" stroke="${color}" stroke-width="1.3"/><circle cx="22" cy="7" r="1.6" fill="${color}"/><circle cx="29" cy="4" r="1.8" fill="${color}"/><circle cx="36" cy="8" r="1.4" fill="${color}"/><ellipse cx="29" cy="27" rx="17" ry="5.5" stroke="${color}" stroke-width="1.2"/></svg>`;
        case 'search':
            return `<svg viewBox="0 0 58 36" fill="none"><ellipse cx="29" cy="19" rx="18" ry="10" stroke="${color}" stroke-opacity=".45" stroke-width="1" stroke-dasharray="3 2.5"/><path d="M29 19 L45 14 A18 10 0 0 1 39 27 Z" fill="${color}" fill-opacity=".3" stroke="${color}" stroke-width="1.2"/></svg>`;
        case 'command':
            return `<svg viewBox="0 0 58 36" fill="none"><line x1="29" y1="4" x2="29" y2="24" stroke="${color}" stroke-width="2" stroke-dasharray="3 2"/><polygon points="29,14 48,23 29,32 10,23" fill="${color}" fill-opacity=".18" stroke="${color}" stroke-width="1.4"/></svg>`;
        default:
            return `<svg viewBox="0 0 58 36" fill="none"><ellipse cx="29" cy="18" rx="17" ry="8" stroke="${color}" stroke-width="1.4"/><line x1="23" y1="18" x2="35" y2="18" stroke="${color}" stroke-width="1.2"/><line x1="29" y1="12" x2="29" y2="24" stroke="${color}" stroke-width="1.2"/><circle cx="43" cy="14" r="2.4" fill="${color}"/></svg>`;
    }
}
function renderArchTab(data, theme = 'light') {
    const wrap = el('div', 'vg-section');
    const counts = new Map();
    for (const b of data?.buildings || []) {
        const k = family(b.language);
        counts.set(k, (counts.get(k) || 0) + 1);
    }
    const activeKinds = counts.size;
    wrap.append(el('p', 'vg-lead', `系统内置全部 12 种建筑造型（由真实 3D 建筑引擎实时绘制缩略图）${data?.buildings?.length ? `，当前仓库共出现 ${activeKinds} 种、合计 ${data.buildings.length} 栋建筑` : ''}。同目录含多种源码语言时自动拆楼，配置与文档随主语言归组。`));
    const grid = el('div', 'vg-arch-grid');
    for (const item of ARCH_CATALOG) {
        const card = el('div', 'vg-arch');
        const color = styleColor(item.sampleLang, theme);
        card.style.setProperty('--swatch', color);
        const preview = el('div', 'vg-preview');
        preview.innerHTML = renderArchSvg(item, theme);
        const info = el('div', 'vg-arch-info');
        const head = el('div', 'vg-arch-head');
        const left = el('span', '');
        left.append(el('strong', '', item.name + ' '), el('span', 'vg-arch-code', item.code));
        head.append(left);
        const n = counts.get(item.key) || 0;
        if (n > 0)
            head.append(el('span', 'vg-arch-count', n + ' 栋'));
        info.append(head, el('div', 'vg-arch-langs', item.languages), el('div', 'vg-arch-desc', item.desc));
        card.append(preview, info);
        grid.append(card);
    }
    wrap.append(grid);
    const morph = el('div', 'vg-card');
    morph.append(el('h4', '', '建筑高度、楼层与立面风险变形'), el('p', '', '• 占地面积由文件数与字节数决定；楼高由模块权重（行数、被引用度、热度）与风格高度曲线共同决定。\n• 每栋楼的每一层对应一个源码文件，选中后可拖动「剖切」滑块逐层查看内部截面与标高（SEC FL.x/N）。\n• 当模块 AAI < 62 或处于跨区循环中时，建筑立面会叠加红色构造应力斜拉网并产生轻微倾斜，直观暴露风险塔楼。'));
    morph.querySelector('p').style.whiteSpace = 'pre-line';
    wrap.append(morph);
    return wrap;
}
function renderDiagnosticsTab() {
    const wrap = el('div', 'vg-section');
    wrap.append(el('p', 'vg-lead', '点击任意建筑后，右下详情卡会展示该模块最首要的结构诊断（Primary Issue）及详细原因；卡片底部点击 ⋯ 可展开依赖、被依赖与历史共变列表。'));
    const list = el('div', 'vg-list');
    for (const item of DIAGNOSTIC_CATALOG) {
        const row = el('div', 'vg-item');
        const tag = el('span', 'vg-tag');
        tag.style.setProperty('--tag', item.color);
        tag.append(el('i', 'vg-dot'), document.createTextNode(item.tag));
        const text = el('div');
        text.append(el('strong', '', item.title), el('small', '', item.desc));
        row.append(tag, text);
        list.append(row);
    }
    wrap.append(list);
    const badges = el('div', 'vg-card');
    badges.append(el('h4', '', '地图上的其他文字标注含义'), el('p', '', '• CYC ×N（楼顶双环红圈）：该建筑位于含 N 个模块的强连通循环依赖组内。\n• SEC.01 · 街区名：紧凑仓库（≤ 6 个街区）下的建筑分区编号前缀。\n• -1.8m ~ -3.8m：地下四层隐性/次级管道的埋深标高标注。\n• 文件前的 A / M 徽标：在工作区或 Git 历史帧中，A（绿色）代表新增文件，M（琥珀色）代表修改文件。'));
    badges.querySelector('p').style.whiteSpace = 'pre-line';
    wrap.append(badges);
    return wrap;
}
function renderLinksVfxTab(theme = 'light') {
    const pal = resolvePalette(theme);
    const wrap = el('div', 'vg-section');
    wrap.append(el('p', 'vg-lead', '地图通过不同高度与颜色的连线区分依赖类型，在实时工作区通过三维轴测动效呈现 AI 正在执行的操作，并配有适配浅/深双主题的城市动态行人及高空飞行器。'));
    const list = el('div', 'vg-list');
    for (const [kind, tag, color, title, desc] of [
        ['viaduct', '铜橙高架桥', pal.copper, '核心静态依赖（Viaduct）', '跨街区或主方向强依赖，带方向箭头与流动脉冲；单栋楼默认最多展示 4 条主高架。'],
        ['conduit', '青色地下管道', pal.conduit, '次级/同区依赖（Conduit）', '沿街道折角布设于地下四层（-1.8m 至 -3.8m），选中楼栋时高亮清晰显示。'],
        ['cycle', '双股循环红线', pal.cycle, '循环依赖弧线（Cycle Knot）', '选中循环模块时以 36 段双股红线与箭头标示同环路模块，独立于高架数量上限。'],
        ['temporal', '紫色虚线弧', pal.temporal, 'Git 共同修改（Temporal）', '在图层中切换「Git 共同修改」后可见，连接历史上频繁同改的模块。'],
        ['read', '[READ] 扫描片', pal.vfx.read, 'AI 读取文件', '青色 3D 水平扫描片沿楼体上下扫掠，配垂直光束与地基轴测波纹。'],
        ['write', '[WRITE ^] 脚手架', pal.vfx.edit, 'AI 编辑 / 写入文件', '屋顶高亮线框、施工脚手架、上升微粒与双层地面波纹；连续命中显示 ×N 次数。'],
        ['search', '[SEARCH] 雷达扇区', pal.vfx.search, 'AI 搜索代码', '建筑中段旋转的 3D 轴测雷达扇区与虚线扫频环。'],
        ['command', '[CMD] 菱形冲击波', pal.vfx.command, 'AI 执行命令', '地块地面扩散的 3D 菱形冲击波与竖直脉冲柱。'],
        ['agent', '[AGENT] 绯红信标', pal.vfx.agent, '子代理 / 多 Agent 协作', '楼顶轨道光环与十字信标，不同 Agent 的连续操作以带流光的轨迹弧相连。'],
    ]) {
        const row = el('div', 'vg-item vg-item-visual');
        const glyph = el('div', 'vg-glyph');
        glyph.style.setProperty('--tag', color);
        glyph.innerHTML = visualGlyphSvg(kind, color);
        const chip = el('span', 'vg-tag');
        chip.style.setProperty('--tag', color);
        chip.append(el('i', 'vg-dot'), document.createTextNode(tag));
        const text = el('div');
        text.append(el('strong', '', title), el('small', '', desc));
        row.append(glyph, chip, text);
        list.append(row);
    }
    wrap.append(list);
    const craftGrid = el('div', 'vg-arch-grid');
    for (const [kind, name, code, desc] of [
        ['glider', '折纸滑翔机', 'GLIDER', '极简三角折面双翼与中脊折痕，最轻盈的建筑草图风飞行器。'],
        ['prop', '螺旋桨测绘机', 'SURVEY PROP', '修长机身、平直主翼、旋转桨盘与淡虚线测绘尾迹。'],
        ['jet', '后掠翼喷气机', 'JETLINER', '高空高速巡航，带后掠翼、双短舱与双条渐隐凝结尾迹。'],
        ['airship', '经纬线飞艇', 'AIRSHIP', '经纬肋条气囊与下悬吊舱，悠闲掠过城市天际线。'],
    ]) {
        const card = el('div', 'vg-arch');
        const preview = el('div', 'vg-preview vg-preview-craft');
        preview.innerHTML = renderAircraftSvg(kind, theme);
        const info = el('div', 'vg-arch-info');
        const head = el('div', 'vg-arch-head');
        const left = el('span', '');
        left.append(el('strong', '', name + ' '), el('span', 'vg-arch-code', code));
        head.append(left);
        info.append(head, el('div', 'vg-arch-desc', desc));
        card.append(preview, info);
        craftGrid.append(card);
    }
    const vehGrid = el('div', 'vg-arch-grid');
    for (const [role, name, code, desc] of [
        ['porter', '送货的人', 'PORTER', '双手搬着 3D 货箱的步行配送员，从依赖起点建筑走出，沿道路送货至目标建筑内部。'],
        ['wanderer', '闲散人等', 'WANDERER', '脱离模块依赖链路的漫步市民，在全城道路、广场与街区之间自由走动、偶作停顿。'],
    ]) {
        const card = el('div', 'vg-arch');
        const preview = el('div', 'vg-preview vg-preview-craft');
        preview.innerHTML = renderPedestrianSvg(role, theme);
        const info = el('div', 'vg-arch-info');
        const head = el('div', 'vg-arch-head');
        const left = el('span', '');
        left.append(el('strong', '', name + ' '), el('span', 'vg-arch-code', code));
        head.append(left);
        info.append(head, el('div', 'vg-arch-desc', desc));
        card.append(preview, info);
        vehGrid.append(card);
    }
    for (const [kind, name, code, desc] of [
        ['sedan', '经典三厢轿车', 'SEDAN', '标准三厢轮廓，沿依赖箭头对应的真实道路靠右行驶并主动礼让行人。'],
        ['hatchback', '紧凑掀背车', 'HATCHBACK', '短轴高舱两厢造型，穿梭于模块依赖对应的城市干道与支路。'],
        ['coupe', '流线轿跑', 'COUPE', '低矮宽体溜背与中线涂装，带前后车灯细节。'],
        ['suv', '城市 SUV', 'SUV', '高底盘饱满车厢配车顶双行李架纵梁，稳重易辨识。'],
        ['truck', '厢式货车', 'BOX TRUCK', '独立前驾驶室与高挑货厢，清晰区分重载依赖货运流线。'],
        ['cyclist', '骑车的人', 'CYCLIST', '双轮三角车架与蹬车骑手，仅沿道路非机动车道顺向骑行。'],
        ['moto', '骑摩托的人', 'MOTO', '紧凑摩托车身、挡风罩与头盔骑手，仅在道路上灵活穿行。'],
        ['delivery', '摩托送货员', 'DELIVERY', '车尾带醒目主题色配送箱的摩托骑手，从上游模块沿路配送至下游模块。'],
    ]) {
        const card = el('div', 'vg-arch');
        const preview = el('div', 'vg-preview vg-preview-craft');
        preview.innerHTML = renderVehicleSvg(kind, theme);
        const info = el('div', 'vg-arch-info');
        const head = el('div', 'vg-arch-head');
        const left = el('span', '');
        left.append(el('strong', '', name + ' '), el('span', 'vg-arch-code', code));
        head.append(left);
        info.append(head, el('div', 'vg-arch-desc', desc));
        card.append(preview, info);
        vehGrid.append(card);
    }
    wrap.append(el('p', 'vg-lead', '城市动态配景（可在 ⌘K → 图层和剖切中开关）：「送货的人」、5 种汽车与 3 种骑行者按模块依赖箭头（from → to）从起点建筑内部出发、沿真实道路送达终点建筑内部；「闲散人等」不受依赖链路限制，在全城道路与广场自由漫步；每隔 15–33 秒有 4 种 3D 飞行器渐入掠过天空，全部自动适配浅色与深色蓝图。'), vehGrid, craftGrid);
    return wrap;
}
/** 渲染「送货的人（搬货）」与「闲散人等」的等轴测浅/深主题 SVG 图鉴缩略图。 */
export function renderPedestrianSvg(role, theme = 'light') {
    const pal = resolvePalette(theme);
    const amb = pal.ambient;
    const yaw = Math.PI / 4, pitch = Math.atan(Math.SQRT1_2);
    const co = Math.cos(yaw), si = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const hx = 0.86, hy = 0.51;
    const sx = -hy, sy = hx;
    const proj3 = (along, side, z) => {
        const x = hx * along + sx * side, y = hy * along + sy * side;
        return [x * co - y * si, (x * si + y * co) * sp - z * cp];
    };
    const depth3 = (along, side, z) => {
        const x = hx * along + sx * side, y = hy * along + sy * side;
        return (x * si + y * co) * cp + z * sp;
    };
    const pStr = (pts, close = false) => 'M' + pts.map(q => q[0].toFixed(3) + ' ' + q[1].toFixed(3)).join(' L') + (close ? 'Z' : '');
    const sh = proj3(0.05, 0.05, 0);
    const head = proj3(0, 0, 0.85);
    const legs = [proj3(-0.11, -0.04, 0), proj3(0, 0, 0.40), proj3(0.11, 0.04, 0)];
    const body = [proj3(0, 0, 0.35), proj3(0, 0, 0.72)];
    const coat = amb.pedCoats[role === 'porter' ? 2 : 1];
    const out = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.58 -0.92 1.24 1.16" stroke-linejoin="round" stroke-linecap="round">',
        `<circle cx="${sh[0].toFixed(3)}" cy="${sh[1].toFixed(3)}" r="0.16" fill="${pal.shadow}"/>`,
        `<path d="${pStr(legs)}" fill="none" stroke="${amb.pedInk}" stroke-width="0.048"/>`,
        `<path d="${pStr(body)}" fill="none" stroke="${coat}" stroke-width="0.095"/>`,
        `<circle cx="${head[0].toFixed(3)}" cy="${head[1].toFixed(3)}" r="0.068" fill="${amb.pedInk}"/>`,
    ];
    if (role === 'porter') {
        const a0 = 0.10, a1 = 0.46, s0 = -0.18, s1 = 0.18, z0 = 0.44, z1 = 0.78;
        const b00 = proj3(a0, s0, z0), b10 = proj3(a1, s0, z0), b11 = proj3(a1, s1, z0), b01 = proj3(a0, s1, z0);
        const t00 = proj3(a0, s0, z1), t10 = proj3(a1, s0, z1), t11 = proj3(a1, s1, z1), t01 = proj3(a0, s1, z1);
        const faces = [
            { pts: [b00, b10, t10, t00], d: (depth3(a0, s0, z0) + depth3(a1, s0, z1)) / 2, fill: amb.cargoSide },
            { pts: [b10, b11, t11, t10], d: (depth3(a1, s0, z0) + depth3(a1, s1, z1)) / 2, fill: amb.cargoSide },
            { pts: [b11, b01, t01, t11], d: (depth3(a1, s1, z0) + depth3(a0, s1, z1)) / 2, fill: amb.cargoSide },
            { pts: [b01, b00, t00, t01], d: (depth3(a0, s1, z0) + depth3(a0, s0, z1)) / 2, fill: amb.cargoSide },
            { pts: [t00, t10, t11, t01], d: (depth3(a0, s0, z1) + depth3(a1, s1, z1)) / 2 + 0.01, fill: amb.cargoTop },
        ].sort((u, v) => u.d - v.d);
        out.push(`<path d="${pStr([proj3(0, -0.06, 0.64), proj3(0.14, -0.16, 0.54), proj3(0.26, -0.16, 0.56)])}" fill="none" stroke="${amb.pedInk}" stroke-width="0.042"/>`);
        for (const f of faces)
            out.push(`<path d="${pStr(f.pts, true)}" fill="${f.fill}" stroke="${amb.pedInk}" stroke-width="0.028"/>`);
        out.push(`<path d="${pStr([proj3(a0, 0, z1 + 0.006), proj3(a1, 0, z1 + 0.006)])}" fill="none" stroke="${amb.cargoTape}" stroke-width="0.045"/>`);
        out.push(`<path d="${pStr([proj3(0, 0.06, 0.64), proj3(0.14, 0.16, 0.54), proj3(0.26, 0.16, 0.56)])}" fill="none" stroke="${amb.pedInk}" stroke-width="0.042"/>`);
    }
    else {
        const arms = [proj3(0.09, -0.11, 0.42), proj3(0, 0, 0.66), proj3(-0.09, 0.11, 0.44)];
        out.push(`<path d="${pStr(arms)}" fill="none" stroke="${amb.pedInk}" stroke-width="0.042"/>`);
    }
    out.push('</svg>');
    return out.join('');
}
/** 用真实 3D 车辆/骑行者几何引擎渲染浅/深主题 SVG 缩略图。 */
export function renderVehicleSvg(kind, theme = 'light') {
    const pal = resolvePalette(theme);
    const dims = {
        sedan: [2.6, 1.0],
        hatchback: [2.1, 0.98],
        coupe: [2.7, 1.06],
        suv: [2.95, 1.12],
        truck: [3.1, 1.12],
        cyclist: [2.2, 0.72],
        moto: [2.4, 0.82],
        delivery: [2.6, 0.88],
    };
    const [length, width] = dims[kind];
    const sample = {
        id: 1, kind, phase: 'travel', portal: null, portalT: 0,
        edgeId: 0, dir: 1, t: 0.5, laneOffset: 0,
        route: null, routeStep: 0,
        x: 0, y: 0, dx: 0.88, dy: 0.475,
        length, width, maxSpeed: 2, speed: 2, pedalPhase: 0.6,
        age: 2, life: 20, fadeInDur: 1, fadeOutDur: 1,
        fadingOut: false, fadeOutElapsed: 0, fadeOutStartAlpha: 1,
        yieldTime: 0, alpha: 1, variant: (kind === 'coupe' || kind === 'delivery' ? 1 : kind === 'suv' ? 0 : 2),
    };
    const dl = Math.hypot(sample.dx, sample.dy);
    sample.dx /= dl;
    sample.dy /= dl;
    const geom = vehicleGeometry(sample);
    const yaw = Math.PI / 4, pitch = Math.atan(Math.SQRT1_2);
    const co = Math.cos(yaw), si = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const proj = ([x, y, z]) => [
        x * co - y * si,
        (x * si + y * co) * sp - z * cp,
    ];
    const allPts = [];
    const sh = geom.shadow.map(proj);
    allPts.push(...sh);
    const headPt = geom.riderHead ? proj(geom.riderHead) : null;
    if (headPt)
        allPts.push(headPt);
    const fills = geom.fills.map(f => {
        const ps = f.points.map(proj);
        allPts.push(...ps);
        return { d: 'M' + ps.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(' L') + 'Z', shade: f.shade };
    });
    const strokes = geom.strokes.map(st => {
        const ps = st.points.map(proj);
        allPts.push(...ps);
        return { d: 'M' + ps.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(' L') + (st.closed ? 'Z' : ''), width: st.width, accent: st.accent };
    });
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of allPts) {
        if (x < minX)
            minX = x;
        if (x > maxX)
            maxX = x;
        if (y < minY)
            minY = y;
        if (y > maxY)
            maxY = y;
    }
    const padX = Math.max(0.45, (maxX - minX) * 0.18);
    const padY = Math.max(0.45, (maxY - minY) * 0.24);
    const vbW = Math.max(1, maxX - minX + padX * 2);
    const vbH = Math.max(1, maxY - minY + padY * 2);
    const sw = vbW / 74;
    const amb = pal.ambient;
    const accent = amb.vehAccents[sample.variant];
    const fillMap = { top: amb.vehBodyTop, side: amb.vehBodySide, glass: amb.vehGlass, accent };
    const shD = 'M' + sh.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(' L') + 'Z';
    const out = [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(minX - padX).toFixed(2)} ${(minY - padY).toFixed(2)} ${vbW.toFixed(2)} ${vbH.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round">`,
        `<path d="${shD}" fill="${pal.shadow}" stroke="none"/>`,
    ];
    for (const f of fills)
        out.push(`<path d="${f.d}" fill="${fillMap[f.shade]}" stroke="none"/>`);
    for (const st of strokes) {
        out.push(`<path d="${st.d}" fill="none" stroke="${st.accent ? accent : amb.vehInk}" stroke-width="${(st.width * sw * 0.95).toFixed(3)}"/>`);
    }
    if (headPt) {
        out.push(`<circle cx="${headPt[0].toFixed(2)}" cy="${headPt[1].toFixed(2)}" r="${(sw * 2.7).toFixed(2)}" fill="${kind === 'cyclist' ? amb.pedInk : accent}" stroke="${amb.vehInk}" stroke-width="${(sw * 0.55).toFixed(3)}"/>`);
    }
    out.push('</svg>');
    return out.join('');
}
/** 用真实 3D 飞行器几何引擎为 4 种飞行器渲染浅/深主题 SVG 缩略图。 */
export function renderAircraftSvg(kind, theme = 'light') {
    const pal = resolvePalette(theme);
    const sample = {
        id: 1,
        kind,
        startX: -10, startY: -10, endX: 10, endY: 10,
        dx: Math.SQRT1_2, dy: Math.SQRT1_2 * 0.45,
        x: 0, y: 0, z: 0, targetZ: 0,
        totalDist: 20, traveled: 10, speed: 5, scale: 3.4,
        age: 1.2, alpha: 1,
        trail: kind === 'airship' ? [] : [[-4.8, -2.1, 0], [-2.8, -1.2, 0]],
        trailRight: kind === 'jet' ? [[-4.8, -0.7, 0], [-2.8, 0.2, 0]] : undefined,
    };
    const lenD = Math.hypot(sample.dx, sample.dy);
    sample.dx /= lenD;
    sample.dy /= lenD;
    const geom = aircraftGeometry(sample);
    const yaw = Math.PI / 4, pitch = Math.atan(Math.SQRT1_2);
    const co = Math.cos(yaw), si = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const proj = ([x, y, z]) => [
        x * co - y * si,
        (x * si + y * co) * sp - z * cp,
    ];
    const allPts = [];
    const fills = geom.fills.map(f => {
        const ps = f.points.map(proj);
        allPts.push(...ps);
        return { d: 'M' + ps.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(' L') + 'Z', shade: f.shade };
    });
    const strokes = geom.strokes.map(st => {
        const ps = st.points.map(proj);
        allPts.push(...ps);
        return {
            d: 'M' + ps.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(' L') + (st.closed ? 'Z' : ''),
            width: st.width,
            dashed: st.dashed,
            accent: st.accent,
        };
    });
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of allPts) {
        if (x < minX)
            minX = x;
        if (x > maxX)
            maxX = x;
        if (y < minY)
            minY = y;
        if (y > maxY)
            maxY = y;
    }
    const padX = Math.max(0.8, (maxX - minX) * 0.16);
    const padY = Math.max(0.8, (maxY - minY) * 0.22);
    const vbW = Math.max(1, maxX - minX + padX * 2);
    const vbH = Math.max(1, maxY - minY + padY * 2);
    const sw = vbW / 76;
    const fillMap = {
        top: pal.ambient.craftFillTop,
        side: pal.ambient.craftFillSide,
        accent: pal.ambient.craftFillAccent,
    };
    const out = [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(minX - padX).toFixed(2)} ${(minY - padY).toFixed(2)} ${vbW.toFixed(2)} ${vbH.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round">`,
    ];
    for (const f of fills)
        out.push(`<path d="${f.d}" fill="${fillMap[f.shade]}" stroke="none"/>`);
    for (const st of strokes) {
        const dash = st.dashed ? ` stroke-dasharray="${st.dashed.map(v => (v * sw * 0.9).toFixed(2)).join(' ')}"` : '';
        out.push(`<path d="${st.d}" fill="none" stroke="${st.accent ? pal.ambient.craftAccent : pal.ambient.craftInk}" stroke-width="${(st.width * sw * 0.95).toFixed(3)}"${dash}/>`);
    }
    out.push('</svg>');
    return out.join('');
}
function renderControlsTab() {
    const wrap = el('div', 'vg-section');
    wrap.append(el('p', 'vg-lead', '所有视角与交互均针对建筑图纸浏览设计。开启「跟随 AI」后，本机 Codex、Claude Code、Antigravity 的工具调用及工作区文件变动都会自动驱动镜头追焦。'));
    const keys = el('div', 'vg-keys');
    for (const [label, shortcut] of [
        ['360° 环绕与俯角', '左键拖动'],
        ['平移画布', '空格拖动 / WASD'],
        ['缩放与适配全城', '滚轮 / R / 0'],
        ['4 槽相机书签（持久化）', '⇧1–4 存 · 1–4 飞'],
        ['临时放大镜 / 飞向指针', '按住 Z · Enter 飞入'],
        ['常驻制图放大镜', 'L'],
        ['跟随 AI（自动停进度条回实时）', 'F'],
        ['架构巡航（自动多角度漫游）', 'T'],
        ['逐帧回放 Git 历史', '← / →'],
        ['导出独立 A1 双文件（SVG+PDF）', 'E'],
        ['切换深色 / 浅色主题', 'D'],
        ['搜索模块/文件与图层菜单', '⌘K / 右键倍率'],
        ['打开本图鉴说明', '?'],
    ]) {
        const row = el('div', 'vg-key');
        row.append(el('span', '', label), el('kbd', '', shortcut));
        keys.append(row);
    }
    wrap.append(keys);
    return wrap;
}
export function openGuide({ data, theme = 'light', repo = '', statsText = '' } = {}) {
    if (currentDialog?.open) {
        currentDialog.close();
    }
    if (!document.querySelector('link[data-vm-guide]')) {
        const link = el('link');
        link.rel = 'stylesheet';
        link.href = new URL('./guide.css', import.meta.url).href;
        link.dataset.vmGuide = '';
        document.head.append(link);
    }
    const dialog = currentDialog = el('dialog', 'vm-guide');
    dialog.setAttribute('aria-label', 'VibeMap 图鉴与评分说明');
    const head = el('div', 'vg-head');
    const badge = el('span', 'vg-badge');
    badge.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>';
    const title = el('div', 'vg-title');
    title.append(el('strong', '', 'VibeMap · 建筑图鉴与评分说明'), el('small', '', repo ? `当前仓库：${repo} · 12 种建筑造型 · AAI 公理化评分` : '12 种建筑造型 · AAI 公理化评分 · 交互说明'));
    const closeBtn = el('button', 'vg-close', '×');
    closeBtn.type = 'button';
    closeBtn.title = '关闭 (Esc)';
    closeBtn.setAttribute('aria-label', '关闭说明');
    closeBtn.onclick = () => dialog.close();
    head.append(badge, title, closeBtn);
    const tabs = [
        ['综合评分 · AAI', () => renderScoringTab()],
        ['12 种建筑图鉴', () => renderArchTab(data, theme)],
        ['建筑提示与诊断', () => renderDiagnosticsTab()],
        ['连线与实时动效', () => renderLinksVfxTab(theme)],
        ['交互与快捷键', () => renderControlsTab()],
    ];
    const tabBar = el('div', 'vg-tabs');
    tabBar.setAttribute('role', 'tablist');
    const body = el('div', 'vg-body');
    const tabButtons = [];
    function activate(idx) {
        tabButtons.forEach((btn, i) => btn.setAttribute('aria-selected', String(i === idx)));
        body.replaceChildren(tabs[idx][1]());
        body.scrollTop = 0;
    }
    tabs.forEach(([label], idx) => {
        const btn = el('button', 'vg-tab', label);
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.onclick = () => activate(idx);
        tabButtons.push(btn);
        tabBar.append(btn);
    });
    const foot = el('div', 'vg-foot');
    foot.append(el('span', '', statsText || '独立本地代码城市 · Painter 2D / WebGL 2'), el('span', '', '按 Esc 或点击空白处关闭'));
    dialog.append(head, tabBar, body, foot);
    dialog.onclick = e => { if (e.target === dialog)
        dialog.close(); };
    dialog.onkeydown = e => {
        if (e.key === 'Escape') {
            e.stopPropagation();
            dialog.close();
        }
    };
    dialog.onclose = () => {
        if (currentDialog === dialog)
            currentDialog = null;
        dialog.remove();
    };
    document.body.append(dialog);
    activate(0);
    dialog.showModal();
    return dialog;
}
