// VibeMap 架构图鉴与评分体系说明弹窗。
// 与源码阅读弹窗（reader.ts）共用一致的建筑图纸视觉语言，支持浅色 ARCHIVAL RAG 与深色 DEEP CYANOTYPE。
import { building, family, styleColor } from "../city/architecture.js";
import { aircraftGeometry, vehicleGeometry } from "../city/ambient.js";
import { resolvePalette } from "../city/palette.js";
import { getLocale } from "./i18n.js";
import { ARCH_CATALOG_BY_LOCALE, DIAGNOSTIC_CATALOG_BY_LOCALE, GUIDE_TEXT } from "./guide-content.js";
export const ARCH_CATALOG = ARCH_CATALOG_BY_LOCALE.zh;
export const DIAGNOSTIC_CATALOG = DIAGNOSTIC_CATALOG_BY_LOCALE.zh;
let currentDialog = null;
function el(tag, cls = '', text) {
    const node = document.createElement(tag);
    if (cls)
        node.className = cls;
    if (text != null)
        node.textContent = text;
    return node;
}
function renderWeightCard(title, items) {
    const card = el('div', 'vg-card');
    card.append(el('h4', '', title));
    const list = el('div', 'vg-weights');
    for (const [name, pct, detail] of items) {
        const row = el('div', 'vg-wrow'), top = el('div', 'vg-wrow-top');
        top.append(el('span', '', name), el('em', '', '−' + pct));
        row.append(top, el('small', '', detail));
        list.append(row);
    }
    card.append(list);
    return card;
}
function renderScoringTab() {
    const g = GUIDE_TEXT[getLocale()], wrap = el('div', 'vg-section');
    wrap.append(el('p', 'vg-lead', g.scoringLead), el('div', 'vg-formula', g.formula));
    const grades = el('div', 'vg-grades');
    for (const [grade, range, desc, color] of g.grades) {
        const card = el('div', 'vg-grade-card');
        card.style.setProperty('--g', color);
        card.append(el('b', '', grade), el('span', '', range), el('small', '', desc));
        grades.append(card);
    }
    wrap.append(grades);
    const grid = el('div', 'vg-grid-2');
    grid.append(renderWeightCard(g.indTitle, g.indItems), renderWeightCard(g.infTitle, g.infItems));
    wrap.append(grid);
    const repoCard = el('div', 'vg-card');
    repoCard.append(el('h4', '', g.repoCardTitle), el('p', '', g.repoCardBody));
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
    const locale = getLocale(), g = GUIDE_TEXT[locale], wrap = el('div', 'vg-section');
    const counts = new Map();
    for (const b of data?.buildings || []) {
        const k = family(b.language);
        counts.set(k, (counts.get(k) || 0) + 1);
    }
    wrap.append(el('p', 'vg-lead', g.archLead(counts.size, data?.buildings?.length || 0)));
    const grid = el('div', 'vg-arch-grid');
    for (const item of ARCH_CATALOG_BY_LOCALE[locale]) {
        const card = el('div', 'vg-arch');
        card.style.setProperty('--swatch', styleColor(item.sampleLang, theme));
        const preview = el('div', 'vg-preview');
        preview.innerHTML = renderArchSvg(item, theme);
        const info = el('div', 'vg-arch-info'), head = el('div', 'vg-arch-head'), left = el('span', '');
        left.append(el('strong', '', item.name + ' '), el('span', 'vg-arch-code', item.code));
        head.append(left);
        const n = counts.get(item.key) || 0;
        if (n > 0)
            head.append(el('span', 'vg-arch-count', g.archCount(n)));
        info.append(head, el('div', 'vg-arch-langs', item.languages), el('div', 'vg-arch-desc', item.desc));
        card.append(preview, info);
        grid.append(card);
    }
    wrap.append(grid);
    const morph = el('div', 'vg-card');
    morph.append(el('h4', '', g.morphTitle), el('p', '', g.morphBody));
    morph.querySelector('p').style.whiteSpace = 'pre-line';
    wrap.append(morph);
    return wrap;
}
function renderDiagnosticsTab() {
    const locale = getLocale(), g = GUIDE_TEXT[locale], wrap = el('div', 'vg-section');
    wrap.append(el('p', 'vg-lead', g.diagLead));
    const list = el('div', 'vg-list');
    for (const item of DIAGNOSTIC_CATALOG_BY_LOCALE[locale]) {
        const row = el('div', 'vg-item'), tag = el('span', 'vg-tag');
        tag.style.setProperty('--tag', item.color);
        tag.append(el('i', 'vg-dot'), document.createTextNode(item.tag));
        const text = el('div');
        text.append(el('strong', '', item.title), el('small', '', item.desc));
        row.append(tag, text);
        list.append(row);
    }
    wrap.append(list);
    const badges = el('div', 'vg-card');
    badges.append(el('h4', '', g.badgesTitle), el('p', '', g.badgesBody));
    badges.querySelector('p').style.whiteSpace = 'pre-line';
    wrap.append(badges);
    return wrap;
}
function resolveGuideColor(pal, key) {
    return key.startsWith('vfx.') ? pal.vfx[key.slice(4)] : pal[key];
}
function buildCraftPreviewCard(svg, name, code, desc) {
    const card = el('div', 'vg-arch'), preview = el('div', 'vg-preview vg-preview-craft');
    preview.innerHTML = svg;
    const info = el('div', 'vg-arch-info'), head = el('div', 'vg-arch-head'), left = el('span', '');
    left.append(el('strong', '', name + ' '), el('span', 'vg-arch-code', code));
    head.append(left);
    info.append(head, el('div', 'vg-arch-desc', desc));
    card.append(preview, info);
    return card;
}
function renderLinksVfxTab(theme = 'light') {
    const pal = resolvePalette(theme), g = GUIDE_TEXT[getLocale()], wrap = el('div', 'vg-section');
    wrap.append(el('p', 'vg-lead', g.linksLead));
    const list = el('div', 'vg-list');
    for (const [kind, tag, colorKey, title, desc] of g.linkRows) {
        const color = resolveGuideColor(pal, colorKey);
        const row = el('div', 'vg-item vg-item-visual'), glyph = el('div', 'vg-glyph');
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
    for (const [kind, name, code, desc] of g.aircraft)
        craftGrid.append(buildCraftPreviewCard(renderAircraftSvg(kind, theme), name, code, desc));
    const vehGrid = el('div', 'vg-arch-grid');
    for (const [role, name, code, desc] of g.peds)
        vehGrid.append(buildCraftPreviewCard(renderPedestrianSvg(role, theme), name, code, desc));
    for (const [kind, name, code, desc] of g.vehicles)
        vehGrid.append(buildCraftPreviewCard(renderVehicleSvg(kind, theme), name, code, desc));
    wrap.append(el('p', 'vg-lead', g.ambientLead), vehGrid, craftGrid);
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
    const g = GUIDE_TEXT[getLocale()], wrap = el('div', 'vg-section');
    wrap.append(el('p', 'vg-lead', g.controlsLead));
    const keys = el('div', 'vg-keys');
    for (const [label, shortcut] of g.controls) {
        const row = el('div', 'vg-key');
        row.append(el('span', '', label), el('kbd', '', shortcut));
        keys.append(row);
    }
    wrap.append(keys);
    return wrap;
}
export function openGuide({ data, theme = 'light', repo = '', statsText = '' } = {}) {
    const g = GUIDE_TEXT[getLocale()];
    if (currentDialog?.open)
        currentDialog.close();
    if (!document.querySelector('link[data-vm-guide]')) {
        const link = el('link');
        link.rel = 'stylesheet';
        link.href = new URL('./guide.css', import.meta.url).href;
        link.dataset.vmGuide = '';
        document.head.append(link);
    }
    const dialog = currentDialog = el('dialog', 'vm-guide');
    dialog.setAttribute('aria-label', g.dialogAria);
    const head = el('div', 'vg-head'), badge = el('span', 'vg-badge');
    badge.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>';
    const title = el('div', 'vg-title');
    title.append(el('strong', '', g.title), el('small', '', repo ? g.subtitleRepo(repo) : g.subtitleDefault));
    const closeBtn = el('button', 'vg-close', '×');
    closeBtn.type = 'button';
    closeBtn.title = g.closeTitle;
    closeBtn.setAttribute('aria-label', g.closeAria);
    closeBtn.onclick = () => dialog.close();
    head.append(badge, title, closeBtn);
    const tabs = [
        [g.tabs[0], () => renderScoringTab()],
        [g.tabs[1], () => renderArchTab(data, theme)],
        [g.tabs[2], () => renderDiagnosticsTab()],
        [g.tabs[3], () => renderLinksVfxTab(theme)],
        [g.tabs[4], () => renderControlsTab()],
    ];
    const tabBar = el('div', 'vg-tabs'), body = el('div', 'vg-body'), tabButtons = [];
    tabBar.setAttribute('role', 'tablist');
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
    foot.append(el('span', '', statsText || g.footDefault), el('span', '', g.footHint));
    dialog.append(head, tabBar, body, foot);
    dialog.onclick = e => { if (e.target === dialog)
        dialog.close(); };
    dialog.onkeydown = e => { if (e.key === 'Escape') {
        e.stopPropagation();
        dialog.close();
    } };
    dialog.onclose = () => { if (currentDialog === dialog)
        currentDialog = null; dialog.remove(); };
    document.body.append(dialog);
    activate(0);
    dialog.showModal();
    return dialog;
}
