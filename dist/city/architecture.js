import { resolvePalette } from "./palette.js";
const styles = {
    glass: ['玻璃幕墙', [91, 126, 166], [86, 168, 150]],
    bauhaus: ['包豪斯悬挑', [196, 136, 100], [168, 113, 74]],
    cyber: ['赛博堆叠体', [66, 98, 129], [52, 169, 159]],
    deco: ['装饰艺术退台塔', [82, 136, 145], [180, 144, 78]],
    pagoda: ['斗拱木塔', [170, 116, 76], [67, 108, 113]],
    sukiya: ['数寄屋', [190, 151, 105], [92, 103, 107]],
    helix: ['螺旋网塔', [76, 158, 132], [54, 138, 116]],
    dome: ['测地穹顶', [76, 142, 163], [183, 159, 87]],
    future: ['未来主义', [96, 120, 142], [77, 159, 171]],
    gothic: ['哥特尖塔', [138, 120, 143], [81, 96, 126]],
    rotunda: ['柱廊圆顶', [194, 168, 128], [176, 142, 92]],
    meru: ['须弥层塔', [155, 133, 106], [99, 122, 114]]
};
const darkStyles = {
    glass: [[110, 151, 191], [102, 196, 192]],
    bauhaus: [[216, 158, 130], [222, 192, 116]],
    cyber: [[104, 156, 206], [74, 212, 190]],
    deco: [[118, 184, 196], [222, 192, 116]],
    pagoda: [[224, 142, 100], [102, 196, 192]],
    sukiya: [[216, 176, 132], [138, 172, 188]],
    helix: [[94, 200, 170], [74, 184, 162]],
    dome: [[102, 184, 212], [222, 192, 116]],
    future: [[128, 164, 204], [94, 200, 196]],
    gothic: [[178, 156, 206], [116, 148, 198]],
    rotunda: [[218, 192, 146], [202, 168, 112]],
    meru: [[196, 170, 134], [122, 166, 158]]
};
// Maps language names and file categories to architectural styles.
const groups = {
    glass: 'typescript ts tsx mts cts vue svelte css sass less scss html astro',
    bauhaus: 'javascript js jsx cjs mjs javascriptreact dart',
    cyber: 'rust rs zig',
    deco: 'go golang',
    pagoda: 'java scala groovy clojure',
    sukiya: 'cpp c++ cxx cc hpp hxx hh',
    helix: 'swift kotlin kt kts objc objective-c objective-c++ m mm',
    dome: 'python py pyw pyi ipynb jupyter julia jl r metal wgsl shader',
    future: 'c h cuda cu assembly asm',
    gothic: 'ruby rb php c# csharp cs perl elixir lua',
    meru: 'shell bash zsh sh powershell ps1 dockerfile docker makefile make hcl nix terraform'
};
const byLanguage = new Map(Object.entries(groups).flatMap(([name, list]) => list.split(' ').map(key => [key, name])));
export const family = (language) => (byLanguage.get(String(language).toLowerCase().replace(/[ .]/g, '')) || 'rotunda');
export const styleFor = (language) => styles[family(language)][0];
export function styleColor(language, theme = 'light') {
    const k = family(language);
    const rgb = theme === 'dark' ? darkStyles[k][0] : styles[k][1];
    return '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const rgba = (rgb, alpha) => 'rgba(' + rgb.map(Math.round).join(',') + ',' + alpha + ')';
const section = [210, 108, 48];
const unit = x => clamp(x, 0, 1);
const utf8 = new TextEncoder();
const glassSections = [
    null,
    [[.06, .30, .58], [.38, .42, .42], [.83, .30, .35], [1, .18, .28]],
    [[.04, .49, .46], [.30, .49, .46], [.78, .26, .38], [1, .26, .38]],
    [[.045, .29, .43], [.37, .29, .43], [.65, .38, .32], [.94, .37, .32]]
];
// Tier count controls architectural detail. Picking always uses actual files.
const tiersFor = b => b.tiers ?? clamp(Math.round(b.h / 1.85), 1, 255);
function glassVariant(b, tiers) {
    if (tiers < 5)
        return 0;
    const path = b.path ?? b.id ?? b.name ?? '';
    let hash = 0x811c9dc5;
    for (const byte of utf8.encode(path === '.' ? '' : path))
        hash = Math.imul(hash ^ byte, 0x01000193);
    return hash & 3;
}
// Score-driven morphological response curves from axiomatic metrics.
export function morphology({ metrics: m = {}, score = {} }) {
    const ind = m.ind ?? score.ind ?? 100;
    const quality = clamp(m.ind != null && m.inf != null
        ? Math.min(m.ceiling ?? 100, ind ** .58 * m.inf ** .42) : score.aai ?? 100, 0, 100);
    const flag = !!(m.flags & 1);
    const stress = unit(Math.max(m.knot ?? 0, .7 * (m.propagation ?? 0) + .3 * (m.size ?? 0)));
    const quiet = quality >= 62 && !flag;
    const risk = 1 - quality / 100;
    const hotspot = m.hotspot ?? 0;
    return {
        independence: unit(ind / 100), scale: .72 + .38 * quality / 100,
        severity: quiet ? 0 : quality < 42 ? unit((stress - .2) / .65) ** 1.3 : .55 * unit((stress - .26) / .66) ** 1.5,
        emphasis: quiet ? 0 : quality < 42 || (flag && quality < 48) ? 1 : .5,
        complexity: !quiet && m.tail >= .28 ? unit(m.tail) : 0,
        bands: !quiet && m.cohesion >= .35 ? 2 + Math.round(2 * unit((m.cohesion - .35) / .55)) : 0,
        level: quiet || hotspot <= .45 ? 0 : hotspot > .72 ? 2 : 1,
        lineGain: .75 + .7 * unit((risk - .22) / .68),
        highlight: .68 * unit((.6 * hotspot + .4 * risk - .28) / .67)
    };
}
// Preserve the original index for floor picking when labels are ranked.
export function fileOrder(files) {
    return files.map((file, i) => {
        const lines = Math.max(file.codeLines ?? file.loc ?? 0, Math.fround(Math.min(262144, file.bytes || 0) / 48));
        const weight = Math.fround(Math.fround(file.weight ?? 1) * Math.fround(lines + 25 * (file.edits || 0)));
        return { file, i, weight };
    })
        .sort((a, b) => b.weight - a.weight || a.i - b.i);
}
export function building(b) {
    const kind = family(b.language);
    const shape = morphology(b);
    const pal = resolvePalette(b.theme);
    const dark = pal.dark;
    const paper = pal.brightPaperRgb;
    const vellum = pal.vellumRgb;
    const ink = pal.inkRgb;
    const [style, lightPigment, lightAccent] = styles[kind];
    const [pigment, accent] = dark ? darkStyles[kind] : [lightPigment, lightAccent];
    const main = mix(pigment, ink, dark ? .08 * (1 - shape.independence) : .16 * (1 - shape.independence));
    const faces = [], lines = [];
    const result = { faces, lines, style };
    const tiers = tiersFor(b);
    const variant = kind === 'glass' ? glassVariant(b, tiers) : 0;
    const blueprint = kind === 'bauhaus' || variant !== 0;
    const footprint = blueprint ? .92 : 1;
    const W = b.w * footprint, D = b.d * footprint, H = b.h;
    if (!(W > 0 && D > 0 && H > 0))
        return result;
    const halfW = b.w * .5, halfD = b.d * .5;
    const detail = clamp(b.detail ?? 1, 0, 2);
    const n = Math.max(b.files?.length || 0, 1);
    const cut = b.selected ? clamp(b.cut ?? 1, 0, 1) : 1;
    const oblique = H / Math.min(W, D);
    const tower = oblique > 2 || n >= 9;
    const small = detail === 0 && !tower && !b.selected;
    const outline = rgba(mix(main, ink, dark ? .45 : .78), b.selected ? .84 : small ? .58 : .68);
    const hair = rgba(mix(main, ink, dark ? .32 : .64), b.selected ? .38 : small ? .20 : .28);
    const faint = rgba(mix(main, ink, dark ? .25 : .55), b.selected ? .22 : .14);
    const bright = rgba(mix(accent, ink, dark ? .05 : .18), .74);
    const wire = kind === 'glass' || kind === 'helix';
    const lineWidth = (detail === 2 ? .82 : small ? .52 : .62) * Math.min(1.18, shape.lineGain);
    // Adjacent faces share strokes. Avoid building up a dark block as the
    // projected floor pitch approaches a single pixel in the overview.
    const pitch = H / (Math.max(W, D) * n) * [13, 42, 112][detail];
    const slabWidth = (b.selected ? .36 : [.24, .30, .34][detail]) * clamp(pitch, .10, 1);
    function box(w, d = w, dx = 0, dy = 0, turn = 0) {
        const co = Math.cos(turn), si = Math.sin(turn);
        return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => [W * (dx + (co * x - si * y) / 2), D * (dy + (si * x + co * y) / 2)]);
    }
    function circle(w, k, turn = 0) {
        return Array.from({ length: k }, (_, i) => {
            const a = turn + i * Math.PI * 2 / k;
            return [Math.cos(a) * W * w / 2, Math.sin(a) * D * w / 2];
        });
    }
    const lot = (x, y, w, d) => box(w, d, x + w / 2 - .5, .5 - y - d / 2);
    const ringAt = (ring, t) => ring.map(([x, y]) => [x, y, t * H]);
    const floorAt = t => clamp(Math.floor(t * n + 1e-10), 0, n - 1);
    const face = (p, fill, stroke, width, floor) => faces.push({ p, fill, stroke, width, floor });
    // All detail strokes use the same clipping plane as their parent facades.
    function rule(a, c, stroke = hair, width = .52) {
        if (a[2] > c[2])
            [a, c] = [c, a];
        if (a[2] > cut * H)
            return;
        if (c[2] > cut * H)
            c = mix(a, c, (cut * H - a[2]) / (c[2] - a[2]));
        lines.push({ p: [a, c], stroke, width });
    }
    // Architectural drafting overshoot line,
    // strictly clamped inside the lot envelope so picking & bounds stay exact.
    function overshoot(a, c, frac = .045, stroke = faint, width = .42) {
        if (!detail)
            return;
        const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
        const d = Math.hypot(dx, dy, dz);
        if (d < 1e-4)
            return;
        const f = Math.min(.06, frac);
        const p0 = [
            clamp(a[0] - dx * f, -halfW, halfW),
            clamp(a[1] - dy * f, -halfD, halfD),
            clamp(a[2] - dz * f, 0, cut * H)
        ];
        const p1 = [
            clamp(c[0] + dx * f, -halfW, halfW),
            clamp(c[1] + dy * f, -halfD, halfD),
            clamp(c[2] + dz * f, 0, cut * H)
        ];
        rule(p0, p1, stroke, width);
    }
    function rim(r, stroke = outline, width = .76) {
        lines.push({ p: [...r, r[0]], stroke, width });
    }
    function overshootRing(r, frac = .045, stroke = faint, width = .4) {
        if (detail < 2)
            return;
        for (let i = 0; i < r.length; i++)
            overshoot(r[i], r[(i + 1) % r.length], frac, stroke, width);
    }
    // Exterior architectural stair flight.
    function stairFlight(cx, cy, widthFrac, runFrac, zLo, zHi, steps = 6, axis = 'y') {
        if (!detail || zLo >= cut)
            return;
        const hw = Math.min(halfW * .45, W * widthFrac * .5);
        const run = (axis === 'y' ? D : W) * runFrac;
        const clampPt = ([x, y, z]) => [clamp(x, -halfW, halfW), clamp(y, -halfD, halfD), clamp(z, 0, cut * H)];
        const pt = (along, side, z) => clampPt(axis === 'y'
            ? [cx + side, cy + along, z * H]
            : [cx + along, cy + side, z * H]);
        for (const s of [-hw, hw])
            rule(pt(0, s, zLo), pt(run, s, zHi), outline, .64);
        for (let i = 0; i <= steps; i++) {
            const f = i / steps, z = zLo + (zHi - zLo) * f;
            if (z > cut)
                break;
            rule(pt(run * f, -hw, z), pt(run * f, hw, z), hair, .52);
        }
    }
    // Paired colonnade shafts with base plinth & capital.
    function doubleColumn(x, y, zLo, zHi, gap = .018) {
        if (!detail || zLo >= cut)
            return;
        const dx = W * gap, dy = D * gap * .35;
        const x0 = clamp(x - dx, -halfW, halfW), x1 = clamp(x + dx, -halfW, halfW);
        const y0 = clamp(y - dy, -halfD, halfD), y1 = clamp(y + dy, -halfD, halfD);
        rule([x0, y0, zLo * H], [x0, y0, zHi * H], outline, .74);
        rule([x1, y1, zLo * H], [x1, y1, zHi * H], outline, .74);
        for (const z of [zLo, zHi])
            if (z <= cut)
                rule([x0, y0, z * H], [x1, y1, z * H], outline, .62);
    }
    // Sunlit faceted frustum crown/setback.
    function sunlitFrustum(lo, hi, baseRing, topRing, material = accent) {
        if (lo >= cut || hi <= lo)
            return;
        lift(lo, hi, baseRing, topRing, material, 'roof');
        if (detail) {
            const a = ringAt(baseRing, lo), c = ringAt(topRing, hi);
            for (let i = 0; i < a.length; i++)
                rule(a[i], c[i], outline, .68);
            if (hi < cut)
                rim(c, bright, .62);
        }
    }
    // Structural tectonic stress overlay for cyclic / high-risk towers
    // Tectonic stress overlay for high-risk buildings.
    function tectonicStressOverlay() {
        if (!shape.severity || detail === 0)
            return;
        const env = box(.92, .92);
        const stressColor = dark
            ? rgba([232, 108, 92], .26 + .32 * shape.severity)
            : rgba([178, 62, 46], .24 + .32 * shape.severity);
        const bandCount = clamp(1 + Math.round(shape.severity * 3), 1, 4);
        for (let k = 1; k <= bandCount; k++) {
            const lo = (k - .72) / (bandCount + .5), hi = (k - .18) / (bandCount + .5);
            if (lo >= cut)
                break;
            const lower = ringAt(env, lo), upper = ringAt(env, Math.min(hi, cut));
            if (shape.emphasis >= .8)
                rim(lower, stressColor, .68);
            for (let i = 0; i < 4; i++) {
                const j = (i + 1) % 4;
                if ((i + k) % 2 === 0 || shape.severity > .55) {
                    rule(lower[i], upper[j], stressColor, .56);
                    if (shape.severity > .6)
                        rule(lower[j], upper[i], stressColor, .48);
                }
            }
        }
    }
    // Narrow windows and internal shafts are pickable at the same file
    // boundaries as the envelope. Endpoints are ordered along the wall.
    function panel(a, b, lo, hi, fill) {
        hi = Math.min(hi, cut);
        for (let f = floorAt(lo); lo < hi - 1e-12 && f < n; f++) {
            const z = Math.min((f + 1) / n, hi);
            face([[...a, lo * H], [...b, lo * H], [...b, z * H], [...a, z * H]], fill, hair, 0, f);
            lo = z;
        }
    }
    function cap(r, z, material) {
        const sliced = cut < 1 && z === cut;
        const tint = sliced ? section : material;
        const edge = sliced ? rgba(section, .95) : outline;
        const fill = !sliced && kind === 'bauhaus'
            ? rgba(mix(tint, vellum, dark ? .35 : .68), dark ? .42 : .58)
            : rgba(mix(tint, paper, sliced ? .52 : dark ? .32 : .58), sliced ? .86 : dark ? .34 : .48);
        face(r, fill, edge, b.selected ? 1.05 : lineWidth, floorAt(z - 1e-9));
        if (!sliced && (!detail || kind === 'bauhaus' || variant))
            return;
        const center = [0, 0, z * H];
        for (const p of r) {
            center[0] += p[0] / r.length;
            center[1] += p[1] / r.length;
        }
        const inside = shrink => r.map(v => mix(v, center, shrink));
        rim(inside(.12), sliced ? edge : hair, .48);
        if (sliced) {
            const core = inside(.7);
            rim(core, edge, .85);
            for (let i = 0; i < r.length; i++)
                rule(r[i], core[i], edge, .48);
        }
    }
    // Loft the envelope between sections. Split each strip at global file
    // boundaries, even for sloping roofs and twisted or stepped silhouettes.
    function lift(lo, hi, base, top = base, material = main, mode = 'wall') {
        const eps = 1e-12;
        if (lo >= cut - eps || hi <= lo)
            return;
        const end = hi >= cut - eps ? cut : hi;
        const bottom = ringAt(base, lo), crown = ringAt(top, hi);
        const edgeCount = base.length;
        const ring = t => t === hi ? crown : bottom.map((a, i) => mix(a, crown[i], (t - lo) / (hi - lo)));
        const tones = bottom.map(([x, y], i) => {
            const [u, v] = bottom[(i + 1) % edgeCount];
            const light = ((v - y) * .8 + (u - x) * .6) / (Math.hypot(u - x, v - y) || 1);
            if (mode === 'glass') {
                const tint = dark ? mix(material, paper, i % 2 ? .32 : .14) : mix(material, vellum, i % 2 ? .52 : .26);
                return rgba(tint, b.selected ? .34 : .28);
            }
            if (mode === 'shaft' || mode === 'stucco') {
                const tint = dark ? mix(vellum, material, i % 2 ? .42 : .26) : mix(vellum, material, i % 2 ? .44 : .22);
                return rgba(tint, mode === 'shaft' ? .36 : b.selected ? .44 : .38);
            }
            if (mode === 'pod')
                return rgba(mix(material, paper, .46 + light * .18), .48);
            if (mode === 'rotunda') {
                const tint = dark ? mix(material, paper, .34 + light * .18) : mix(vellum, material, .34 - light * .16);
                return rgba(tint, b.selected ? .54 : .46);
            }
            const band = mode === 'band';
            const shade = (band ? .36 : .52) + light * .20;
            const alpha = band ? .46 : mode === 'crown' ? .40 : mode === 'lattice' ? .22 : wire ? .26 : .34;
            return rgba(mix(material, paper, dark ? shade * .5 : shade), alpha * (small ? .78 : b.selected ? 1.12 : 1));
        });
        let r = bottom;
        for (let f = floorAt(lo); f < n; f++) {
            const t = (f + 1) / n >= end - eps ? end : (f + 1) / n;
            const next = ring(t);
            const width = small && n === 1 || mode === 'stucco' || mode === 'pod' || mode === 'glass' || mode === 'shaft' || mode === 'rotunda' ? 0 :
                mode === 'lattice' ? slabWidth * .28 : slabWidth;
            for (let i = 0; i < edgeCount; i++) {
                const j = (i + 1) % edgeCount;
                face([r[i], r[j], next[j], next[i]], tones[i], hair, width, f);
            }
            r = next;
            if (t >= end)
                break;
        }
        if (end === cut)
            cap(r, cut, material);
        else if (mode === 'glass')
            rim(r, outline, lineWidth);
        else if (detail && mode !== 'facet' && mode !== 'lattice' && mode !== 'stucco' && mode !== 'rotunda')
            rim(r, hair, .45);
        if (mode === 'lattice' || mode === 'rotunda')
            return;
        if (mode === 'stucco' || mode === 'pod')
            rim(bottom, outline, lineWidth);
        const verticalInk = mode === 'stucco' ? rgba(mix(ink, material, .28), .74)
            : mode === 'facet' || mode === 'shaft' ? hair : outline;
        for (let i = 0; i < edgeCount; i++) {
            const j = (i + 1) % edgeCount;
            if (detail || edgeCount <= 4)
                rule(bottom[i], crown[i], verticalInk, lineWidth);
            if (!detail && !(kind === 'glass' && tower))
                continue;
            if (mode === 'facet') {
                rule(bottom[i], crown[j], hair, .52);
            }
            else if ((mode === 'wall' || mode === 'crown') && edgeCount === 4) {
                const len = Math.hypot(base[j][0] - base[i][0], base[j][1] - base[i][1]);
                const count = kind === 'glass' && detail === 2 && mode === 'wall' ? 10 : kind === 'glass' && tower ? [3, 5, 10][detail] : !detail ? 3 : clamp(Math.round(len / (detail === 2 ? 1.4 : 2.7)), 3, detail === 2 ? 12 : 6);
                for (let k = 1; k < count; k++) {
                    const pos = k / count;
                    rule(mix(bottom[i], bottom[j], pos), mix(crown[i], crown[j], pos), hair, detail ? .46 : .35);
                }
            }
        }
    }
    // Horizontal terraces and eaves at discontinuities of the envelope.
    function deck(t, r, material = main) {
        if (t <= 0 || t >= cut)
            return;
        const paint = kind === 'bauhaus'
            ? rgba(mix(material, vellum, dark ? .35 : .72), dark ? .36 : .52)
            : rgba(mix(material, paper, dark ? .32 : .62), dark ? .30 : .44);
        face(ringAt(r, t), paint, outline, lineWidth, floorAt(t - 1e-9));
    }
    function braces(lo, hi, base, top, count) {
        const truss = kind === 'glass';
        if ((!detail && !truss) || lo >= cut)
            return;
        const steel = truss ? (dark ? 'rgba(102,196,192,.56)' : 'rgba(27,84,86,.62)') : bright;
        const lower = ringAt(base, lo), upper = ringAt(top, hi);
        for (let i = 0; i < base.length; i++) {
            const j = (i + 1) % base.length;
            for (let k = 0; k < count; k++) {
                const a = mix(lower[i], upper[i], k / count), c = mix(lower[j], upper[j], (k + 1) / count);
                const bPt = mix(lower[j], upper[j], k / count), d = mix(lower[i], upper[i], (k + 1) / count);
                rule(a, c, steel, detail ? .68 : .46);
                if (truss || detail === 2)
                    rule(bPt, d, truss ? steel : outline, detail ? .62 : .40);
            }
        }
    }
    if (!cut) {
        cap(ringAt(box(.9), 0), 0, main);
        return result;
    }
    if (blueprint) {
        const pad = ringAt(box(.96), .008);
        if (cut > .008)
            face(pad, dark ? 'rgba(19,32,50,.65)' : 'rgba(242,239,233,.66)', hair, .46, floorAt(.008));
        if (detail && cut > .015) {
            rim(ringAt(box(.91), .015), bright, .54);
            for (const [x, y, z] of pad) {
                rule([x - .02 * W, y, z], [x + .02 * W, y, z], hair, .42);
                rule([x, y - .02 * D, z], [x, y + .02 * D, z], hair, .42);
            }
        }
        if (detail)
            for (let i = 0; i < 7; i++) {
                const z = (.002 + .00475 * i) * H, y = (.5 - .019 * i) * D;
                rule([-.17 * W, y, z], [.17 * W, y, z], hair, .42);
            }
    }
    switch (kind) {
        case 'glass': {
            if (variant) {
                const core = lot(.28, .33, .25, .32);
                lift(0, .012, core, core, main, 'shaft');
                lift(.012, variant === 3 ? 1 : .96, core, core, main, 'shaft');
                deck(.96, core);
                const sections = glassSections[variant].map(([z, rx, ry]) => [z, box(1.76 * rx, 1.56 * ry)]);
                const divisions = clamp(Math.floor(tiers / 3), 3, 8);
                for (let i = 0; i < 3; i++) {
                    const [lo, base] = sections[i], [hi, top] = sections[i + 1];
                    if (lo >= cut)
                        break;
                    const glass = i === 1 ? main : accent;
                    lift(lo, hi, base, top, glass, 'glass');
                    const lower = ringAt(base, lo), upper = ringAt(top, hi);
                    if (!i)
                        rim(lower, outline, lineWidth);
                    if (hi < cut) {
                        face(upper, rgba(mix(glass, vellum, dark ? .25 : .58), dark ? .26 : .42), hair, 0, floorAt(hi - 1e-9));
                        overshootRing(upper, .04, faint, .38);
                    }
                    if (variant === 1)
                        braces(lo, hi, base, top, 1);
                    for (let k = 1; k < divisions && lo + (hi - lo) * k / divisions < cut; k++)
                        rim(lower.map((p, j) => mix(p, upper[j], k / divisions)), hair, detail ? .46 : .32);
                    if (detail)
                        for (let j = 0; j < 4; j++) {
                            const k = (j + 1) % 4;
                            for (let m = detail === 2 ? 1 : 3; m < 9; m += detail === 2 ? 1 : 3) {
                                const t = m / 9;
                                rule(mix(lower[j], lower[k], t), mix(upper[j], upper[k], t), rgba(mix(main, ink, dark ? .25 : .58), .48), .58);
                            }
                        }
                }
                if (variant === 3)
                    for (let i = 0; i < 3; i++) {
                        const x = i === 1 ? .06 : .45, z = .13 + i * .29;
                        const wing = lot(x, .18, .48, .56);
                        lift(z, z + .15, wing, wing, main, 'stucco');
                        deck(z + .15, wing);
                        if (z + .15 < cut)
                            rim(ringAt(lot(x - .012, .17, .5, .56), z + .15), bright, detail ? 1.05 : .56);
                    }
                const conduits = [main, accent, accent, [207, 163, 84], [194, 109, 104], main];
                for (let k = 0; k < 6; k++) {
                    const x = .25 + .087 * k;
                    const lo = variant === 1 ? .06 : variant === 2 ? .08 + .045 * k : .43;
                    const hi = variant === 1 ? .29 + .04 * k : variant === 2 ? .76 - .035 * k : .68 + .04 * k;
                    if (lo >= cut)
                        continue;
                    const a = [W * (x + .05 - .5), D * .358], c = [W * (x - .5), D * .42];
                    const color = conduits[k];
                    panel(a, c, lo, hi, rgba(color, .4));
                    rule([...c, lo * H], [...c, hi * H], rgba(color, .68), detail ? .68 : .42);
                    if (detail) {
                        rule([...a, lo * H], [...a, hi * H], hair, .42);
                        for (const t of [lo, hi])
                            rule([...a, t * H], [...c, t * H], hair, .42);
                    }
                }
                break;
            }
            const truss = tiers >= 5, medium = tiers >= 3;
            const edge = Math.min(W, D), pad = clamp(.024 * edge, .01, .14);
            const setback = pad + .07 * (edge - 2 * pad);
            const plinth = box(1 - 2 * pad / W, 1 - 2 * pad / D), base = box(1 - 2 * setback / W, 1 - 2 * setback / D);
            const seam = medium && !truss ? .56 : .72;
            lift(0, .02, plinth, plinth, main, 'band');
            deck(.02, plinth);
            lift(.02, seam, base);
            if (truss) {
                const shoulder = box(.91, .91), tip = box(.55, .56);
                lift(seam, .86, base, shoulder, accent, 'band');
                lift(.86, 1, shoulder, tip, accent, 'facet');
                braces(.02, seam, base, base, clamp(Math.round(tiers / 3), 2, 6));
                braces(.86, 1, shoulder, tip, 1);
                if (cut > .86)
                    rim(ringAt(shoulder, .86), outline, lineWidth);
            }
            else {
                const crown = medium ? box(.55, .55) : box(.8, .78);
                deck(seam, base, accent);
                lift(seam, 1, crown, crown, accent, 'crown');
                if (cut > seam)
                    rim(ringAt(crown, seam), outline, lineWidth);
            }
            for (let k = 1; k <= shape.bands; k++) {
                const t = seam * k / (shape.bands + 1);
                if (t < cut)
                    rim(ringAt(base, t), bright, .82);
            }
            break;
        }
        case 'bauhaus': {
            const core = lot(.16, .22, .38, .56), annex = lot(.50, .43, .33, .42);
            const plaster = mix(vellum, main, dark ? .32 : .24);
            const black = dark ? 'rgba(228,237,247,.84)' : 'rgba(33,31,28,.86)';
            const side = dark ? [[207, 136, 150], [222, 192, 116], [110, 151, 191]] : [[194, 109, 104], [207, 163, 84], [91, 126, 166]];
            const marks = (ring, z) => {
                if (detail !== 2 || z > cut)
                    return;
                for (const [x, y] of ring) {
                    rule([x - .012 * W, y, z * H], [x + .012 * W, y, z * H], hair, .46);
                    rule([x, y - .012 * D, z * H], [x, y + .012 * D, z * H], hair, .46);
                }
            };
            lift(0, .02, core, core, plaster, 'shaft');
            lift(.02, 1, core, core, plaster, 'stucco');
            lift(.02, .71, annex, annex, side[2], 'stucco');
            deck(.71, annex, side[2]);
            marks(core, 1);
            marks(annex, .71);
            for (let i = 0; i < 3; i++) {
                const x = i === 1 ? .02 : .18, z = .11 + .285 * i;
                if (z >= cut)
                    break;
                const block = lot(x, .10, .75, .52), left = block[3], right = block[2];
                lift(z, z + .165, block, block, plaster, 'stucco');
                deck(z + .165, block, plaster);
                if (z + .165 < cut) {
                    const topRing = ringAt(block, z + .165);
                    rim(topRing, outline, detail ? .96 : .62);
                    overshootRing(topRing, .035, faint, .38);
                }
                if (z + .145 < cut)
                    rim(ringAt(block, z + .145), dark ? 'rgba(228,237,247,.52)' : 'rgba(33,31,28,.58)', .56);
                marks(block, z + .165);
                const clad = ([x, y]) => [x, y + .001 * D];
                panel(clad(mix(left, right, .23 / .75)), clad(left), z, z + .165, rgba(side[i], .35));
                const start = mix(left, right, .26 / .75), sill = (z + .042) * H, head = (z + .126) * H;
                panel(clad(right), clad(start), z + .042, z + .126, rgba(side[2], .38));
                for (const h of [sill, head]) {
                    rule([...start, h], [...right, h], black, detail ? .80 : .44);
                    const h2 = h + (h === sill ? -.0025 : .0025) * H;
                    if (detail === 2)
                        rule([...start, h2], [...right, h2], black, .54);
                }
                for (let k = 0; k <= 9; k += detail ? 1 : 3) {
                    const p = mix(start, right, k / 9);
                    rule([...p, sill], [...p, head], dark ? 'rgba(228,237,247,.48)' : 'rgba(33,31,28,.52)', detail ? .54 : .40);
                }
            }
            for (const x of [.21, .44, .68, .86]) {
                const p = [W * (x - .5), D * .36];
                rule([...p, H * .015], [...p, H * .11], black, detail ? 1.02 : .66);
            }
            if (detail === 2)
                stairFlight(W * .30, D * .36, .16, .11, .015, .11, 5, 'y');
            break;
        }
        case 'cyber': {
            const plinth = lot(.06, .10, .84, .76), base = tower ? .2 : .42;
            lift(0, base, plinth, plinth, main, 'band');
            deck(base, plinth);
            const mast = lot(tower ? .23 : .46, .27, .29, .42);
            const wing = lot(tower ? .54 : .18, .34, .24, .44);
            const high = tower ? .91 : .84, low = tower ? .77 : .63;
            lift(base, high, mast);
            lift(base, low, wing, wing, accent);
            deck(high, mast);
            deck(low, wing);
            // Cantilevered brutalist upper bay & service deck.
            if (tower && cut > .48) {
                const bay = lot(.14, .18, .44, .26);
                lift(.48, .66, bay, bay, accent, 'pod');
                deck(.66, bay, accent);
                overshootRing(ringAt(bay, .66), .04, faint, .4);
            }
            lift(high, 1, box(.07, .08, mast[0][0] / W + .1), box(.04, .05, mast[0][0] / W + .1), accent, 'band');
            if (detail) {
                braces(base, low, wing, wing, 2);
                stairFlight(0, D * .38, .22, .10, .02, base, 6, 'y');
                for (const z of [base * .25, base * .55, base * .85])
                    if (z < cut)
                        rim(ringAt(plinth, z), bright, .72);
            }
            break;
        }
        case 'deco': {
            const starts = [0, .17, .53, .64, .72, .79, .935, 1], widths = [.9, .64, .51, .4, .28, .13, .035];
            for (let i = 0; i < widths.length; i++) {
                const r = box(widths[i]), z = starts[i + 1];
                if (i === 5) {
                    sunlitFrustum(starts[i], z, r, box(widths[i + 1]), accent);
                }
                else {
                    lift(starts[i], z, r, r, i >= 4 ? accent : main, 'band');
                    deck(z, r, accent);
                }
                if (detail && i <= 4) {
                    const a = ringAt(r, starts[i]), c = ringAt(r, z);
                    for (let j = 0; j < 4; j++) {
                        if (i <= 1)
                            doubleColumn(r[j][0] * .96, r[j][1] * .96, starts[i], z, .016);
                        for (let k = 1; k < 6; k++) {
                            const t = k / 6;
                            rule(mix(a[j], a[(j + 1) % 4], t), mix(c[j], c[(j + 1) % 4], t), k === 3 ? bright : hair, k === 3 ? .85 : .55);
                        }
                    }
                    if (detail === 2 && i === 1 && z < cut)
                        overshootRing(c, .04, faint, .38);
                }
            }
            break;
        }
        case 'meru': {
            const steps = tiers < 3 ? 1 : tiers <= 5 ? 2 : 3;
            const footing = box(.96, .91);
            lift(0, .09, footing, footing, main, 'band');
            for (let i = 0; i < steps; i++) {
                const lo = .09 + .38 * i / steps, hi = .09 + .38 * (i + 1) / steps;
                const w = .96 - .32 * i / steps, edge = box(w, w * .95), ledge = box(w - .14, w * .95 - .14);
                lift(lo, hi, edge, ledge, main, 'band');
                deck(hi, ledge);
                if (detail) {
                    const a = ringAt(edge, lo), c = ringAt(ledge, hi);
                    for (let j = 0; j < 4; j++) {
                        const k = (j + 1) % 4;
                        for (const u of [1 / 3, 2 / 3])
                            rule(mix(a[j], a[k], u), mix(c[j], c[k], u), outline, .54);
                    }
                }
            }
            stairFlight(0, D * .28, .18, .18, .02, .47, 7, 'y');
            const chamber = box(.54, .52), cornice = box(.72, .68);
            lift(.47, .68, chamber);
            lift(.68, .73, chamber, cornice, accent, 'band');
            sunlitFrustum(.73, .84, cornice, box(.41, .39), accent);
            const finial = circle(.37, 8, Math.PI / 8);
            sunlitFrustum(.84, .94, finial, circle(.17, 8, Math.PI / 8), main);
            lift(.94, 1, box(.12), box(.016), accent, 'band');
            break;
        }
        case 'pagoda': {
            const count = clamp(Math.ceil(tiers / 3), 2, 5);
            const ring = w => box(w);
            const plinth = .062;
            lift(0, plinth, ring(.86), ring(.86), main, 'band');
            deck(plinth, ring(.86));
            const step = (.94 - plinth) / count;
            const boundary = i => i === count ? .94 : plinth + step * i;
            for (let i = 0; i < count; i++) {
                const z = boundary(i), width = .98 - i / count * .49;
                const lintel = z + step * .56, eave = z + step * .64;
                const core = ring(width * .62), edge = ring(width), peak = ring(width * (i === count - 1 ? .13 : .45));
                lift(z, lintel, core, core, main);
                lift(lintel, eave, ring(width * .75), edge, accent, 'band');
                lift(eave, boundary(i + 1), edge, peak, accent, 'roof');
                if (detail && eave < cut) {
                    if (i === 0)
                        for (const [cx, cy] of core)
                            doubleColumn(cx, cy, z, lintel, .014);
                    const a = ringAt(edge, eave), c = ringAt(peak, boundary(i + 1));
                    for (let j = 0; j < 4; j++) {
                        const k = (j + 1) % 4;
                        for (const u of [.25, .5, .75])
                            rule(mix(a[j], a[k], u), mix(c[j], c[k], u), hair, .44);
                        for (const t of [.13, .87]) {
                            const cornerPt = t < .5 ? edge[j] : edge[k];
                            rule(mix(a[j], a[k], t), [...cornerPt, (eave + .11 * step) * H], outline, .68);
                        }
                    }
                }
            }
            lift(.94, 1, ring(.065), ring(.008), main, 'band');
            break;
        }
        case 'sukiya': {
            const base = box(.83, .72), eaves = box(.99, .97);
            lift(0, .12, box(.9, .8), box(.9, .8), accent, 'band');
            lift(.12, .64, base);
            lift(.64, .7, base, eaves, accent, 'band');
            lift(.7, .89, eaves, box(.64, .32), accent, 'roof');
            lift(.89, 1, box(.64, .32), box(.64, .025), accent, 'roof');
            if (detail) {
                for (const t of [.24, .52, .63])
                    if (t < cut)
                        rim(ringAt(base, t));
                for (const [x, y] of box(.87, .76))
                    doubleColumn(x, y, .12, .68, .012);
                // Shoji screen transom & lattice divisions on facade walls.
                const loR = ringAt(base, .12), hiR = ringAt(base, .64);
                for (let j = 0; j < 4; j++) {
                    const k = (j + 1) % 4;
                    for (let m = 1; m < 4; m++) {
                        rule(mix(loR[j], loR[k], m / 4), mix(hiR[j], hiR[k], m / 4), hair, .44);
                    }
                }
                stairFlight(0, D * .36, .34, .135, .03, .12, 4, 'y');
            }
            break;
        }
        case 'helix': {
            // Translucent emerald-mint twisted diagrid tower.
            // Square trays rotate smoothly around a slender service core.
            const count = clamp(tiers, 3, 14) + 6;
            const ring = t => circle(.82 + .118 * Math.cos(2 * Math.PI * t), 4, 2.42 * t);
            const core = box(.22);
            const mesh = dark ? 'rgba(94,200,170,.48)' : 'rgba(42,118,96,.48)';
            const diag = dark ? 'rgba(94,200,170,.32)' : 'rgba(54,132,108,.34)';
            lift(0, 1, core, core, main, 'shaft');
            let last = ring(0), lo = .04;
            for (let i = 1; i <= count && lo < cut; i++) {
                const t = i / count, next = ring(t), hi = .04 + .94 * t;
                const a = ringAt(last, lo), c = ringAt(next, hi);
                lift(lo, hi, last, next, main, 'lattice');
                if (detail || i % 2 === 1)
                    rim(a, mesh, detail ? .52 : .34);
                for (let j = 0; j < 4; j++) {
                    const k = (j + 1) % 4;
                    rule(a[j], c[j], mesh, detail ? .76 : .44);
                    rule(a[j], c[k], diag, detail ? .48 : .30);
                    if (detail === 2)
                        for (let m = 1; m < 4; m++) {
                            rule(mix(a[j], a[k], m / 4), mix(c[j], c[k], (m - 1) / 4), hair, .36);
                        }
                }
                last = next;
                lo = hi;
            }
            deck(.98, last, accent);
            if (cut >= .98)
                rim(ringAt(last, .98), mesh, detail ? .82 : .52);
            break;
        }
        case 'rotunda': {
            // Architectural yurt / domed rotunda pavilion:
            // cylindrical drum, 16 vertical pilasters, cornice ring, ribbed dome, and oculus lantern.
            const sides = [12, 16, 24][detail], steps = [3, 5, 6][detail];
            const profile = detail
                ? [[0, .47], [.055, .44], [.09, .42], [.49, .42], [.53, .46], [.57, .42], [.64, .39]]
                : [[0, .47], [.09, .42], [.53, .46], [.64, .39]];
            for (let i = 1; i <= steps; i++) {
                const angle = Math.PI * .5 * i / steps;
                profile.push([.64 + .31 * Math.sin(angle), Math.max(.075, .39 * Math.cos(angle))]);
            }
            profile.push([1, .075]);
            for (let i = 1; i < profile.length; i++) {
                const [lo, r] = profile[i - 1], [hi, s] = profile[i];
                lift(lo, hi, circle(r * 2, sides), circle(s * 2, sides), lo < .53 ? main : accent, 'rotunda');
                if (hi < cut && (hi === .53 || hi === .64 || hi === .95 || (detail && (hi === .09 || i >= profile.length - 3)))) {
                    rim(ringAt(circle(s * 2, sides), hi), hi === .53 ? outline : hair, hi === .53 ? .74 : .46);
                }
            }
            // 16 vertical pilasters / drum staves (8 at overview, 16 when zoomed in).
            const cols = detail ? 16 : 8;
            for (const p of circle(.79, cols))
                rule([...p, .08 * H], [...p, .53 * H], outline, detail ? .86 : .48);
            // Meridian ribs curving up the dome to the lantern oculus.
            const ribs = detail === 2 ? 12 : 8;
            const ribPts = [];
            for (let i = 0; i <= steps; i++) {
                const angle = Math.PI * .5 * i / steps;
                const z = (.64 + .31 * Math.sin(angle)) * H;
                const rad = Math.max(.075, .39 * Math.cos(angle)) * 2;
                ribPts.push(circle(rad, ribs).map(([x, y]) => [x, y, z]));
            }
            for (let k = 0; k < ribs; k++) {
                for (let i = 0; i < steps; i++) {
                    rule(ribPts[i][k], ribPts[i + 1][k], hair, detail ? .52 : .36);
                }
            }
            // Base ring & oculus ring
            if (cut > .02)
                rim(ringAt(circle(.94, sides), 0), outline, detail ? .68 : .44);
            if (cut >= .95)
                rim(ringAt(circle(.15, 8), .95), outline, detail ? .68 : .42);
            break;
        }
        case 'dome': {
            // Unfolding geodesic shell & lattice spire.
            const sides = [8, 12, 16][detail], steps = [3, 4, 5][detail];
            const start = tiers < 3 ? .14 : tiers === 3 ? .22 : .32;
            const r = circle(.92, sides);
            lift(0, .1, circle(.985, sides), circle(.985, sides), accent, 'band');
            lift(.1, start, r);
            let prev = r, low = start;
            for (let i = 1; i <= steps; i++) {
                const a = i / steps * Math.PI / 2, z = start + (1 - start) * Math.sin(a);
                const next = circle(Math.max(.08, .92 * Math.cos(a)), sides, -i * Math.PI / sides);
                lift(low, z, prev, next, main, 'facet');
                if (detail && z < cut) {
                    const loR = ringAt(prev, low), hiR = ringAt(next, z);
                    rim(hiR, outline, .52);
                    for (let j = 0; j < sides; j++) {
                        rule(loR[j], hiR[j], hair, .46);
                        rule(loR[j], hiR[(j + sides - 1) % sides], hair, .42);
                    }
                }
                low = z;
                prev = next;
            }
            if (detail && cut >= .94)
                sunlitFrustum(.94, 1, circle(.18, 8), circle(.05, 8), accent);
            break;
        }
        case 'future': {
            const span = tiers < 3 ? .08 : tiers < 6 ? .15 : .21;
            const a = box(.73, .9, -.11), waist = box(.63, .74, -.01), tip = box(.48, .56, span);
            const belt = box(.79, .84, .01);
            lift(0, .49, a, waist);
            lift(.49, .54, belt, belt, accent, 'band');
            deck(.54, belt, accent);
            if (detail === 2 && cut > .54)
                overshootRing(ringAt(belt, .54), .045, bright, .48);
            sunlitFrustum(.54, 1, waist, tip, accent);
            braces(0, .49, a, waist, 2);
            braces(.54, 1, waist, tip, 2);
            // Aerodynamic intake ducts along flanks.
            if (detail)
                for (const side of [-1, 1]) {
                    const x0 = clamp(side * W * .35, -halfW, halfW);
                    rule([x0, -D * .24, H * .14], [x0, -D * .12, H * .48], bright, .66);
                    rule([x0, D * .24, H * .14], [x0, D * .12, H * .48], bright, .66);
                }
            break;
        }
        case 'gothic': {
            const body = box(.56);
            lift(0, .65, body, body, main, 'band');
            sunlitFrustum(.65, 1, body, box(.02), accent);
            for (const [x, y] of box(.58)) {
                const pier = box(.15, .15, x / W, y / D);
                lift(.02, .68, pier, pier, main, 'pod');
                lift(.68, .81, pier, box(.006, .006, x / W, y / D), accent, 'roof');
                if (detail) {
                    doubleColumn(x * .86, y * .86, .02, .62, .012);
                    const foot = [clamp(x / .29 * .46, -halfW, halfW), clamp(y / .29 * .46, -halfD, halfD), 0];
                    rule(foot, [foot[0], foot[1], H * .37], outline, .78);
                    rule([foot[0], foot[1], H * .37], [x, y, H * .54], outline, .78);
                    rule([foot[0], foot[1], H * .22], [x, y, H * .36], hair, .56);
                }
            }
            if (detail)
                for (let i = 0; i < 4; i++) {
                    const j = (i + 1) % 4, r = ringAt(body, .43), s = ringAt(body, .04);
                    const peak = mix(body[i], body[j], .5);
                    for (const t of [.19, .81]) {
                        const p = mix(r[i], r[j], t);
                        rule(mix(s[i], s[j], t), p, outline, .78);
                        rule(p, [...peak, H * .585], outline, .78);
                    }
                    // Central lancet mullion & rose tracery ring.
                    rule([...peak, H * .04], [...peak, H * .56], hair, .5);
                }
            break;
        }
    }
    tectonicStressOverlay();
    // A sheared model matrix tilts the complete assembly, including picking
    // faces and clipped edges. Shared vertices must be transformed only once.
    if (blueprint && shape.severity) {
        const seen = new Set();
        const lean = b.w * .13 * .45 * shape.severity;
        for (const layer of [faces, lines])
            for (const { p } of layer)
                for (const v of p)
                    if (!seen.has(v)) {
                        seen.add(v);
                        v[0] += lean * (v[2] / H - .5);
                    }
    }
    return result;
}
