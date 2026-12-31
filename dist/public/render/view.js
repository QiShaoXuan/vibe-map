import { activityTarget } from "../ui/director.js";
import { depthAt, surface } from "./renderer.js";
import { viaduct, routes, conduit, cycleKnot } from "../city/viaduct.js";
import { flight, framing, overview, zoomPercent, zoomPitch, orbitStep, releaseOrbit, coastOrbit, wrapAngle } from "./camera.js";
import { building, fileOrder, family } from "../city/architecture.js";
import { layout, heightFor, measure } from "../city/layout.js";
import { resolvePalette } from "../city/palette.js";
import { aircraftGeometry, createAmbientWorld, vehicleGeometry } from "../city/ambient.js";
const clamp = (x, l, h) => Math.min(h, Math.max(l, x));
const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const yaw = Math.PI / 4, pitch = Math.atan(Math.SQRT1_2);
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const corner = (b, padding = 0, z = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.x + i * (b.w / 2 + padding), b.y + j * (b.d / 2 + padding), z]);
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function contains(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [u, v] = poly[i], [m, n] = poly[j];
        if ((v > y) !== (n > y) && x < (m - u) * (y - v) / (n - v) + u)
            inside = !inside;
    }
    return inside;
}
export function city(canvas, handlers) {
    const mainCtx = canvas.getContext('2d');
    let ctx = mainCtx, W, H, dpr, plan, data, network, manualTilt = false, towers = [], picked = [], selected, frame;
    let angle = yaw, tilt = pitch, base = 1, s = 1, cx = 0, cy = 0, animation = 0, hover = null, mouse, svg;
    let cosA = Math.cos(yaw), sinA = Math.sin(yaw), sinT = Math.sin(pitch), cosT = Math.cos(pitch);
    let settings = { links: 'selected', names: true, ambient: true, loupe: false, zMode: false, space: false, cut: 1, renderer: 'auto', theme: 'light' }, gpu, useGPU, backend;
    let growthAnim = 0, ghosts = [], ambientLastMs = 0, dataVersion = 0, frameCostMs = 6;
    let lastDash = '';
    let groundCache = null;
    let overlayCache = null;
    let pickedKey = '', buildingPicked = [];
    const ambient = createAmbientWorld();
    const pulses = [], activityGlow = new Map(), growthMarks = new Map();
    const pal = () => resolvePalette(settings.theme);
    const syncTrig = () => { cosA = Math.cos(angle); sinA = Math.sin(angle); sinT = Math.sin(tilt); cosT = Math.cos(tilt); };
    const project = ([x, y, z = 0]) => [cx + (x * cosA - y * sinA) * s, cy + ((x * sinA + y * cosA) * sinT - z * cosT) * s];
    const projectAt = ([x, y, z = 0], inclination) => [cx + (x * Math.cos(angle) - y * Math.sin(angle)) * s, cy + ((x * Math.sin(angle) + y * Math.cos(angle)) * Math.sin(inclination) - z * Math.cos(inclination)) * s];
    const viewDepth = ([x, y, z = 0]) => (x * sinA + y * cosA) * cosT + z * sinT;
    const depth = b => b.x * sinA + b.y * cosA;
    const setDash = (dash) => {
        const key = dash.length ? dash.join(',') : '';
        if (key !== lastDash) {
            ctx.setLineDash(dash);
            lastDash = key;
        }
    };
    const makeLayer = () => {
        if (typeof document === 'undefined' || typeof document.createElement !== 'function')
            return null;
        const c = document.createElement('canvas');
        const g = c?.getContext?.('2d');
        if (!g || typeof g.clearRect !== 'function' || typeof g.drawImage !== 'function')
            return null;
        return { canvas: c, ctx: g };
    };
    const prepLayer = (layerObj, w, h, scale) => {
        const pw = Math.max(1, Math.round(w * scale)), ph = Math.max(1, Math.round(h * scale));
        if (layerObj.canvas.width !== pw || layerObj.canvas.height !== ph) {
            layerObj.canvas.width = pw;
            layerObj.canvas.height = ph;
        }
        const g = layerObj.ctx;
        if (typeof g.setTransform === 'function')
            g.setTransform(scale, 0, 0, scale, 0, 0);
        g.clearRect(0, 0, w, h);
        g.lineJoin = 'round';
        g.lineCap = 'round';
    };
    const invalidateCaches = () => {
        if (groundCache)
            groundCache.key = '';
        if (overlayCache)
            overlayCache.key = '';
        pickedKey = '';
    };
    function path(ps, fill, stroke, width = 1, dash = [], closed = !!fill, curve = false) {
        if (svg) {
            const [start, ...rest] = ps.map(p => p.slice(0, 2).map(x => x.toFixed(2)).join(' '));
            const d = 'M' + start + (curve ? ' Q' + rest.join(' ') : ' L' + rest.join(' L')) + (closed ? 'Z' : '');
            svg.push('<path d="' + d + '" fill="' + (fill || 'none') + '" stroke="' + (stroke || 'none') + '" stroke-width="' + width + '" stroke-dasharray="' + (dash.join(' ') || 'none') + '"/>');
            return;
        }
        ctx.beginPath();
        ctx.moveTo(ps[0][0], ps[0][1]);
        if (curve)
            ctx.quadraticCurveTo(ps[1][0], ps[1][1], ps[2][0], ps[2][1]);
        else
            for (let i = 1; i < ps.length; i++)
                ctx.lineTo(ps[i][0], ps[i][1]);
        if (closed)
            ctx.closePath();
        if (fill) {
            ctx.fillStyle = fill;
            ctx.fill();
        }
        if (stroke && width) {
            setDash(dash);
            ctx.lineWidth = width;
            ctx.strokeStyle = stroke;
            ctx.stroke();
        }
    }
    function circle2d(x, y, r, fill, stroke, width = 1, dash = []) {
        if (svg) {
            svg.push('<circle cx="' + x.toFixed(2) + '" cy="' + y.toFixed(2) + '" r="' + r.toFixed(2) + '" fill="' + (fill || 'none') + '" stroke="' + (stroke || 'none') + '" stroke-width="' + width + '" stroke-dasharray="' + (dash.join(' ') || 'none') + '"/>');
            return;
        }
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        if (fill) {
            ctx.fillStyle = fill;
            ctx.fill();
        }
        if (stroke && width) {
            setDash(dash);
            ctx.lineWidth = width;
            ctx.strokeStyle = stroke;
            ctx.stroke();
        }
    }
    function label(t, x, y, color = pal().ink, size = 11, strong = 500, align = 'center', bg = pal().labelBg) {
        const font = strong + ' ' + size + 'px system-ui, -apple-system, sans-serif';
        ctx.font = font;
        if (svg) {
            svg.push('<text x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" fill="' + color + '" text-anchor="' + (align === 'center' ? 'middle' : align === 'left' ? 'start' : 'end') + '" dominant-baseline="central" style="font:' + font + ';paint-order:stroke;stroke:' + (bg || 'none') + ';stroke-width:3.5">' + escape(t) + '</text>');
            return;
        }
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        setDash([]);
        if (bg) {
            ctx.lineWidth = 3.5;
            ctx.strokeStyle = bg;
            ctx.strokeText(t, x, y);
        }
        ctx.fillStyle = color;
        ctx.fillText(t, x, y);
    }
    function badge(text, x, y, color, strong = 500, right = true) {
        const p = pal();
        const size = strong > 600 ? 9.4 : 9.3;
        ctx.font = strong + ' ' + size + 'px system-ui, -apple-system, sans-serif';
        const width = (ctx.measureText?.(text).width ?? text.length * 5) + 10;
        const l = right ? x - 5 : x + 5 - width;
        if (svg)
            svg.push('<rect x="' + l.toFixed(2) + '" y="' + (y - 7).toFixed(2) + '" rx="3" width="' + width.toFixed(2) + '" height="14" fill="' + p.badgeBg + '" stroke="' + p.badgeStroke + '" stroke-width=".6"/>');
        else {
            setDash([]);
            ctx.beginPath();
            ctx.roundRect(l, y - 7, width, 14, 3);
            ctx.fillStyle = p.badgeBg;
            ctx.fill();
            ctx.lineWidth = .6;
            ctx.strokeStyle = p.badgeStroke;
            ctx.stroke();
        }
        label(text, x, y, color, size, strong, right ? 'left' : 'right', null);
    }
    function repaint() {
        if (frame)
            return;
        if (typeof document !== 'undefined' && document.hidden) {
            frame = setTimeout(() => { frame = null; draw(); }, 0);
        }
        else {
            frame = requestAnimationFrame(() => { frame = null; draw(); });
        }
    }
    function resize() {
        W = canvas.clientWidth;
        H = canvas.clientHeight;
        // 超大视口下适度收敛 DPR 至 1.5，兼顾清晰度与低配设备填充率。
        const rawDpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
        dpr = Math.min(W * H > 2000000 ? 1.5 : 2, rawDpr);
        canvas.width = Math.max(1, Math.round(W * dpr));
        canvas.height = Math.max(1, Math.round(H * dpr));
        if (typeof ctx.setTransform === 'function')
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        else
            ctx.scale(dpr, dpr);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        invalidateCaches();
        fit(false);
    }
    function travel(x, y, scale, animate = true, target = tilt, heading = angle) {
        const delta = wrapAngle(angle - heading);
        const initial = tilt;
        const start = performance.now(), id = ++animation;
        const arc = flight([cx, cy, s], [x, y, scale], W, H);
        const instant = !animate || reducedMotion() || (typeof document !== 'undefined' && document.hidden);
        function move() {
            if (id !== animation)
                return;
            const t = instant ? 1 : (performance.now() - start) / arc.duration;
            const left = Math.max(0, 1 - t) ** 5;
            tilt = target + (initial - target) * left;
            angle = wrapAngle(heading + delta * left);
            [cx, cy, s] = arc.sample(t);
            repaint();
            if (t < 1)
                requestAnimationFrame(move);
        }
        move();
    }
    function fitPose(heading, target, objects = [...towers, ...plan.districts, ...plan.plazas], group = false) {
        let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
        for (const b of objects)
            for (const [u, v, z] of b.h ? [...corner(b), ...corner(b, 0, 1.1 * b.h)] : corner(b)) {
                const x = u * Math.cos(heading) - v * Math.sin(heading);
                const y = (u * Math.sin(heading) + v * Math.cos(heading)) * Math.sin(target) - z * Math.cos(target);
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
            }
        if (group) {
            const scale = Math.min(s, W * .72 / (right - left + 12), H * .68 / (bottom - top + 12));
            return { x: W / 2 - scale * (left + right) / 2, y: H / 2 - scale * (top + bottom) / 2, scale, heading, target };
        }
        return { ...overview(W, H, { left, right, top, bottom }), heading, target };
    }
    function fit(animate = true, heading = angle) {
        if (!towers.length)
            return repaint();
        const goal = fitPose(heading, manualTilt ? tilt : pitch);
        base = goal.scale;
        travel(goal.x, goal.y, base, animate, goal.target, heading);
    }
    function pose() {
        return { x: cx, y: cy, scale: s, heading: angle, target: tilt, manualTilt, width: W, height: H };
    }
    function goTo(goal) {
        const k = goal.width ? Math.min(W / goal.width, H / goal.height) : 1;
        const x = W / 2 + k * (goal.x - (goal.width || W) / 2);
        const y = H / 2 + k * (goal.y - (goal.height || H) / 2);
        manualTilt = !!goal.manualTilt;
        hover = null;
        handlers.tip();
        travel(x, y, k * goal.scale, true, goal.target, goal.heading);
    }
    function tourStops() {
        if (!towers.length)
            return [];
        const start = fitPose(yaw, pitch);
        const stops = [start];
        const views = [
            [.52, .36, .55, b => b.h],
            [1.45, .77, .55, b => b.fanIn + b.fanOut],
            [2.30, .56, .55, b => 100 - b.score.aai + (b.cycle.length ? 25 : 0)],
            [1.10, .68, .32, b => b.churn]
        ];
        const visited = new Set();
        for (const [heading, target, ratio, weight] of views) {
            const options = towers.filter(b => !visited.has(b.id));
            const b = (options.length ? options : towers).reduce((a, c) => weight(a) >= weight(c) ? a : c);
            visited.add(b.id);
            const scale = clamp(ratio * H / Math.max(1, b.h), 1.4 * start.scale, 5 * start.scale);
            const u = b.x * Math.cos(heading) - b.y * Math.sin(heading);
            const v = (b.x * Math.sin(heading) + b.y * Math.cos(heading)) * Math.sin(target) - b.h * .45 * Math.cos(target);
            stops.push({ x: W / 2 - u * scale, y: H / 2 - v * scale, scale, heading, target, width: W, height: H });
        }
        return stops;
    }
    function zoomHere() {
        const [x, y] = mouse || [W / 2, H / 2];
        const scale = Math.min(64, s * 2.8);
        travel(W / 2 + (cx - x) * scale / s, H / 2 + (cy - y) * scale / s, scale);
    }
    function inFrame(id) {
        const b = towers.find(b => b.id === id);
        if (!b)
            return false;
        const [x, y] = project([b.x, b.y, .45 * b.h]);
        return Math.abs(x - W / 2) < .35 * W && Math.abs(y - H / 2) < .35 * H;
    }
    function focus(id) {
        const b = towers.find(b => b.id === id);
        if (!b)
            return;
        const target = manualTilt ? tilt : .56;
        const { x, y, scale } = framing(W, H, b, target, 292 / 326);
        const [u, v] = projectAt([b.x, b.y, .45 * b.h], target);
        hover = null;
        handlers.tip();
        travel(x - (u - cx) * scale / s, y - (v - cy) * scale / s, scale, true, target);
    }
    function zoom(f, x = W * .46, y = H * .5) {
        animation++;
        const scale = clamp(s * f, .06, Math.max(90, 1.12 * Math.max(60, base * 20)));
        const target = manualTilt ? tilt : zoomPitch(scale, base);
        cx = x + (cx - x) * scale / s;
        cy = y + (cy - y) * scale / s * Math.sin(target) / Math.sin(tilt);
        tilt = target;
        s = scale;
        repaint();
    }
    function orbitPivot() {
        const b = selected && towers.find(b => b.id === selected);
        if (b) {
            const point = [b.x, b.y, .45 * b.h];
            const [x, y] = project(point);
            if (x >= 0 && x <= W && y >= 0 && y <= H)
                return point;
        }
        const dx = (W * .5 - cx) / s, dy = (H * .532 - cy) / s / Math.sin(tilt);
        return [dx * Math.cos(angle) + dy * Math.sin(angle), -dx * Math.sin(angle) + dy * Math.cos(angle), 0];
    }
    function turn(pivot, delta, v) {
        const [x, y] = project(pivot);
        if (v)
            manualTilt = true;
        angle = wrapAngle(angle + delta);
        tilt = clamp(tilt + v, .18, 1.42);
        const [u, w] = project(pivot);
        cx += x - u;
        cy += y - w;
        repaint();
    }
    function rotate(delta, v = 0) {
        animation++;
        turn(orbitPivot(), delta, v);
    }
    function coast(drag) {
        let last = performance.now();
        const motion = releaseOrbit(angle, drag.velocity, (last - drag.time) / 1000, drag.free);
        if (reducedMotion()) {
            if (motion.remaining)
                turn(drag.pivot, motion.remaining, 0);
            return;
        }
        const id = ++animation;
        function tick(now) {
            if (id !== animation)
                return;
            const [da, dv] = coastOrbit(motion, (now - last) / 1000);
            last = now;
            turn(drag.pivot, da, dv);
            if (tilt === .18 || tilt === 1.42)
                motion.y = 0;
            if (motion.x || motion.y || motion.remaining)
                requestAnimationFrame(tick);
        }
        if (motion.x || motion.y || motion.remaining)
            requestAnimationFrame(tick);
    }
    function isoRing(bx, by, z, rx, ry = rx, steps = 24) {
        return Array.from({ length: steps }, (_, i) => {
            const a = i * Math.PI * 2 / steps;
            return project([bx + rx * Math.cos(a), by + ry * Math.sin(a), z]);
        });
    }
    function set(d, id) {
        const prevTowers = new Map(towers.map(t => [t.id, t]));
        data = d;
        selected = id;
        hover = null;
        const initial = !plan || !towers.length;
        plan = layout(data.buildings, plan, handlers.name());
        network = routes(data.buildings, data.links);
        const consumers = new Map();
        for (const e of data.links) {
            if (e.edges.some(f => !f.secondary || f.strong))
                consumers.set(e.to, (consumers.get(e.to) || 0) + 1);
        }
        const now = performance.now();
        const nextIds = new Set(data.buildings.map(b => b.id));
        const canAnimate = !initial && !reducedMotion() && !(typeof document !== 'undefined' && document.hidden) && typeof requestAnimationFrame === 'function';
        // Preserve removed buildings as shrinking/fading removal ghosts across Git transitions.
        ghosts = canAnimate ? [...prevTowers.values()].filter(t => !nextIds.has(t.id) && t.h > .1)
            .map(t => ({ ...t, fromH: t.h, targetH: 0, start: now, dur: 420, key: null })) : [];
        growthMarks.clear();
        let needsGrowth = ghosts.length > 0;
        towers = data.buildings.map(b => {
            const lot = plan.lots.get(b.id);
            const growth = b.files.reduce((sum, f) => sum + (f.growth ?? 1), 0) / b.files.length;
            const targetH = (lot.h ?? heightFor(b)) * growth;
            const prev = prevTowers.get(b.id);
            const isBirth = !initial && !prev;
            const fromH = initial ? targetH : (prev ? prev.h : Math.max(.12, targetH * .04));
            const delta = targetH - fromH;
            const changed = !initial && Math.abs(delta) > .05;
            if (changed) {
                needsGrowth = true;
                if (canAnimate)
                    growthMarks.set(b.id, { kind: isBirth ? 'birth' : delta > 0 ? 'grow' : 'shrink', t: now, dur: isBirth ? 480 : 420, fromH, targetH });
            }
            else if (canAnimate && b.files.some(f => f.status === 'A' || f.status === 'M')) {
                growthMarks.set(b.id, { kind: 'diff', t: now, dur: 1050, fromH: targetH, targetH });
            }
            return { ...b, ...lot, rank: measure({ ...b, fanIn: consumers.get(b.id) || 0 }).weight, h: targetH, targetH, fromH, changed };
        });
        ambient.syncCity(plan, towers, data.links);
        dataVersion++;
        invalidateCaches();
        growthAnim++;
        if (initial) {
            fit(false);
            repaint();
            return;
        }
        // Smooth height growth, birth scaffold, and removal ghost interpolation.
        if (needsGrowth && canAnimate) {
            const run = growthAnim, startTime = now, dur = 480;
            for (const b of towers)
                if (b.changed) {
                    b.h = b.fromH;
                    b.key = null;
                }
            const step = () => {
                if (run !== growthAnim)
                    return;
                const tNow = performance.now();
                const elapsed = tNow - startTime;
                let activeAny = false;
                for (const b of towers) {
                    if (!b.changed)
                        continue;
                    const m = growthMarks.get(b.id);
                    const dMs = m?.dur || 420;
                    const u = clamp(elapsed / dMs, 0, 1);
                    const ease = m?.kind === 'birth' ? 1 - (1 - u) ** 3 : (u < .5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
                    b.h = b.fromH + (b.targetH - b.fromH) * ease;
                    b.key = null;
                    if (u < 1)
                        activeAny = true;
                }
                ghosts = ghosts.filter(g => {
                    const u = clamp((tNow - g.start) / g.dur, 0, 1);
                    const ease = 1 - (1 - u) ** 3;
                    g.h = Math.max(.05, g.fromH * (1 - ease));
                    g.alpha = 1 - u;
                    g.key = null;
                    if (u < 1)
                        activeAny = true;
                    return u < 1;
                });
                repaint();
                if (activeAny)
                    requestAnimationFrame(step);
                else {
                    for (const b of towers)
                        if (b.changed) {
                            b.h = b.targetH;
                            b.changed = false;
                            b.key = null;
                        }
                    ghosts = [];
                    repaint();
                }
            };
            step();
            return;
        }
        repaint();
    }
    function street(b, pad, color, line, width = .7, dash = []) {
        path(corner(b, pad).map(project), color, line, width, dash, true);
    }
    // 按楼体缓存正交相对投影列表与紧凑位图精灵：视角静止或平移时零重复投影、零排序、单次 drawImage 绘制整楼。
    function buildBuildingProj(b, active, cut, detail) {
        const projKey = [b.key, s.toFixed(4), angle.toFixed(4), tilt.toFixed(4)].join('|');
        if (b.proj && b.proj.key === projKey)
            return b.proj;
        const kind = family(b.language);
        const translucent = kind === 'glass' || kind === 'bauhaus' || kind === 'helix' || kind === 'rotunda' || kind === 'dome';
        const back = [], front = [], lineEntries = [];
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        const projectRel = ([x, y, z = 0]) => {
            const px = (x * cosA - y * sinA) * s;
            const py = ((x * sinA + y * cosA) * sinT - z * cosT) * s;
            const vz = (x * sinA + y * cosA) * cosT + z * sinT;
            if (px < minX)
                minX = px;
            if (px > maxX)
                maxX = px;
            if (py < minY)
                minY = py;
            if (py > maxY)
                maxY = py;
            return [px, py, vz];
        };
        for (const face of b.mesh.faces) {
            const ps = face.p.map(projectRel);
            const [[x, y], [u, v], [m, n]] = ps;
            const cross = (u - x) * (n - y) - (v - y) * (m - x);
            let avg = 0;
            for (let i = 0; i < ps.length; i++)
                avg += ps[i][2];
            avg /= ps.length;
            if (cross < -.0001) {
                if (translucent && (active || detail >= 1))
                    back.push({ face, ps, z: avg });
            }
            else {
                front.push({ face, ps, z: avg });
            }
        }
        for (const line of b.mesh.lines) {
            const ps = line.p.map(projectRel);
            let avg = 0;
            for (let i = 0; i < ps.length; i++)
                avg += ps[i][2];
            lineEntries.push({ line, ps, z: avg / ps.length });
        }
        const midZ = (b.h * cut * .5) * sinT;
        back.sort((a, c) => a.z - c.z);
        front.sort((a, c) => a.z - c.z);
        lineEntries.sort((a, c) => a.z - c.z);
        b.proj = { key: projKey, back, front, lineEntries, midZ, minX, maxX, minY, maxY };
        return b.proj;
    }
    function paintProjectedBuilding(b, proj, ox, oy, active, detail, baseAlpha, recordPick) {
        const kind = family(b.language);
        const faintGlass = kind === 'glass' && !active && b.h < 10 && detail === 2;
        const drawPoly = (ps, fill, stroke, width) => {
            if (svg) {
                const shifted = ps.map(p => [p[0] + ox, p[1] + oy]);
                path(shifted, fill, stroke, width);
                return;
            }
            ctx.beginPath();
            ctx.moveTo(ps[0][0] + ox, ps[0][1] + oy);
            for (let i = 1; i < ps.length; i++)
                ctx.lineTo(ps[i][0] + ox, ps[i][1] + oy);
            if (fill) {
                ctx.closePath();
                ctx.fillStyle = fill;
                ctx.fill();
            }
            if (stroke && width) {
                setDash([]);
                ctx.lineWidth = width;
                ctx.strokeStyle = stroke;
                ctx.stroke();
            }
        };
        if (proj.back.length) {
            if (!svg)
                ctx.globalAlpha = baseAlpha * (active ? .28 : .18);
            for (const { face, ps } of proj.back) {
                if (face.fill && !svg)
                    drawPoly(ps, face.fill, null, 0);
            }
            if (!svg)
                ctx.globalAlpha = baseAlpha * (active ? .34 : .22);
            for (const { line, ps, z } of proj.lineEntries) {
                if (z < proj.midZ && !svg)
                    drawPoly(ps, null, line.stroke, line.width * .75);
            }
            if (!svg)
                ctx.globalAlpha = baseAlpha;
        }
        for (const { face, ps } of proj.front) {
            const hot = hover && hover.id === b.id && hover.floor === face.floor;
            const status = b.files[face.floor]?.status;
            const paint = status === 'A' ? '#67c29995' : status === 'M' ? '#efb45b80' : faintGlass ? '#dfe8eb38' : face.fill;
            drawPoly(ps, hot ? '#f6bc81' : paint, face.stroke, face.width);
            if (recordPick) {
                const baseVz = (b.x * sinA + b.y * cosA) * cosT;
                buildingPicked.push({ id: b.id, floor: face.floor, ps: ps.map(p => [p[0] + ox, p[1] + oy, p[2] + baseVz]) });
            }
        }
        for (const { line, ps } of proj.lineEntries) {
            drawPoly(ps, null, line.stroke, line.width);
        }
    }
    function structure(b, active, baseAlpha = 1, recordPick = false) {
        const detail = s * b.w < 32 ? 0 : s * b.w < 104 ? 1 : 2;
        const cut = active ? Math.max(1 / b.files.length, Math.round(settings.cut * b.files.length) / b.files.length) : 1;
        const key = [detail, active, cut, settings.theme].join();
        if (key !== b.key) {
            const ratio = ['glass', 'bauhaus'].includes(family(b.language)) ? 1 : .9;
            b.mesh = building({ ...b, w: b.w * ratio, d: b.d * ratio, selected: active, cut, detail, theme: settings.theme });
            b.key = key;
            b.proj = null;
            b.sprite = null;
        }
        if (useGPU) {
            const local = ([x, y, z]) => {
                const wx = x + b.x, wy = y + b.y;
                const ps = project([wx, wy, z]);
                ps.push(viewDepth([wx, wy, z]));
                return ps;
            };
            const kind = family(b.language);
            const faintGlass = kind === 'glass' && !active && b.h < 10 && detail === 2;
            for (const face of b.mesh.faces) {
                const ps = face.p.map(local);
                const [[x, y], [u, v], [m, n]] = ps;
                if ((u - x) * (n - y) - (v - y) * (m - x) < -.0001)
                    continue;
                const hot = hover && hover.id === b.id && hover.floor === face.floor;
                const status = b.files[face.floor]?.status;
                const paint = status === 'A' ? '#67c29995' : status === 'M' ? '#efb45b80' : faintGlass ? '#dfe8eb40' : face.fill;
                gpu.face(ps, hot ? '#f6bc81' : paint, face.stroke, face.width);
                if (recordPick)
                    buildingPicked.push({ id: b.id, floor: face.floor, ps });
            }
            if (detail === 2 && (kind === 'glass' || active))
                gpu.hiddenLines(b.mesh.lines, local, active ? .41 : .5);
            for (const line of b.mesh.lines)
                gpu.stroke(line.p.map(local), line.stroke, line.width);
            return;
        }
        const proj = buildBuildingProj(b, active, cut, detail);
        const [ox, oy] = project([b.x, b.y, 0]);
        const isHovered = !!(hover && hover.id === b.id);
        const sw = Math.ceil(proj.maxX - proj.minX + 6);
        const sh = Math.ceil(proj.maxY - proj.minY + 6);
        const canSprite = !svg && !active && !isHovered && !b.changed && Number.isFinite(sw) && sw > 1 && sh > 1 && sw * dpr <= 360 && sh * dpr <= 480;
        if (canSprite) {
            const sprKey = proj.key + '|' + dpr + '|' + baseAlpha.toFixed(2);
            if (!b.sprite || b.sprite.key !== sprKey) {
                const layerObj = b.sprite ? { canvas: b.sprite.canvas, ctx: b.sprite.ctx } : makeLayer();
                if (layerObj) {
                    prepLayer(layerObj, sw, sh, dpr);
                    const prevCtx = ctx, prevDash = lastDash;
                    try {
                        ctx = layerObj.ctx;
                        lastDash = '';
                        ctx.globalAlpha = baseAlpha;
                        paintProjectedBuilding(b, proj, -proj.minX + 3, -proj.minY + 3, false, detail, baseAlpha, false);
                        ctx.globalAlpha = 1;
                    }
                    finally {
                        ctx = prevCtx;
                        lastDash = prevDash;
                    }
                    b.sprite = { key: sprKey, canvas: layerObj.canvas, ctx: layerObj.ctx, dx: proj.minX - 3, dy: proj.minY - 3, w: sw, h: sh };
                }
            }
            if (b.sprite) {
                const prevAlpha = ctx.globalAlpha;
                ctx.globalAlpha = 1;
                ctx.drawImage(b.sprite.canvas, ox + b.sprite.dx, oy + b.sprite.dy, b.sprite.w, b.sprite.h);
                ctx.globalAlpha = prevAlpha;
                if (recordPick) {
                    const baseVz = (b.x * sinA + b.y * cosA) * cosT;
                    for (const { face, ps } of proj.front) {
                        buildingPicked.push({ id: b.id, floor: face.floor, ps: ps.map(p => [p[0] + ox, p[1] + oy, p[2] + baseVz]) });
                    }
                }
                return;
            }
        }
        paintProjectedBuilding(b, proj, ox, oy, active, detail, baseAlpha, recordPick);
    }
    const tone = b => ['A', 'S'].includes(b.score.grade) ? pal().selectGood : pal().selectWarn;
    function selection(b) {
        const cut = Math.max(1 / b.files.length, Math.round(settings.cut * b.files.length) / b.files.length);
        const bottom = corner(b).map(project), top = corner(b, 0, b.h * cut + b.w * .12).map(project);
        const c = tone(b);
        path(bottom, c + '1c', c + 'dc', 1);
        for (let i = 0; i < 4; i++) {
            const [x, y] = top[i];
            path([[x, y - 10], [x, bottom[i][1] + 10]], null, c + '44', .5);
            path([bottom[i], top[i]], null, c + 'ad', .85, [3.5, 4]);
        }
        path(top, null, c + 'c0', .95, [3.5, 3], true);
        // Semantic cutaway section datum & hovered floor elevation frame (append_building_cutaways).
        const p = pal();
        const cutFloor = cut < 1 ? Math.max(1, Math.round(cut * b.files.length)) - 1 : null;
        const focusFloor = hover && hover.id === b.id && hover.floor != null ? hover.floor : cutFloor;
        if (focusFloor != null && b.files[focusFloor] && s > 7) {
            const zPlane = ((focusFloor + 1) / b.files.length) * b.h;
            const ring = corner(b, -.01 * b.w, zPlane).map(project);
            const accent = cut < 1 ? '#d26c30' : p.selectWarn;
            path(ring, accent + '1c', accent + 'd4', .95, cut < 1 ? [] : [3, 2], true);
            // Interior structural section grid cross-lines on the cut plane.
            if (cut < 1) {
                const mid = (a, d) => [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2];
                path([mid(ring[0], ring[1]), mid(ring[2], ring[3])], null, accent + '88', .5, [2.5, 2.5]);
                path([mid(ring[1], ring[2]), mid(ring[3], ring[0])], null, accent + '88', .5, [2.5, 2.5]);
            }
            const fname = b.files[focusFloor].path.split('/').pop();
            const tag = `SEC FL.${focusFloor + 1}/${b.files.length} · ${fname}`;
            const anchor = ring[1];
            badge(tag, anchor[0] + 10, anchor[1], accent, 650, true);
        }
        if (s > 12) {
            for (const [a, d] of [[0, 1], [1, 2]]) {
                const from = top[a], end = top[d];
                const segment = t => from.map((x, i) => x + (end[i] - x) * t);
                const offset = i => (top[(a + 3) % 4][i] - from[i]) * .54;
                path([segment(-.17), segment(1.26)].map(p => p.map((x, i) => x + offset(i))), null, pal().muted + '66', .5, [4, 3]);
            }
        }
    }
    // Subtle architectural hover wireframe (matches RenderList::hover_overlay).
    function hoverOutline(b) {
        const bottom = corner(b).map(project), top = corner(b, 0, b.h).map(project);
        const c = tone(b);
        path(bottom, c + '14', c + '88', .8);
        path(top, null, c + '90', .75, [3, 3], true);
        for (let i = 0; i < 4; i++)
            path([bottom[i], top[i]], null, c + '66', .6, [2.5, 3.5]);
    }
    const diamond = (x, y, r, color) => path([[x - r, y], [x, y - r], [x + r, y], [x, y + r]], color);
    // Concentric double-ring CycleHubMarker above cyclic buildings.
    function cycleHub(x, y, count, prominent = true) {
        const c = pal().cycle, deep = pal().cycleDeep;
        const outer = prominent ? 8.5 : 5.5, inner = prominent ? 5 : 3.2;
        circle2d(x, y, outer, c + '16', c + (prominent ? 'c8' : '90'), prominent ? 1.15 : .8);
        circle2d(x, y, inner, null, deep + (prominent ? 'e0' : 'a8'), prominent ? .9 : .65);
        if (prominent) {
            circle2d(x, y, 1.6, deep, null, 0);
            label('CYC ×' + count, x, y - outer - 6, deep, 8.8, 700);
        }
        else {
            label('CYC ×' + count, x, y - outer - 5, deep + 'cc', 8, 650);
        }
    }
    function personAt(u, v, scalePx) {
        const p = pal();
        const pt = (dx, z) => project([u + dx, v, z]);
        const inkA = p.dark ? 'rgba(180,210,240,0.72)' : 'rgba(68,64,58,0.72)';
        const coat = p.dark ? 'rgba(138,184,230,0.82)' : 'rgba(88,78,68,0.82)';
        path([pt(-.085, 0), pt(0, .42), pt(.085, 0)], null, inkA, .8);
        path([pt(0, .36), pt(0, .72)], null, coat, clamp(.11 * scalePx, .9, 2.2));
        const head = pt(0, .84);
        circle2d(head[0], head[1], clamp(.065 * scalePx, .8, 2.1), inkA, null, 0);
        path([pt(-.13, .40), pt(0, .66), pt(.13, .44)], null, inkA, .68);
    }
    function drawPedestrian(ped, scalePx) {
        if (ped.alpha <= .02)
            return;
        if (ped.portal && ped.phase !== 'travel') {
            const outD = (ped.x - ped.portal.doorX) * ped.portal.outX + (ped.y - ped.portal.doorY) * ped.portal.outY;
            if (outD < -.05)
                return;
        }
        const p = pal();
        const [sx, sy] = project([ped.x, ped.y, 0]);
        if (sx < -24 || sx > W + 24 || sy < -24 || sy > H + 24)
            return;
        const swing = ped.pauseLeft > 0 ? 0 : Math.sin(ped.stride) * .11;
        const hx = ped.dx, hy = ped.dy;
        const sideX = -hy, sideY = hx;
        const pt = (along, side, z) => project([ped.x + hx * along + sideX * side, ped.y + hy * along + sideY * side, z]);
        const inkA = p.ambient.pedInk;
        const coat = p.ambient.pedCoats[ped.variant] || p.ambient.pedCoats[0];
        ctx.save();
        ctx.globalAlpha *= ped.alpha;
        // 柔和落地微影，增强贴地真实感。
        const sh = project([ped.x + .06, ped.y + .07, 0]);
        circle2d(sh[0], sh[1], clamp(.09 * scalePx, 1.1, 2.8), p.shadow, null, 0);
        // 摆动双腿与手臂。
        path([pt(-swing, -.04, 0), pt(0, 0, .40), pt(swing, .04, 0)], null, inkA, clamp(.065 * scalePx, .75, 1.25));
        path([pt(0, 0, .35), pt(0, 0, .72)], null, coat, clamp(.115 * scalePx, 1.0, 2.3));
        const head = pt(0, 0, .85);
        circle2d(head[0], head[1], clamp(.068 * scalePx, .85, 2.2), inkA, null, 0);
        path([pt(swing * .85, -.11, .42), pt(0, 0, .66), pt(-swing * .85, .11, .44)], null, inkA, clamp(.055 * scalePx, .62, 1.05));
        ctx.restore();
    }
    function drawVehicle(v) {
        if (v.alpha <= .02)
            return;
        const [sx, sy] = project([v.x, v.y, 0]);
        if (sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40)
            return;
        const p = pal(), amb = p.ambient;
        const geom = vehicleGeometry(v);
        if (!geom.fills.length && !geom.strokes.length && !geom.headlights.length && !geom.taillights.length && !geom.riderHead)
            return;
        const accent = amb.vehAccents[v.variant] || amb.vehAccents[0];
        ctx.save();
        ctx.globalAlpha *= v.alpha;
        // 车底柔和投影。
        if (geom.shadow.length >= 3)
            path(geom.shadow.map(project), p.shadow, null, 0, [], true);
        const fillMap = {
            top: amb.vehBodyTop,
            side: amb.vehBodySide,
            glass: amb.vehGlass,
            accent,
        };
        for (const f of geom.fills) {
            path(f.points.map(project), fillMap[f.shade], null, 0, [], true);
        }
        const lineScale = clamp(s / 12, .6, 1.25);
        for (const st of geom.strokes) {
            path(st.points.map(project), null, st.accent ? accent : amb.vehInk, st.width * lineScale, [], !!st.closed);
        }
        // 骑行者头部 / 头盔圆点（自行车、摩托车、摩托送货员）。
        if (geom.riderHead) {
            const [rxPt, ryPt] = project(geom.riderHead);
            const headR = clamp(s * .068, .95, 2.2);
            const headFill = v.kind === 'cyclist' ? amb.pedInk : accent;
            circle2d(rxPt, ryPt, headR, headFill, amb.vehInk, .45);
        }
        // 车头灯与尾灯细微光点（深色蓝图模式下增强道路流光质感）。
        const dotR = clamp(s * .055, .85, 1.8);
        for (const hpt of geom.headlights) {
            const [hx, hy] = project(hpt);
            circle2d(hx, hy, dotR, amb.vehHeadlight, null, 0);
        }
        for (const tpt of geom.taillights) {
            const [tx, ty] = project(tpt);
            circle2d(tx, ty, dotR * .88, amb.vehTaillight, null, 0);
        }
        ctx.restore();
    }
    function drawAircraftShadow(craft) {
        if (craft.alpha <= .02)
            return;
        const geom = aircraftGeometry(craft);
        if (geom.shadow.length < 3)
            return;
        const pts = geom.shadow.map(project);
        const p = pal();
        ctx.save();
        ctx.globalAlpha = craft.alpha * p.ambient.craftShadowAlpha;
        path(pts, p.shadow, null, 0, [], true);
        ctx.restore();
    }
    function drawAircraftSky(craft) {
        if (craft.alpha <= .02)
            return;
        const geom = aircraftGeometry(craft);
        const p = pal();
        const [cxPt, cyPt] = project([craft.x, craft.y, craft.z]);
        if (cxPt < -180 || cxPt > W + 180 || cyPt < -180 || cyPt > H + 180)
            return;
        ctx.save();
        // 1. 渐隐航迹 / 喷气双凝结尾迹。
        for (const trail of geom.trails) {
            const proj = trail.map(project);
            const n = proj.length;
            const baseCol = craft.kind === 'jet' ? p.ambient.craftTrailJet : p.ambient.craftTrailLine;
            const baseW = craft.kind === 'jet' ? clamp(s * .10, 1.0, 2.4) : clamp(s * .06, .65, 1.25);
            for (let i = 0; i < n - 1; i++) {
                const frac = (i + 1) / n;
                const segAlpha = craft.alpha * frac * frac * (craft.kind === 'jet' ? .48 : .34);
                if (segAlpha <= .01)
                    continue;
                path([proj[i], proj[i + 1]], null, baseCol + segAlpha.toFixed(3) + ')', baseW * (.45 + .55 * frac), craft.kind === 'jet' ? [] : [3, 3]);
            }
        }
        // 2. 建筑图纸风半透明填充面与墨线骨架（统一走 palette.ts 浅/深色板）。
        ctx.globalAlpha = craft.alpha;
        const fillMap = {
            top: p.ambient.craftFillTop,
            side: p.ambient.craftFillSide,
            accent: p.ambient.craftFillAccent,
        };
        const inkStroke = p.ambient.craftInk;
        const accentStroke = p.ambient.craftAccent;
        for (const f of geom.fills) {
            path(f.points.map(project), fillMap[f.shade], null, 0, [], true);
        }
        for (const st of geom.strokes) {
            path(st.points.map(project), null, st.accent ? accentStroke : inkStroke, st.width, st.dashed || [], !!st.closed);
        }
        ctx.restore();
    }
    function ground(ordered, active) {
        const p = pal();
        const secPrefix = plan.districts.length <= 6;
        plan.districts.forEach((d, idx) => {
            street(d, .86, p.parcel, p.parcelStroke, .48);
            street(d, .4, null, p.parcelInner, .36, [3, 4]);
            street(d, 0, p.canvas, p.parcelInner, .4);
            if (settings.names && d.w * s > 46 && d.name !== '.') {
                const [x, y] = project([d.x + d.w / 2, d.y + d.d / 2 + .45]);
                const tag = (secPrefix ? 'SEC.' + String(idx + 1).padStart(2, '0') + ' · ' : '') + d.name.toUpperCase();
                const tagHalf = tag.length * 3.4 + 6;
                if (x - tagHalf < 6 || x + tagHalf > W - 6)
                    return;
                if (ordered.some(b => Math.abs(b.roof[0] - x) < (b.w + b.d) * s * .44 + tagHalf &&
                    y + 14 > b.roof[1] - b.w * s * .34 && y < project([b.x, b.y])[1] + (b.w + b.d) * s * .30))
                    return;
                label(tag, x, y + 6, p.muted + (p.dark ? 'dd' : 'cc'), clamp(s * .52, 7.5, 9.8), 650);
            }
        });
        const allRoads = ambient.network.connectors.length ? [...plan.roads, ...ambient.network.connectors] : plan.roads;
        for (const r of allRoads) {
            const line = [project([r.x1, r.y1]), project([r.x2, r.y2])];
            const size = s * (r.major ? .95 : .62);
            path(line, null, r.major ? p.roadFillMajor : p.roadFillMinor, size);
            path(line, null, p.roadCenter, .5, [.47 * s, .32 * s]);
            for (const sign of [-1, 1]) {
                const a = Math.atan2(line[1][1] - line[0][1], line[1][0] - line[0][0]);
                path(line.map(([x, y]) => [x - sign * size * .5 * Math.sin(a), y + sign * size * .5 * Math.cos(a)]), null, p.roadCurb, .36);
            }
        }
        for (const pl of plan.plazas || []) {
            const radius = Math.min(pl.w, pl.d) * .43;
            const disk = (r, z) => Array.from({ length: 28 }, (_, i) => project([pl.x + r * Math.cos(i * Math.PI / 14), pl.y + r * Math.sin(i * Math.PI / 14), z]));
            path(disk(radius, 0), p.plazaOuter, p.plazaStroke, .5);
            path(disk(radius * .82, .12), p.plazaWater, p.plazaWaterStroke, .5);
            path(disk(radius * .54, .14), null, p.plazaWaterStroke, .35, [2.5, 3], true);
            path(disk(radius * .3, .17), p.plazaCore, p.plazaWaterStroke, .55);
            if (s > 8 && (svg || !settings.ambient)) {
                // 静态导出或关闭动态配景时，保留喷泉旁建筑比例配景人物。
                personAt(pl.x + radius * .95, pl.y + radius * .35, s);
                personAt(pl.x + radius * 1.08, pl.y + radius * .52, s);
                if (s > 12)
                    personAt(pl.x - radius * .88, pl.y - radius * .25, s);
            }
        }
        for (const b of ordered) {
            const [x, y] = project([b.x, b.y]);
            const r = (b.w + b.d) * s;
            if (x + r < 0 || x - r > W || y - r > H || y + r < 0)
                continue;
            street(b, .61, b === active ? p.lotActive : p.lotFill, p.parcelStroke, .44);
            street(b, .33, null, p.parcelInner, .36);
            street(b, .08, p.slabFill, b === active ? p.selectWarn : p.parcelInner, .44);
            if (s > 12) {
                for (const dir of [0, 1]) {
                    const length = dir ? b.d : b.w, other = (dir ? b.w : b.d) / 2 + .45;
                    const n = Math.ceil(length / .66);
                    for (let i = 0; i <= n; i++) {
                        const u = (i / n - .5) * length;
                        path([-other, other].map(v => project(dir ? [b.x + v, b.y + u] : [b.x + u, b.y + v])), null, p.parcelStroke, .38);
                    }
                }
            }
            const slab = corner(b, -.05 * b.w);
            path(slab.map(([u, v]) => project([u + .11, v + .15])), p.shadow);
            path(slab.map(project), p.slabFill, p.slabStroke, .56);
            const corners = corner(b, .6);
            if (b.files.length > 1) {
                for (const [u, v] of s > 8 && b.loc > 350 ? [corners[2], corners[b.loc % 2 ? 3 : 1]] : [corners[2]]) {
                    const trunk = project([u, v]), [tx, ty] = project([u, v, 1.18]);
                    const radius = clamp(.52 * s, 1.4, 18);
                    if (s > 11 && u < b.x) {
                        const peak = project([u, v, 1.62]), foot = project([u, v, .38]);
                        const tri = [[tx - .52 * radius, foot[1]], peak, [tx + .52 * radius, foot[1]]];
                        path([trunk, peak], null, p.treeTrunk, .6);
                        path(tri, p.treeFillA, p.treeStroke, .62);
                        path([tri[0], [tx + radius * .3, ty + .3 * radius], peak], null, p.treeStroke, .45);
                        continue;
                    }
                    // Soft architectural site-plan canopy circle with trunk & inner shadow arc.
                    const shadowPt = project([u + .16, v + .18]);
                    if (s > 6)
                        circle2d(shadowPt[0], shadowPt[1], radius * .85, p.shadow, null, 0);
                    path([trunk, [tx, ty - radius * .15]], null, p.treeTrunk, .58);
                    circle2d(tx, ty, radius, b.loc % 3 ? p.treeFillA : p.treeFillB, p.treeStroke, .48);
                    if (s > 6) {
                        path([[tx - radius * .55, ty + radius * .15], [tx, ty + radius * .55], [tx + radius * .5, ty - .15 * radius]], null, p.treeStroke, .36);
                    }
                }
            }
            if (s > 11 && b.files.length > 1 && (svg || !settings.ambient)) {
                personAt(b.x + .14 * b.w, b.y + b.d / 2 + .38, s);
            }
            if (s > 6) {
                for (const sign of [-1, 1]) {
                    const xx = b.x + sign * b.w / 2;
                    for (let k = -2; k <= 2; k++) {
                        const yy = b.y + b.d / 2 + .18;
                        path([[xx + k * .13, yy], [xx + k * .13, yy + .33]].map(project), null, p.parcelStroke, .5);
                    }
                }
            }
        }
    }
    let trails = [], idle, layer;
    function flows(time) {
        for (const { start, end, control, color, phase } of trails) {
            const t = (time / 4500 + phase) % 1;
            const at = k => start.map((v, i) => v * (1 - k) ** 2 + 2 * control[i] * k * (1 - k) + end[i] * k * k);
            const pt = at(t), r = clamp(.42 * s, 1.8, 4.6);
            for (let j = 0; j < 4; j++) {
                const a = Math.max(0, t - (j + 1) * .033), b = Math.max(0, t - j * .033);
                if (a === b)
                    continue;
                path([at(a), at((a + b) / 2), at(b)], null, color + ['92', '70', '4d', '30'][j], r);
            }
            const [x, y] = pt;
            const [u, v] = at(t + .001), d = Math.hypot(u - x, v - y);
            if (!d)
                continue;
            const dx = r * (u - x) / d, dy = r * (v - y) / d;
            path([[x - 1.5 * dx - dy, y - 1.5 * dy + dx], [x + 1.4 * dx, y + 1.4 * dy],
                [x - 1.5 * dx + dy, y - 1.5 * dy - dx]], color + 'e0');
        }
    }
    function connections(byId) {
        const p = pal();
        const mode = settings.links;
        trails = [];
        if (mode === 'none')
            return;
        const key = selected || hover?.id;
        const temporal = mode === 'time';
        const isOverview = !key && mode === 'selected';
        const visible = e => mode === 'all' || !key || e.from === key || e.to === key;
        const shown = b => b.id === selected ? { ...b, h: b.h * Math.max(1, Math.round(settings.cut * b.files.length)) / b.files.length } : b;
        // Cycle geometry is independent of bridge budgets and degree caps.
        if (key && mode === 'selected' && byId.get(key)?.cycle.length) {
            const cycles = [...new Set(towers.map(b => b.cycle).filter(c => c.length))];
            const incident = new Map();
            for (const e of data.links) {
                if (!visible(e) || !byId.get(e.from).cycle.includes(e.to))
                    continue;
                const other = e.from === key ? e.to : e.from;
                if (!incident.has(other) || incident.get(other).weight < e.weight)
                    incident.set(other, e);
            }
            for (const e of incident.values()) {
                const a = shown(byId.get(e.from)), b = shown(byId.get(e.to));
                const knot = cycleKnot(a, b, cycles.indexOf(a.cycle), e.weight, Math.max(a.metrics.knot, b.metrics.knot));
                const strandColor = p.dark ? '#f06454cc' : '#b34435c7';
                for (const strand of [knot.left, knot.right]) {
                    path(strand.map(project), null, strandColor, knot.width);
                }
                // Directional arrowheads along the red cycle arc (s1_L71.jpg).
                for (const idx of [14, 22]) {
                    const pt = project(knot.left[idx]), q = project(knot.left[idx + 2]);
                    const size = 4.6 / Math.max(.1, len(pt, q)), dx = (q[0] - pt[0]) * size, dy = (q[1] - pt[1]) * size;
                    path([[q[0] - dx - dy * .62, q[1] - dy + dx * .62], q, [q[0] - dx + dy * .62, q[1] - dy - dx * .62]], null, p.cycleDeep, knot.width);
                }
            }
            if (incident.size)
                return;
        }
        const links = (temporal ? data.temporal : mode === 'all' ? data.links : network.bridges).filter(visible);
        for (const [i, edge] of links.slice(0, 500).entries()) {
            const a = byId.get(edge.from), b = byId.get(edge.to);
            const cyclic = a.cycle.includes(edge.to);
            const stroke = temporal ? p.temporal : cyclic ? p.cycleDeep : mode === 'selected' ? p.copper : p.conduit;
            const bridge = viaduct(shown(a), shown(b), edge.index ?? i, edge.weight);
            const { steps, at, strokeWidth: width, halfWidth, normal } = bridge;
            const [start, control, end] = [bridge.start, bridge.control, bridge.end].map(project);
            if (len(start, end) < 3)
                continue;
            const sparse = isOverview || links.length > 45;
            if (!temporal && (isOverview && i < 14 || key && i < 24)) {
                trails.push({ start, end, control, color: (key ? edge.from === key : i % 2) ? p.copper : p.conduit, phase: i * .382 });
            }
            if (temporal || s * halfWidth < .7 || isOverview && s * halfWidth < 1.35) {
                path([start, control, end], null, stroke + (sparse ? '72' : 'c8'), sparse ? width * .82 : width, temporal ? [5, 4] : [], false, true);
                // Prominent directional chevron even in overview (L641_0.jpg).
                if (!temporal && len(start, end) > 24) {
                    const mid = project(at(.5)), ahead = project(at(.55));
                    const d2 = Math.max(.1, len(mid, ahead)), sz = sparse ? 4.2 : 5.2;
                    const dx = (ahead[0] - mid[0]) / d2 * sz, dy = (ahead[1] - mid[1]) / d2 * sz;
                    path([[mid[0] - dx - dy * .58, mid[1] - dy + dx * .58], [mid[0] + dx * .7, mid[1] + dy * .7], [mid[0] - dx + dy * .58, mid[1] - dy - dx * .58]], stroke + (sparse ? 'b8' : 'e0'));
                }
                continue;
            }
            const edgeLine = side => Array.from({ length: steps + 1 }, (_, j) => project(at(j / steps, side)));
            const left = edgeLine(-1), right = edgeLine(1);
            path([...left, ...right.slice().reverse()], stroke + (sparse ? '16' : '22'));
            for (const rail of [left, right])
                path(rail, null, stroke + (sparse ? '68' : 'e0'), width);
            for (let j = 2; j < steps; j += 2) {
                path([left[j], right[j]], null, stroke + (sparse ? '42' : '88'), width * .68);
                if (!sparse && j % 4 === 0) {
                    const pt = at(j / steps);
                    path([project(pt), project([pt[0], pt[1]])], null, stroke + '3c', width * .62, [3, 3]);
                }
            }
            path([start, control, end], null, stroke + (sparse ? '38' : '60'), width * .6, edge.edges?.every(e => e.type) ? [5, 4] : [], false, true);
            const [x, y, z] = at(.5), r = 2 * halfWidth;
            const head = (along, side) => project([x + r * (-normal[1] * along + normal[0] * side), y + r * (normal[0] * along + normal[1] * side), z]);
            path([head(-.5, -.65), head(1.38, 0), head(-.5, .65)], stroke + (sparse ? '96' : 'd8'));
        }
    }
    function draw() {
        const frameStart = performance.now();
        syncTrig();
        lastDash = '';
        const p = pal();
        if (!svg) {
            ctx.fillStyle = p.canvas;
            ctx.fillRect(0, 0, W, H);
        }
        if (!data)
            return;
        const ordered = towers.slice().sort((a, b) => depth(a) - depth(b));
        const byId = new Map(ordered.map(b => [b.id, b]));
        const active = byId.get(selected);
        for (const b of ordered) {
            const cut = b === active ? Math.max(1 / b.files.length, Math.round(settings.cut * b.files.length) / b.files.length) : 1;
            b.roof = project([b.x, b.y, b.h * cut]);
        }
        useGPU = false;
        if (!svg) {
            // Default 'auto' uses crisp depth-sorted 2D architectural painter matching CrommaCode's
            // RenderList; WebGL 2 remains selectable explicitly via settings.renderer === 'webgl'.
            if (settings.renderer === 'webgl') {
                try {
                    if (gpu === undefined)
                        gpu = surface(repaint);
                    if (gpu) {
                        const extent = ordered.reduce((n, b) => Math.max(n, Math.abs(depth(b)) + b.w + b.d + b.h), 1);
                        useGPU = gpu.start(W, H, dpr, extent, active ? .42 : 1);
                    }
                }
                catch (err) {
                    console.warn('WebGL 2', err);
                    gpu = null;
                }
            }
            const engine = useGPU ? 'WebGL 2' : 'Painter 2D';
            if (backend !== engine)
                handlers.backend?.(backend = engine);
        }
        const nowStep = frameStart;
        if (!svg && settings.ambient && !reducedMotion()) {
            const dtSec = ambientLastMs ? Math.min(.12, Math.max(0, (nowStep - ambientLastMs) / 1000)) : .016;
            ambientLastMs = nowStep;
            ambient.step(dtSec);
        }
        else if (!svg) {
            ambientLastMs = nowStep;
        }
        const drawConduits = () => {
            if (settings.links !== 'selected')
                return;
            const key = selected || hover?.id;
            const depthLabels = [];
            for (const e of network.conduits) {
                if (key && key !== e.from && key !== e.to)
                    continue;
                const { points, strokeWidth } = conduit(byId.get(e.from), byId.get(e.to), e.index, e.weight);
                const color = key ? p.conduit + 'a8' : p.conduit + '3c';
                path(points.map(project), null, color, strokeWidth, [5, 4]);
                if (s > 6)
                    for (const [x, y, z] of [points[1], points[4]]) {
                        path([[x - .28, y, z], [x, y + .28, z], [x + .28, y, z], [x, y - .28, z]].map(project), null, color, strokeWidth, [], true);
                    }
                // Underground conduit elevation callouts (-3.8m).
                if (s > 9 && depthLabels.length < 8) {
                    const mid = project(points[2]);
                    if (mid[0] > 40 && mid[0] < W - 40 && mid[1] > 50 && mid[1] < H - 60 &&
                        !depthLabels.some(([lx, ly]) => Math.hypot(lx - mid[0], ly - mid[1]) < 70)) {
                        depthLabels.push(mid);
                        label(points[1][2].toFixed(1) + 'm', mid[0], mid[1] - 8, p.conduit + 'aa', 8.5, 500, 'center', null);
                    }
                }
            }
        };
        const poseSig = [cx.toFixed(2), cy.toFixed(2), s.toFixed(4), angle.toFixed(4), tilt.toFixed(4), W, H, dpr, dataVersion].join('|');
        const hasGrowth = ghosts.length > 0 || towers.some(b => b.changed);
        const gKey = poseSig + '|' + settings.theme + '|' + (selected || '') + '|' + (hover?.id || '') + '|' + settings.cut + '|' + settings.links + '|' + (settings.names ? 1 : 0) + '|' + (settings.ambient ? 1 : 0);
        if (!svg && !hasGrowth) {
            if (!groundCache) {
                const l = makeLayer();
                if (l)
                    groundCache = { canvas: l.canvas, ctx: l.ctx, key: '' };
            }
            if (groundCache) {
                if (groundCache.key !== gKey) {
                    prepLayer(groundCache, W, H, dpr);
                    const prevCtx = ctx, prevDash = lastDash;
                    try {
                        ctx = groundCache.ctx;
                        lastDash = '';
                        ground(ordered, active);
                        drawConduits();
                    }
                    finally {
                        ctx = prevCtx;
                        lastDash = prevDash;
                    }
                    groundCache.key = gKey;
                }
                ctx.drawImage(groundCache.canvas, 0, 0, W, H);
            }
            else {
                ground(ordered, active);
                drawConduits();
            }
        }
        else {
            ground(ordered, active);
            drawConduits();
        }
        if (!svg && settings.ambient && ambient.aircraft.length) {
            for (const craft of ambient.aircraft)
                drawAircraftShadow(craft);
        }
        // Render shrinking/fading removed buildings during Git history transitions (single pass).
        if (!svg && ghosts.length) {
            const sortedGhosts = ghosts.slice().sort((a, b) => depth(a) - depth(b));
            for (const g of sortedGhosts) {
                const ga = clamp((g.alpha ?? 1) * (active ? .45 : .72), 0, 1);
                if (ga <= .02)
                    continue;
                ctx.save();
                ctx.globalAlpha = ga;
                structure(g, false, ga, false);
                const baseRing = corner(g, .16).map(project);
                path(baseRing, null, p.cycle + '88', .8, [3, 3], true);
                ctx.restore();
            }
            ctx.globalAlpha = 1;
        }
        // 将动态行人与道路汽车统一按深度穿插进楼体绘制队列，实现真实的楼前经过/楼后遮挡与建筑门面进出。
        const actorDepth = (item) => {
            const baseD = depth(item);
            if (item.portal && item.phase !== 'travel') {
                const faceFacing = item.portal.outX * sinA + item.portal.outY * cosA;
                const bDepth = item.portal.bx * sinA + item.portal.by * cosA;
                return faceFacing > 0 ? Math.max(baseD, bDepth + .002) : Math.min(baseD, bDepth - .002);
            }
            return baseD;
        };
        const streetActors = [];
        if (!svg && settings.ambient) {
            if (s > 3.6)
                for (const ped of ambient.pedestrians)
                    streetActors.push({ kind: 'ped', d: actorDepth(ped), item: ped });
            if (s > 2.2)
                for (const veh of ambient.vehicles)
                    streetActors.push({ kind: 'veh', d: actorDepth(veh), item: veh });
            streetActors.sort((a, b) => a.d - b.d);
        }
        let actorIdx = 0;
        const drawActor = (a) => {
            if (a.kind === 'ped')
                drawPedestrian(a.item, s);
            else
                drawVehicle(a.item);
        };
        const curPickKey = poseSig + '|' + (selected || '') + '|' + settings.cut;
        const recordPick = !svg && (curPickKey !== pickedKey || hasGrowth);
        if (recordPick)
            buildingPicked = [];
        for (const b of ordered) {
            const bd = depth(b);
            while (actorIdx < streetActors.length && streetActors[actorIdx].d < bd) {
                drawActor(streetActors[actorIdx++]);
            }
            if (b === active)
                continue;
            const [x, y] = b.roof, r = (b.w + b.d) * s;
            if (x + r < 0 || x - r > W || y - r > H || y + r + b.h * s < 0)
                continue;
            let opacity = 1;
            if (active) {
                opacity = b.h >= 20 ? .58 : b.h >= 10 && family(b.language) === 'bauhaus' ? .52 : .42;
                if (svg)
                    svg.push('<g opacity="' + opacity.toFixed(2).replace(/^0/, '') + '">');
                else if (useGPU)
                    gpu.opacity(opacity);
                else
                    ctx.globalAlpha = opacity;
            }
            structure(b, false, opacity, recordPick);
            if (active && svg)
                svg.push('</g>');
        }
        while (actorIdx < streetActors.length) {
            drawActor(streetActors[actorIdx++]);
        }
        if (active) {
            if (!svg)
                ctx.globalAlpha = 1;
            if (useGPU)
                gpu.focus();
            structure(active, true, 1, recordPick);
        }
        if (recordPick)
            pickedKey = curPickKey;
        if (useGPU)
            gpu.finish(ctx, W, H);
        if (!svg)
            ctx.globalAlpha = 1;
        const drawStaticOverlay = (collectPicked) => {
            const hovered = hover && hover.id !== selected && byId.get(hover.id);
            if (hovered)
                hoverOutline(hovered);
            if (active)
                selection(active);
            connections(byId);
            // Prominent concentric red CycleHubMarker nestled above selected cyclic building (s1_L71.jpg).
            let activeHubY = null;
            if (active && active.cycle.length && settings.links !== 'none') {
                const [rx, ry] = active.roof;
                const hubY = ry - (active.w + active.d) * s * .035 - 6;
                if (hubY > 48) {
                    cycleHub(rx, hubY, active.cycle.length, true);
                    activeHubY = hubY;
                }
            }
            if (settings.names && !active) {
                const leaders = ordered.filter(b => b.roof[0] > 0 && b.roof[0] < W && b.roof[1] > 58 && b.roof[1] < H)
                    .sort((a, b) => b.rank - a.rank || b.h - a.h).slice(0, 3)
                    .sort((a, b) => b.cycle.length - a.cycle.length || b.loc - a.loc);
                const top = Math.min(...leaders.map(b => b.roof[1]));
                const marked = new Set();
                if (settings.links !== 'none')
                    for (const b of leaders) {
                        if (!b.cycle.length || marked.has(b.cycle))
                            continue;
                        marked.add(b.cycle);
                        const members = b.cycle.map(id => byId.get(id)).filter(Boolean);
                        if (!members.length)
                            continue;
                        const x = members.reduce((a, t) => a + t.roof[0], 0) / members.length;
                        const y = Math.min(...members.map(t => t.roof[1])) - 14;
                        if (y > 58)
                            cycleHub(x, y, members.length, false);
                    }
                leaders.forEach((b, i) => {
                    const [x, y] = b.roof;
                    const parts = (b.path || b.id).split('/').filter(pt => !/^(services|packages|apps|src|features|sources|libsrc)$/i.test(pt));
                    const name = b.name === '.' ? handlers.name() : parts.slice(-2).join('/') || b.name;
                    const title = name + (b.split ? ' · ' + b.language : '');
                    const w = Math.min(W * .45, (ctx.measureText ? (ctx.font = '700 10px system-ui', ctx.measureText(title).width) : title.length * 6) * .5 + 5);
                    const u = clamp(x, w + 4, W - w - 4), v = Math.max(64, top - 82) + i * 22;
                    if (v > y - 7)
                        return;
                    path([[x, y], [x, v], [u - w, v], [u + w, v]], null, p.line + 'bb', .58);
                    diamond(x, y, 2.5, p.selectWarn);
                    label(title, u, v - 7, p.ink, 10, 700);
                });
            }
            const focusTarget = active || hovered;
            if (focusTarget) {
                const b = focusTarget, [x, y] = b.roof, n = b.files.length;
                const name = b.name === '.' ? handlers.name() : b.name;
                const title = name + ' · ' + b.score.grade + ' ' + b.score.aai + ' · ' + n + 'F';
                const clearance = clamp((b.h / Math.hypot(b.w, b.d) - 1.65) * 18, 0, 26);
                const anchorY = activeHubY !== null && b === active ? Math.min(y - (b.w + b.d) * s * .139, activeHubY - 24) : y - (b.w + b.d) * s * .139;
                const top = Math.max(48, Math.min(y - (b.w + b.d) * s * .139 - 27 - clearance, anchorY - 20));
                const left = clamp(x + 36, 12, Math.max(16, W - title.length * 7 - 16));
                path([[x, anchorY], [left - 17, top], [left - 5, top]], null, tone(b), .9);
                badge(title, left, top, tone(b), 750);
                if (!active && b.cycle.length && settings.links !== 'none')
                    label('CYC ×' + b.cycle.length, left, top - 16, p.cycleDeep, 9, 650, 'left');
            }
            const occupied = [];
            const candidates = active ? [active] : settings.names ? ordered.filter(b => b.h * s > 210 && b.w * s > 60 && b.roof[0] > 0 && b.roof[0] < W && b.roof[1] < H - 100)
                .sort((a, b) => b.h - a.h).slice(0, 4) : [];
            for (const b of candidates) {
                const n = b.files.length;
                if (s * b.h > 85) {
                    const count = Math.max(1, Math.round(n * (active ? settings.cut : 1))), height = s * b.h * cosT / n;
                    const ends = corner(b).map(project).sort((a, b) => a[0] - b[0]);
                    const right = W - ends[3][0] > 175 || ends[0][0] < 170;
                    const [u] = right ? ends[3] : ends[0], dir = right ? 1 : -1;
                    const anchor = u + dir * 34;
                    const limit = clamp(Math.ceil(height * count / 80), 1, 6);
                    const rows = fileOrder(b.files.slice(0, count)).slice(0, limit);
                    rows.forEach(({ file, i }, index) => {
                        const center = project([b.x, b.y, .45 * b.h * count / n]);
                        const row = center[1] + height * count * 1.015 * (index - (rows.length - 1) / 2) / (rows.length + 1) - (index === 0 && rows.length > 1 ? 6 : 0);
                        if (row < 0 || row > H)
                            return;
                        const text = file.path.split('/').pop() + ' · ' + file.loc + 'L';
                        const width = (ctx.measureText ? (ctx.font = '500 9.3px system-ui, sans-serif', ctx.measureText(text).width) : text.length * 6.1) + 10;
                        const x0 = right ? anchor - 5 : anchor - width + 5;
                        if (!active && (x0 < 0 || x0 + width > W || row < 60 || row > H - 82 ||
                            occupied.some(([l, r, y]) => x0 < r + 6 && x0 + width > l - 6 && Math.abs(row - y) < 21)))
                            return;
                        occupied.push([x0, x0 + width, row]);
                        const box = [[x0, row - 9], [x0 + width, row - 9], [x0 + width, row + 9], [x0, row + 9]];
                        const pin = u - dir * 21;
                        path([[center[0] + dir * 24, row + 4], [pin, row]], null, p.muted + '99', .54, [3, 3]);
                        path([[pin, row], [anchor - dir * 5, row]], null, p.line + 'b8', .61);
                        diamond(pin, row, 2.75, p.muted + 'b0');
                        badge(text, anchor, row, hover?.floor === i && hover.id === b.id ? p.selectWarn : p.ink, 500, right);
                        if (!svg)
                            collectPicked.push({ id: b.id, floor: i, ps: box, file: file.path });
                    });
                }
            }
        };
        const oKey = gKey + '|' + (hover?.floor ?? '');
        if (!svg && !hasGrowth) {
            if (!overlayCache) {
                const l = makeLayer();
                if (l)
                    overlayCache = { canvas: l.canvas, ctx: l.ctx, key: '', trails: [], picked: [] };
            }
            if (overlayCache) {
                if (overlayCache.key !== oKey) {
                    prepLayer(overlayCache, W, H, dpr);
                    const oPicked = [];
                    const prevCtx = ctx, prevDash = lastDash;
                    try {
                        ctx = overlayCache.ctx;
                        lastDash = '';
                        drawStaticOverlay(oPicked);
                    }
                    finally {
                        ctx = prevCtx;
                        lastDash = prevDash;
                    }
                    overlayCache.key = oKey;
                    overlayCache.trails = trails;
                    overlayCache.picked = oPicked;
                }
                else {
                    trails = overlayCache.trails;
                }
                ctx.drawImage(overlayCache.canvas, 0, 0, W, H);
                picked = overlayCache.picked.length ? buildingPicked.concat(overlayCache.picked) : buildingPicked;
            }
            else {
                const oPicked = [];
                drawStaticOverlay(oPicked);
                picked = oPicked.length ? buildingPicked.concat(oPicked) : buildingPicked;
            }
        }
        else {
            const oPicked = [];
            drawStaticOverlay(oPicked);
            if (!svg)
                picked = oPicked.length ? buildingPicked.concat(oPicked) : buildingPicked;
        }
        if (!svg && settings.ambient && ambient.aircraft.length) {
            for (const craft of ambient.aircraft)
                drawAircraftSky(craft);
        }
        if (svg) {
            flows(0);
            return;
        }
        clearTimeout(idle);
        handlers.zoom?.(zoomPercent(s, base), angle);
        const nowMs = performance.now();
        while (pulses.length && nowMs - pulses[0].t > 8000)
            pulses.shift();
        let hasLiveAnim = false;
        // Git birth/growth/diff shimmer overlays (scaffolding + isometric ground wave + rising scan band).
        for (const [bid, m] of growthMarks) {
            const age = nowMs - m.t;
            if (age > m.dur) {
                growthMarks.delete(bid);
                continue;
            }
            const b = byId.get(bid);
            if (!b)
                continue;
            hasLiveAnim = true;
            const u = clamp(age / m.dur, 0, 1), fade = 1 - u;
            const rx = b.w * .62 + u * Math.max(b.w, b.d) * .55, ry = b.d * .62 + u * Math.max(b.w, b.d) * .55;
            ctx.save();
            if (m.kind === 'birth') {
                const c = p.vfx.read;
                ctx.globalAlpha = fade * .85;
                path(isoRing(b.x, b.y, 0, rx, ry), null, c, 1.35, [], true);
                const scafB = corner(b, .12, 0).map(project), scafT = corner(b, .12, b.targetH).map(project);
                for (let i = 0; i < 4; i++)
                    path([scafB[i], scafT[i]], null, c + '88', .7, [2.5, 2.5]);
                path(scafT, null, c + '99', .75, [3, 3], true);
                if (fade > .15)
                    badge('+NEW', b.roof[0] + 6, b.roof[1] - 12, c, 700, true);
            }
            else if (m.kind === 'grow') {
                const c = p.vfx.write;
                ctx.globalAlpha = fade * .75;
                const scanZ = m.fromH + (m.targetH - m.fromH) * u;
                path(corner(b, .05, scanZ).map(project), c + '24', c, 1.1, [], true);
                path(isoRing(b.x, b.y, 0, rx * .85, ry * .85), null, c + '99', .95, [3, 2], true);
            }
            else if (m.kind === 'shrink') {
                const c = p.cycle;
                ctx.globalAlpha = fade * .6;
                path(corner(b, .08, b.h).map(project), null, c, 1, [3, 3], true);
            }
            else if (m.kind === 'diff') {
                const added = b.files.some(f => f.status === 'A');
                const c = added ? p.vfx.read : p.vfx.write;
                ctx.globalAlpha = fade * .55;
                path(corner(b, .15, 0).map(project), c + '1e', c, 1.05, [], true);
            }
            ctx.restore();
        }
        // Decaying building activity ground halo + stacked hit intensity (BuildingActivity).
        for (const [bid, entry] of activityGlow) {
            const age = nowMs - entry.t;
            if (age > 9000) {
                activityGlow.delete(bid);
                continue;
            }
            const b = byId.get(bid);
            if (b) {
                hasLiveAnim = true;
                const fade = 1 - age / 9000;
                const glowColor = p.vfx[entry.kind] || p.vfx.read;
                const boost = Math.min(1.5, 1 + (entry.hits - 1) * .18);
                ctx.save();
                ctx.globalAlpha = fade * .58 * Math.min(1, boost * .75);
                path(corner(b, .18).map(project), glowColor + '24', glowColor, 1.05 * boost, [], true);
                if (entry.hits > 1)
                    path(isoRing(b.x, b.y, 0, b.w * .68, b.d * .68), null, glowColor + '88', .8, [3, 3], true);
                ctx.restore();
            }
        }
        // Multi-agent kinetic trajectory paths + 3D isometric tool VFX (compile_live_vfx / compile_kinetic_vfx).
        const byAgent = new Map();
        for (const pulse of pulses) {
            const age = nowMs - pulse.t;
            if (age > pulse.life)
                continue;
            const b = byId.get(pulse.id);
            if (!b)
                continue;
            hasLiveAnim = true;
            const [x, y] = b.roof, k = (age % 1100) / 1100, fade = Math.max(0, 1 - age / pulse.life);
            const color = p.vfx[pulse.kind] || p.vfx.read;
            const agentKey = pulse.agent || 'default';
            const prev = byAgent.get(agentKey);
            if (prev && (prev[0] !== x || prev[1] !== y)) {
                const ctrl = [(prev[0] + x) / 2, Math.min(prev[1], y) - 42];
                ctx.save();
                ctx.globalAlpha = Math.max(.35, fade);
                path([prev, ctrl, [x, y]], null, color + 'a8', 1.45, [4, 3], false, true);
                const dx = x - ctrl[0], dy = y - ctrl[1], dl = Math.max(.1, Math.hypot(dx, dy));
                const ux = dx / dl * 5, uy = dy / dl * 5;
                path([[x - ux - uy * .55, y - uy + ux * .55], [x, y], [x - ux + uy * .55, y - uy - ux * .55]], color + 'dc');
                // Kinetic data packet comet traveling along the multi-agent arc.
                const pk = (age / 680) % 1;
                const at = u => [
                    prev[0] * (1 - u) ** 2 + 2 * ctrl[0] * u * (1 - u) + x * u * u,
                    prev[1] * (1 - u) ** 2 + 2 * ctrl[1] * u * (1 - u) + y * u * u
                ];
                for (let j = 0; j < 4; j++) {
                    const a = Math.max(0, pk - (j + 1) * .05), cPt = Math.max(0, pk - j * .05);
                    if (a < cPt)
                        path([at(a), at((a + cPt) / 2), at(cPt)], null, color + ['ee', 'b4', '78', '40'][j], 3.1 - j * .55);
                }
                const head = at(pk);
                circle2d(head[0], head[1], 2.4, color, null, 0);
                ctx.restore();
            }
            byAgent.set(agentKey, [x, y]);
            const rx = b.w * .62 + k * Math.max(b.w, b.d) * .65, ry = b.d * .62 + k * Math.max(b.w, b.d) * .65;
            ctx.save();
            if (pulse.kind === 'read') {
                // 3D horizontal scanning slice sweeping smoothly across building height + teal beam + ground isoRing.
                const scanZ = b.h * (.5 + .48 * Math.cos(age / 240));
                ctx.globalAlpha = fade * .82;
                path(corner(b, .06, scanZ).map(project), color + '26', color, 1.25, [], true);
                ctx.globalAlpha = fade * .45;
                path([[x, y], [x, Math.max(18, y - 48)]], null, color, 2.1, [3, 3]);
                ctx.globalAlpha = (1 - k) * fade * .9;
                path(isoRing(b.x, b.y, 0, rx, ry), null, color, 1.4, [], true);
            }
            else if (pulse.kind === 'edit' || pulse.kind === 'write') {
                // Roof wireframe flash + corner scaffold posts + rising data sparks + double ground isoRing.
                ctx.globalAlpha = fade * .78;
                path(corner(b, .04, b.h).map(project), color + '2c', color, 1.45, [], true);
                const sb = corner(b, .08, 0).map(project), st = corner(b, .08, b.h).map(project);
                ctx.globalAlpha = fade * .42;
                for (let i = 0; i < 4; i++)
                    path([sb[i], st[i]], null, color, .8, [2.5, 2.5]);
                // 3 rising sparks floating upward from roof.
                for (let i = 0; i < 3; i++) {
                    const sp = ((age / 700) + i * .33) % 1;
                    const sx = x + (i - 1) * 9 * Math.sin(sp * Math.PI), sy = y - 6 - sp * 34;
                    ctx.globalAlpha = (1 - sp) * fade * .95;
                    circle2d(sx, sy, 1.9 - sp * .8, color, null, 0);
                }
                ctx.globalAlpha = (1 - k) * fade * .9;
                path(isoRing(b.x, b.y, 0, rx, ry), null, color, 1.6, [], true);
                const k2 = (k + .5) % 1;
                ctx.globalAlpha = (1 - k2) * fade * .6;
                path(isoRing(b.x, b.y, 0, b.w * .55 + k2 * Math.max(b.w, b.d) * .55, b.d * .55 + k2 * Math.max(b.w, b.d) * .55), null, color, 1, [], true);
            }
            else if (pulse.kind === 'search') {
                // True 3D isometric rotating radar pie-wedge at mid-elevation + dashed perimeter ring.
                const a0 = (age / 240) % (Math.PI * 2), rad = Math.max(b.w, b.d) * .82, rz = b.h * .55;
                const center3 = project([b.x, b.y, rz]);
                const wedge = [center3];
                for (let i = 0; i <= 8; i++) {
                    const ang = a0 + i * Math.PI * .65 / 8;
                    wedge.push(project([b.x + rad * Math.cos(ang), b.y + rad * Math.sin(ang), rz]));
                }
                ctx.globalAlpha = fade * .78;
                path(wedge, color + '28', color, 1.3, [], true);
                ctx.globalAlpha = fade * .48;
                path(isoRing(b.x, b.y, rz, rad, rad), null, color, .95, [3, 4], true);
            }
            else if (pulse.kind === 'command') {
                // Expanding 3D ground isometric diamond shockwave + vertical energy burst pillar.
                const dr = Math.max(b.w, b.d) * (.65 + k * .95);
                const dia = [[b.x - dr, b.y, 0], [b.x, b.y - dr, 0], [b.x + dr, b.y, 0], [b.x, b.y + dr, 0]].map(project);
                ctx.globalAlpha = (1 - k) * fade * .92;
                path(dia, color + '20', color, 1.75, [], true);
                ctx.globalAlpha = fade * .55;
                path([project([b.x, b.y, 0]), [x, Math.max(16, y - 54)]], null, color, 2.4, [4, 3]);
            }
            else {
                // Agent crimson double orbital rings + 3D roof crosshair beacon + orbiting dot.
                ctx.globalAlpha = (1 - k) * fade * .92;
                path(isoRing(b.x, b.y, b.h, rx * .8, ry * .8), null, color, 1.65, [], true);
                ctx.globalAlpha = fade * .82;
                path([[x - 10, y], [x + 10, y]], null, color, 1.2);
                path([[x, y - 10], [x, y + 10]], null, color, 1.2);
                const orb = project([b.x + b.w * .65 * Math.cos(age / 180), b.y + b.d * .65 * Math.sin(age / 180), b.h]);
                circle2d(orb[0], orb[1], 2.4, color, null, 0);
            }
            ctx.restore();
            const hits = activityGlow.get(pulse.id)?.hits || 1;
            const baseTag = ({ read: '[READ]', edit: '[WRITE ^]', write: '[WRITE ^]', search: '[SEARCH]', command: '[CMD]', agent: '[AGENT]' })[pulse.kind] || pulse.action;
            const tag = hits > 1 ? `${baseTag} ×${hits}` : baseTag;
            badge(tag, x + 6, y - 14, color, 700, true);
        }
        if (settings.loupe && mouse) {
            const [x, y] = mouse, r = 92;
            ctx.save();
            ctx.beginPath();
            ctx.arc(x, y, r, 0, 2 * Math.PI);
            ctx.clip();
            ctx.drawImage(canvas, (x - r / 2) * dpr, (y - r / 2) * dpr, r * dpr, r * dpr, x - r, y - r, 2 * r, 2 * r);
            ctx.strokeStyle = p.selectWarn + '88';
            ctx.lineWidth = .8;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(x - r, y);
            ctx.lineTo(x + r, y);
            ctx.moveTo(x, y - r);
            ctx.lineTo(x, y + r);
            ctx.stroke();
            ctx.restore();
            ctx.save();
            ctx.beginPath();
            ctx.arc(x, y, r, 0, 2 * Math.PI);
            ctx.strokeStyle = p.ink;
            ctx.lineWidth = 2.4;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(x, y, r - 4, 0, 2 * Math.PI);
            ctx.strokeStyle = p.selectWarn + 'b0';
            ctx.lineWidth = .8;
            ctx.stroke();
            ctx.restore();
            badge('2.0×', x - 14, y - r - 8, p.ink, 700, true);
            if (settings.zMode)
                badge('Enter 飞入 · 松开退出', x - 52, y + r + 12, p.selectWarn, 650, true);
        }
        // 自适应帧率调度：实时动效/生长时 60fps；常态配景根据实际单帧耗时动态调节间隔，保证低配机永不卡顿。
        const cost = performance.now() - frameStart;
        frameCostMs = frameCostMs * .82 + cost * .18;
        if (hasLiveAnim || ghosts.length) {
            if (trails.length && !settings.loupe)
                flows(nowMs);
            if (!reducedMotion() && !(typeof document !== 'undefined' && document.hidden))
                repaint();
        }
        else if (settings.ambient && !reducedMotion() && towers.length) {
            if (trails.length && !settings.loupe)
                flows(nowMs);
            const hidden = typeof document !== 'undefined' && document.hidden;
            const ambientInterval = hidden ? 500 : frameCostMs > 14 ? Math.min(90, Math.round(frameCostMs * 2.8)) : 36;
            idle = setTimeout(() => { if (!frame && typeof requestAnimationFrame === 'function')
                repaint(); }, ambientInterval);
            idle?.unref?.();
        }
        else if (trails.length && !settings.loupe && !reducedMotion()) {
            layer ??= document.createElement('canvas');
            if (layer.width !== canvas.width || layer.height !== canvas.height) {
                layer.width = canvas.width;
                layer.height = canvas.height;
            }
            layer.getContext('2d').drawImage(canvas, 0, 0);
            const tick = () => {
                if (frame)
                    return;
                if (!document.hidden) {
                    ctx.drawImage(layer, 0, 0, W, H);
                    flows(performance.now());
                }
                idle = setTimeout(tick, document.hidden ? 500 : 50);
            };
            tick();
        }
    }
    function vector() {
        svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" stroke-linejoin="round"><rect width="100%" height="100%" fill="' + pal().canvas + '"/>'];
        const previous = trails;
        try {
            draw();
            return svg.join('') + '</svg>';
        }
        finally {
            svg = null;
            trails = previous;
        }
    }
    function hit(x, y) {
        let best, bestDepth = -Infinity;
        for (let i = picked.length - 1; i >= 0; i--) {
            const h = picked[i];
            if (best && best.id === selected && h.id !== selected)
                break;
            if (!contains(x, y, h.ps))
                continue;
            if (h.file || h.ps[0].length === 2)
                return h;
            const d = depthAt(h.ps, x, y);
            if (d > bestDepth) {
                best = h;
                bestDepth = d;
            }
        }
        return best;
    }
    let drag, lastPinch;
    const touches = new Map();
    canvas.oncontextmenu = e => e.preventDefault();
    canvas.onpointerdown = e => {
        animation++;
        canvas.setPointerCapture(e.pointerId);
        touches.set(e.pointerId, [e.clientX, e.clientY]);
        const primary = e.button === 0 && !e.shiftKey && !settings.space;
        drag = { x: e.clientX, y: e.clientY, started: false, primary, orbit: primary && e.pointerType !== 'touch',
            velocity: { x: 0, y: 0 }, time: performance.now() };
        if (touches.size === 2) {
            const [a, b] = [...touches.values()];
            lastPinch = len(a, b);
            drag.started = true;
        }
        handlers.tip?.();
    };
    canvas.onpointermove = e => {
        const x = e.clientX, y = e.clientY;
        mouse = [x, y];
        if (drag) {
            touches.set(e.pointerId, mouse);
            if (touches.size === 2) {
                const [a, b] = touches.values(), d = len(a, b);
                if (lastPinch)
                    zoom(d / lastPinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
                lastPinch = d;
                return;
            }
            const dx = x - drag.x, dy = y - drag.y;
            if (!drag.started && Math.hypot(dx, dy) < 4)
                return;
            if (!drag.started)
                hover = null;
            const now = performance.now(), dt = Math.max(1, now - drag.time);
            drag.vx = dx / dt;
            drag.vy = dy / dt;
            drag.time = now;
            drag.started = true;
            drag.x = x;
            drag.y = y;
            if (drag.orbit) {
                drag.pivot ??= orbitPivot();
                drag.free = e.altKey;
                turn(drag.pivot, ...orbitStep(angle, dx, dy, dt / 1000, drag.velocity, drag.free));
            }
            else {
                cx += dx;
                cy += dy;
                repaint();
            }
            return;
        }
        const h = hit(x, y);
        if (h?.id !== hover?.id || h?.floor !== hover?.floor || settings.loupe) {
            hover = h;
            repaint();
        }
        canvas.style.cursor = h ? 'pointer' : 'grab';
        const b = h && towers.find(b => b.id === h.id);
        handlers.tip?.(b?.files[h?.floor], x, y);
    };
    canvas.onpointerup = e => {
        touches.delete(e.pointerId);
        if (!drag)
            return;
        if (touches.size) {
            [drag.x, drag.y] = touches.values().next().value;
            return;
        }
        if (!drag.started && drag.primary) {
            const h = hit(e.clientX, e.clientY);
            if (h?.file)
                handlers.file(h.file);
            else if (h && h.id === selected && e.altKey)
                handlers.file(towers.find(b => b.id === h.id).files[h.floor].path);
            else
                handlers.select(h?.id || null, !!h);
        }
        else if (drag.started && drag.orbit && drag.pivot) {
            coast(drag);
        }
        else if (drag.started && !drag.orbit && !reducedMotion() && performance.now() - drag.time < 60 && Math.hypot(drag.vx, drag.vy) > .3) {
            const { vx, vy } = drag;
            travel(cx + clamp(vx * 95, -270, 270), cy + clamp(vy * 95, -270, 270), s);
        }
        drag = null;
    };
    canvas.onpointercancel = () => { touches.clear(); drag = null; };
    canvas.ondblclick = e => { const h = hit(e.clientX, e.clientY); if (h)
        focus(h.id);
    else
        fit(); };
    canvas.onpointerleave = () => { hover = null; mouse = null; handlers.tip?.(); repaint(); };
    canvas.addEventListener('wheel', e => {
        e.preventDefault();
        handlers.tip?.();
        if (e.shiftKey)
            rotate((e.deltaX || e.deltaY) * .005);
        else
            zoom(Math.exp(-clamp(e.deltaY, -110, 110) * (e.ctrlKey ? .012 : .002)), e.clientX, e.clientY);
    }, { passive: false });
    new ResizeObserver(resize).observe(canvas);
    resize();
    return { set, zoom, rotate, fit, focus, vector, pose, goTo, tourStops, zoomHere, inFrame,
        home() { manualTilt = false; fit(true, yaw); },
        frameGroup(ids) {
            const group = towers.filter(b => ids.includes(b.id));
            if (group.length)
                goTo({ ...fitPose(angle, tilt, group, true), manualTilt });
        },
        cancel() { animation++; },
        pan(dx, dy) { animation++; cx += dx; cy += dy; repaint(); },
        choose(id) { selected = id; repaint(); }, configure(options) { Object.assign(settings, options); repaint(); },
        timelineState(state = {}) {
            if (typeof state.playing === 'boolean')
                ambient.setTimelinePlaying(state.playing);
            if (typeof state.scrubDelta === 'number' && state.scrubDelta !== 0)
                ambient.onTimelineScrub(state.scrubDelta);
            if (settings.ambient)
                repaint();
        },
        ambientInfo() { return { pedestrians: ambient.pedestrians.length, vehicles: ambient.vehicles.length, aircraft: ambient.aircraft.map(c => ({ kind: c.kind, z: c.z, alpha: c.alpha })) }; },
        clearEvents() { pulses.length = 0; activityGlow.clear(); repaint(); },
        event(e) {
            const id = activityTarget(data, e.path);
            if (!id)
                return;
            if (pulses.length === 14)
                pulses.shift();
            const now = performance.now();
            const prevGlow = activityGlow.get(id);
            const hits = prevGlow && now - prevGlow.t < 9000 ? prevGlow.hits + 1 : 1;
            activityGlow.set(id, { kind: e.kind || 'read', t: now, hits });
            pulses.push({ ...e, id, life: ['read', 'search'].includes(e.kind) ? 8000 : 4200, t: now });
            repaint();
            return id;
        } };
}
