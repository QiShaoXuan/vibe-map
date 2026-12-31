// 城市等轴测主视口协调器：相机飞行、离屏缓存、拾取、SVG 导出与帧率调度。
import { activityTarget } from "../shared/target.js";
import { depthAt, surface } from "./renderer.js";
import { routes } from "../city/viaduct.js";
import { flight, framing, zoomPercent, zoomPitch, releaseOrbit, coastOrbit, wrapAngle } from "./camera.js";
import { family } from "../city/architecture.js";
import { layout, heightFor, measure } from "../city/layout.js";
import { resolvePalette } from "../city/palette.js";
import { createAmbientWorld } from "../city/ambient.js";
import { clamp, contains, corner, escapeSvg } from "./view-types.js";
import { collectStreetActors, drawAircraftShadow, drawAircraftSky, drawPedestrian, drawVehicle } from "./view-ambient.js";
import { drawActivityGlow, drawFlows, drawGrowthMarks, drawLoupe, drawPulses } from "./view-vfx.js";
import { drawConduits, drawGround, drawStaticOverlay } from "./view-scene.js";
import { renderStructure } from "./view-building.js";
import { bindCanvasInput, computeFitPose, computeTourStops } from "./view-input.js";
const yaw = Math.PI / 4, pitch = Math.atan(Math.SQRT1_2);
const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function createSurface(mainCtx, getTheme) {
    let lastDash = '';
    const rt = {
        ctx: mainCtx, W: 0, H: 0, dpr: 1, s: 1, angle: yaw, tilt: pitch,
        cosA: Math.cos(yaw), sinA: Math.sin(yaw), sinT: Math.sin(pitch), cosT: Math.cos(pitch),
        svg: null,
        pal: () => resolvePalette(getTheme()),
        project: ([x, y, z = 0]) => [0, 0],
        viewDepth: ([x, y, z = 0]) => (x * rt.sinA + y * rt.cosA) * rt.cosT + z * rt.sinT,
        depth: b => b.x * rt.sinA + b.y * rt.cosA,
        setDash(dash) {
            const key = dash.length ? dash.join(',') : '';
            if (key !== lastDash) {
                rt.ctx.setLineDash(dash);
                lastDash = key;
            }
        },
        resetDash() { lastDash = ''; },
        makeLayer() {
            if (typeof document === 'undefined' || typeof document.createElement !== 'function')
                return null;
            const c = document.createElement('canvas'), g = c?.getContext?.('2d');
            if (!g || typeof g.clearRect !== 'function' || typeof g.drawImage !== 'function')
                return null;
            return { canvas: c, ctx: g };
        },
        prepLayer(layerObj, w, h, scale) {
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
        },
        path(ps, fill, stroke, width = 1, dash = [], closed = !!fill, curve = false) {
            if (rt.svg) {
                const [start, ...rest] = ps.map((p) => p.slice(0, 2).map(x => x.toFixed(2)).join(' '));
                const d = 'M' + start + (curve ? ' Q' + rest.join(' ') : ' L' + rest.join(' L')) + (closed ? 'Z' : '');
                rt.svg.push('<path d="' + d + '" fill="' + (fill || 'none') + '" stroke="' + (stroke || 'none') + '" stroke-width="' + width + '" stroke-dasharray="' + (dash.join(' ') || 'none') + '"/>');
                return;
            }
            rt.ctx.beginPath();
            rt.ctx.moveTo(ps[0][0], ps[0][1]);
            if (curve)
                rt.ctx.quadraticCurveTo(ps[1][0], ps[1][1], ps[2][0], ps[2][1]);
            else
                for (let i = 1; i < ps.length; i++)
                    rt.ctx.lineTo(ps[i][0], ps[i][1]);
            if (closed)
                rt.ctx.closePath();
            if (fill) {
                rt.ctx.fillStyle = fill;
                rt.ctx.fill();
            }
            if (stroke && width) {
                rt.setDash(dash);
                rt.ctx.lineWidth = width;
                rt.ctx.strokeStyle = stroke;
                rt.ctx.stroke();
            }
        },
        circle2d(x, y, r, fill, stroke, width = 1, dash = []) {
            if (rt.svg) {
                rt.svg.push('<circle cx="' + x.toFixed(2) + '" cy="' + y.toFixed(2) + '" r="' + r.toFixed(2) + '" fill="' + (fill || 'none') + '" stroke="' + (stroke || 'none') + '" stroke-width="' + width + '" stroke-dasharray="' + (dash.join(' ') || 'none') + '"/>');
                return;
            }
            rt.ctx.beginPath();
            rt.ctx.arc(x, y, r, 0, Math.PI * 2);
            if (fill) {
                rt.ctx.fillStyle = fill;
                rt.ctx.fill();
            }
            if (stroke && width) {
                rt.setDash(dash);
                rt.ctx.lineWidth = width;
                rt.ctx.strokeStyle = stroke;
                rt.ctx.stroke();
            }
        },
        label(t, x, y, color = rt.pal().ink, size = 11, strong = 500, align = 'center', bg = rt.pal().labelBg) {
            const font = strong + ' ' + size + 'px system-ui, -apple-system, sans-serif';
            rt.ctx.font = font;
            if (rt.svg) {
                rt.svg.push('<text x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" fill="' + color + '" text-anchor="' + (align === 'center' ? 'middle' : align === 'left' ? 'start' : 'end') + '" dominant-baseline="central" style="font:' + font + ';paint-order:stroke;stroke:' + (bg || 'none') + ';stroke-width:3.5">' + escapeSvg(t) + '</text>');
                return;
            }
            rt.ctx.textAlign = align;
            rt.ctx.textBaseline = 'middle';
            rt.setDash([]);
            if (bg) {
                rt.ctx.lineWidth = 3.5;
                rt.ctx.strokeStyle = bg;
                rt.ctx.strokeText(t, x, y);
            }
            rt.ctx.fillStyle = color;
            rt.ctx.fillText(t, x, y);
        },
        badge(text, x, y, color, strong = 500, right = true) {
            const p = rt.pal(), size = strong > 600 ? 9.4 : 9.3;
            rt.ctx.font = strong + ' ' + size + 'px system-ui, -apple-system, sans-serif';
            const width = (rt.ctx.measureText?.(text).width ?? text.length * 5) + 10;
            const l = right ? x - 5 : x + 5 - width;
            if (rt.svg)
                rt.svg.push('<rect x="' + l.toFixed(2) + '" y="' + (y - 7).toFixed(2) + '" rx="3" width="' + width.toFixed(2) + '" height="14" fill="' + p.badgeBg + '" stroke="' + p.badgeStroke + '" stroke-width=".6"/>');
            else {
                rt.setDash([]);
                rt.ctx.beginPath();
                rt.ctx.roundRect(l, y - 7, width, 14, 3);
                rt.ctx.fillStyle = p.badgeBg;
                rt.ctx.fill();
                rt.ctx.lineWidth = .6;
                rt.ctx.strokeStyle = p.badgeStroke;
                rt.ctx.stroke();
            }
            rt.label(text, x, y, color, size, strong, right ? 'left' : 'right', null);
        },
    };
    return rt;
}
function hitTestPicked(picked, selected, x, y) {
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
function renderGhosts(rt, ghosts, active, structOpts) {
    if (rt.svg || !ghosts.length)
        return;
    const p = rt.pal();
    for (const g of ghosts.slice().sort((a, b) => rt.depth(a) - rt.depth(b))) {
        const ga = clamp((g.alpha ?? 1) * (active ? .45 : .72), 0, 1);
        if (ga <= .02)
            continue;
        rt.ctx.save();
        rt.ctx.globalAlpha = ga;
        renderStructure(rt, g, false, ga, false, structOpts);
        rt.path(corner(g, .16).map(rt.project), null, p.cycle + '88', .8, [3, 3], true);
        rt.ctx.restore();
    }
    rt.ctx.globalAlpha = 1;
}
function renderCityBodies(rt, ordered, active, streetActors, recordPick, structOpts) {
    let actorIdx = 0;
    const drawActor = (a) => a.kind === 'ped' ? drawPedestrian(rt, a.item, rt.s) : drawVehicle(rt, a.item);
    for (const b of ordered) {
        const bd = rt.depth(b);
        while (actorIdx < streetActors.length && streetActors[actorIdx].d < bd)
            drawActor(streetActors[actorIdx++]);
        if (b === active)
            continue;
        const [x, y] = b.roof, r = (b.w + b.d) * rt.s;
        if (x + r < 0 || x - r > rt.W || y - r > rt.H || y + r + b.h * rt.s < 0)
            continue;
        let opacity = 1;
        if (active) {
            opacity = b.h >= 20 ? .58 : b.h >= 10 && family(b.language) === 'bauhaus' ? .52 : .42;
            if (rt.svg)
                rt.svg.push('<g opacity="' + opacity.toFixed(2).replace(/^0/, '') + '">');
            else if (structOpts.useGPU)
                structOpts.gpu.opacity(opacity);
            else
                rt.ctx.globalAlpha = opacity;
        }
        renderStructure(rt, b, false, opacity, recordPick, structOpts);
        if (active && rt.svg)
            rt.svg.push('</g>');
    }
    while (actorIdx < streetActors.length)
        drawActor(streetActors[actorIdx++]);
    if (active) {
        if (!rt.svg)
            rt.ctx.globalAlpha = 1;
        if (structOpts.useGPU)
            structOpts.gpu.focus();
        renderStructure(rt, active, true, 1, recordPick, structOpts);
    }
}
function buildNextTowers(data, plan, prevTowers, initial, canAnimate, now, growthMarks) {
    const consumers = new Map();
    for (const e of data.links)
        if (e.edges.some((f) => !f.secondary || f.strong))
            consumers.set(e.to, (consumers.get(e.to) || 0) + 1);
    const nextIds = new Set(data.buildings.map((b) => b.id));
    const ghosts = canAnimate ? [...prevTowers.values()].filter(t => !nextIds.has(t.id) && t.h > .1).map(t => ({ ...t, fromH: t.h, targetH: 0, start: now, dur: 420, key: null })) : [];
    growthMarks.clear();
    let needsGrowth = ghosts.length > 0;
    const towers = data.buildings.map((b) => {
        const lot = plan.lots.get(b.id);
        const growth = b.files.reduce((sum, f) => sum + (f.growth ?? 1), 0) / b.files.length;
        const targetH = (lot.h ?? heightFor(b)) * growth;
        const prev = prevTowers.get(b.id), isBirth = !initial && !prev;
        const fromH = initial ? targetH : (prev ? prev.h : Math.max(.12, targetH * .04));
        const delta = targetH - fromH, changed = !initial && Math.abs(delta) > .05;
        if (changed) {
            needsGrowth = true;
            if (canAnimate)
                growthMarks.set(b.id, { kind: isBirth ? 'birth' : delta > 0 ? 'grow' : 'shrink', t: now, dur: isBirth ? 480 : 420, fromH, targetH });
        }
        else if (canAnimate && b.files.some((f) => f.status === 'A' || f.status === 'M'))
            growthMarks.set(b.id, { kind: 'diff', t: now, dur: 1050, fromH: targetH, targetH });
        return { ...b, ...lot, rank: measure({ ...b, fanIn: consumers.get(b.id) || 0 }).weight, h: targetH, targetH, fromH, changed };
    });
    return { towers, ghosts, needsGrowth };
}
function advanceGrowthFrame(towers, ghosts, growthMarks, startTime, tNow) {
    const elapsed = tNow - startTime;
    let activeAny = false;
    for (const b of towers) {
        if (!b.changed)
            continue;
        const m = growthMarks.get(b.id), u = clamp(elapsed / (m?.dur || 420), 0, 1);
        const ease = m?.kind === 'birth' ? 1 - (1 - u) ** 3 : (u < .5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
        b.h = b.fromH + (b.targetH - b.fromH) * ease;
        b.key = null;
        if (u < 1)
            activeAny = true;
    }
    const nextGhosts = ghosts.filter(g => {
        const u = clamp((tNow - g.start) / g.dur, 0, 1);
        g.h = Math.max(.05, g.fromH * (1 - (1 - (1 - u) ** 3)));
        g.alpha = 1 - u;
        g.key = null;
        if (u < 1)
            activeAny = true;
        return u < 1;
    });
    return { activeAny, nextGhosts };
}
export function city(canvas, handlers) {
    const mainCtx = canvas.getContext('2d');
    const settings = { links: 'selected', names: true, ambient: true, loupe: false, zMode: false, space: false, cut: 1, renderer: 'auto', theme: 'light' };
    const rt = createSurface(mainCtx, () => settings.theme);
    let plan, data, network, manualTilt = false, towers = [], picked = [], selected, frame;
    let base = 1, cx = 0, cy = 0, animation = 0, hover = null, mouse;
    let gpu, useGPU = false, backend;
    let growthAnim = 0, ghosts = [], ambientLastMs = 0, dataVersion = 0, frameCostMs = 6;
    let groundCache = null;
    let overlayCache = null;
    let pickedKey = '', buildingPicked = [], trails = [], idle, layer;
    const ambient = createAmbientWorld();
    const pulses = [], activityGlow = new Map(), growthMarks = new Map();
    rt.project = ([x, y, z = 0]) => [cx + (x * rt.cosA - y * rt.sinA) * rt.s, cy + ((x * rt.sinA + y * rt.cosA) * rt.sinT - z * rt.cosT) * rt.s];
    const syncTrig = () => { rt.cosA = Math.cos(rt.angle); rt.sinA = Math.sin(rt.angle); rt.sinT = Math.sin(rt.tilt); rt.cosT = Math.cos(rt.tilt); };
    const projectAt = ([x, y, z = 0], inc) => [cx + (x * Math.cos(rt.angle) - y * Math.sin(rt.angle)) * rt.s, cy + ((x * Math.sin(rt.angle) + y * Math.cos(rt.angle)) * Math.sin(inc) - z * Math.cos(inc)) * rt.s];
    const invalidateCaches = () => { if (groundCache)
        groundCache.key = ''; if (overlayCache)
        overlayCache.key = ''; pickedKey = ''; };
    function repaint() {
        if (frame)
            return;
        if (typeof document !== 'undefined' && document.hidden)
            frame = setTimeout(() => { frame = null; draw(); }, 0);
        else
            frame = requestAnimationFrame(() => { frame = null; draw(); });
    }
    function resize() {
        rt.W = canvas.clientWidth;
        rt.H = canvas.clientHeight;
        const rawDpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
        rt.dpr = Math.min(rt.W * rt.H > 2000000 ? 1.5 : 2, rawDpr);
        canvas.width = Math.max(1, Math.round(rt.W * rt.dpr));
        canvas.height = Math.max(1, Math.round(rt.H * rt.dpr));
        if (typeof rt.ctx.setTransform === 'function')
            rt.ctx.setTransform(rt.dpr, 0, 0, rt.dpr, 0, 0);
        else
            rt.ctx.scale(rt.dpr, rt.dpr);
        rt.ctx.lineJoin = 'round';
        rt.ctx.lineCap = 'round';
        invalidateCaches();
        fit(false);
    }
    function travel(x, y, scale, animate = true, target = rt.tilt, heading = rt.angle) {
        const delta = wrapAngle(rt.angle - heading), initial = rt.tilt, start = performance.now(), id = ++animation;
        const arc = flight([cx, cy, rt.s], [x, y, scale], rt.W, rt.H);
        const instant = !animate || reducedMotion() || (typeof document !== 'undefined' && document.hidden);
        function move() {
            if (id !== animation)
                return;
            const t = instant ? 1 : (performance.now() - start) / arc.duration;
            const left = Math.max(0, 1 - t) ** 5;
            rt.tilt = target + (initial - target) * left;
            rt.angle = wrapAngle(heading + delta * left);
            [cx, cy, rt.s] = arc.sample(t);
            syncTrig();
            repaint();
            if (t < 1)
                requestAnimationFrame(move);
        }
        move();
    }
    const fitPose = (heading, target, objects = [...towers, ...plan.districts, ...plan.plazas], group = false) => computeFitPose(rt.W, rt.H, rt.s, heading, target, objects, group);
    function fit(animate = true, heading = rt.angle) {
        if (!towers.length)
            return repaint();
        const goal = fitPose(heading, manualTilt ? rt.tilt : pitch);
        base = goal.scale;
        travel(goal.x, goal.y, base, animate, goal.target, heading);
    }
    function goTo(goal) {
        const k = goal.width ? Math.min(rt.W / goal.width, rt.H / goal.height) : 1;
        manualTilt = !!goal.manualTilt;
        hover = null;
        handlers.tip();
        travel(rt.W / 2 + k * (goal.x - (goal.width || rt.W) / 2), rt.H / 2 + k * (goal.y - (goal.height || rt.H) / 2), k * goal.scale, true, goal.target, goal.heading);
    }
    function focus(id) {
        const b = towers.find(t => t.id === id);
        if (!b)
            return;
        const target = manualTilt ? rt.tilt : .56;
        const { x, y, scale } = framing(rt.W, rt.H, b, target, 292 / 326);
        const [u, v] = projectAt([b.x, b.y, .45 * b.h], target);
        hover = null;
        handlers.tip();
        travel(x - (u - cx) * scale / rt.s, y - (v - cy) * scale / rt.s, scale, true, target);
    }
    function zoom(f, x = rt.W * .46, y = rt.H * .5) {
        animation++;
        const scale = clamp(rt.s * f, .06, Math.max(90, 1.12 * Math.max(60, base * 20)));
        const target = manualTilt ? rt.tilt : zoomPitch(scale, base);
        cx = x + (cx - x) * scale / rt.s;
        cy = y + (cy - y) * scale / rt.s * Math.sin(target) / Math.sin(rt.tilt);
        rt.tilt = target;
        rt.s = scale;
        syncTrig();
        repaint();
    }
    function orbitPivot() {
        const b = selected && towers.find(t => t.id === selected);
        if (b) {
            const point = [b.x, b.y, .45 * b.h], [x, y] = rt.project(point);
            if (x >= 0 && x <= rt.W && y >= 0 && y <= rt.H)
                return point;
        }
        const dx = (rt.W * .5 - cx) / rt.s, dy = (rt.H * .532 - cy) / rt.s / Math.sin(rt.tilt);
        return [dx * Math.cos(rt.angle) + dy * Math.sin(rt.angle), -dx * Math.sin(rt.angle) + dy * Math.cos(rt.angle), 0];
    }
    function turn(pivot, delta, v) {
        const [x, y] = rt.project(pivot);
        if (v)
            manualTilt = true;
        rt.angle = wrapAngle(rt.angle + delta);
        rt.tilt = clamp(rt.tilt + v, .18, 1.42);
        syncTrig();
        const [u, w] = rt.project(pivot);
        cx += x - u;
        cy += y - w;
        repaint();
    }
    function coast(drag) {
        let last = performance.now();
        const motion = releaseOrbit(rt.angle, drag.velocity, (last - drag.time) / 1000, drag.free);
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
            if (rt.tilt === .18 || rt.tilt === 1.42)
                motion.y = 0;
            if (motion.x || motion.y || motion.remaining)
                requestAnimationFrame(tick);
        }
        if (motion.x || motion.y || motion.remaining)
            requestAnimationFrame(tick);
    }
    function runGrowthLoop(startTime) {
        const run = growthAnim;
        for (const b of towers)
            if (b.changed) {
                b.h = b.fromH;
                b.key = null;
            }
        const step = () => {
            if (run !== growthAnim)
                return;
            const { activeAny, nextGhosts } = advanceGrowthFrame(towers, ghosts, growthMarks, startTime, performance.now());
            ghosts = nextGhosts;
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
                ;
                ghosts = [];
                repaint();
            }
        };
        step();
    }
    function set(d, id) {
        const prevTowers = new Map(towers.map(t => [t.id, t]));
        data = d;
        selected = id;
        hover = null;
        const initial = !plan || !towers.length;
        plan = layout(data.buildings, plan, handlers.name());
        network = routes(data.buildings, data.links);
        const now = performance.now();
        const canAnimate = !initial && !reducedMotion() && !(typeof document !== 'undefined' && document.hidden) && typeof requestAnimationFrame === 'function';
        const built = buildNextTowers(data, plan, prevTowers, initial, canAnimate, now, growthMarks);
        towers = built.towers;
        ghosts = built.ghosts;
        ambient.syncCity(plan, towers, data.links);
        dataVersion++;
        invalidateCaches();
        growthAnim++;
        if (initial) {
            fit(false);
            repaint();
            return;
        }
        if (built.needsGrowth && canAnimate)
            runGrowthLoop(now);
        else
            repaint();
    }
    function renderCachedGround(ordered, active, byId, gKey, hasGrowth) {
        if (rt.svg || hasGrowth) {
            drawGround(rt, plan, ambient, ordered, active, settings);
            drawConduits(rt, network, byId, selected, hover, settings);
            return;
        }
        if (!groundCache) {
            const l = rt.makeLayer();
            if (l)
                groundCache = { canvas: l.canvas, ctx: l.ctx, key: '' };
        }
        if (!groundCache) {
            drawGround(rt, plan, ambient, ordered, active, settings);
            drawConduits(rt, network, byId, selected, hover, settings);
            return;
        }
        if (groundCache.key !== gKey) {
            rt.prepLayer(groundCache, rt.W, rt.H, rt.dpr);
            const prevCtx = rt.ctx;
            try {
                rt.ctx = groundCache.ctx;
                rt.resetDash();
                drawGround(rt, plan, ambient, ordered, active, settings);
                drawConduits(rt, network, byId, selected, hover, settings);
            }
            finally {
                rt.ctx = prevCtx;
                rt.resetDash();
            }
            groundCache.key = gKey;
        }
        rt.ctx.drawImage(groundCache.canvas, 0, 0, rt.W, rt.H);
    }
    function renderCachedOverlay(ordered, active, byId, oKey, hasGrowth) {
        const runOverlay = (collectPicked) => drawStaticOverlay(rt, { data, network, towers, ordered, byId, active, selected, hover, settings, repoName: handlers.name(), collectPicked });
        if (rt.svg || hasGrowth) {
            const oPicked = [];
            trails = runOverlay(oPicked);
            if (!rt.svg)
                picked = oPicked.length ? buildingPicked.concat(oPicked) : buildingPicked;
            return;
        }
        if (!overlayCache) {
            const l = rt.makeLayer();
            if (l)
                overlayCache = { canvas: l.canvas, ctx: l.ctx, key: '', trails: [], picked: [] };
        }
        if (!overlayCache) {
            const oPicked = [];
            trails = runOverlay(oPicked);
            picked = oPicked.length ? buildingPicked.concat(oPicked) : buildingPicked;
            return;
        }
        if (overlayCache.key !== oKey) {
            rt.prepLayer(overlayCache, rt.W, rt.H, rt.dpr);
            const oPicked = [], prevCtx = rt.ctx;
            try {
                rt.ctx = overlayCache.ctx;
                rt.resetDash();
                overlayCache.trails = runOverlay(oPicked);
            }
            finally {
                rt.ctx = prevCtx;
                rt.resetDash();
            }
            overlayCache.key = oKey;
            overlayCache.picked = oPicked;
        }
        trails = overlayCache.trails;
        rt.ctx.drawImage(overlayCache.canvas, 0, 0, rt.W, rt.H);
        picked = overlayCache.picked.length ? buildingPicked.concat(overlayCache.picked) : buildingPicked;
    }
    function scheduleNextFrame(frameStart, nowMs, hasLiveAnim) {
        frameCostMs = frameCostMs * .82 + (performance.now() - frameStart) * .18;
        if (hasLiveAnim || ghosts.length) {
            if (trails.length && !settings.loupe)
                drawFlows(rt, trails, nowMs);
            if (!reducedMotion() && !(typeof document !== 'undefined' && document.hidden))
                repaint();
        }
        else if (settings.ambient && !reducedMotion() && towers.length) {
            if (trails.length && !settings.loupe)
                drawFlows(rt, trails, nowMs);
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
                    rt.ctx.drawImage(layer, 0, 0, rt.W, rt.H);
                    drawFlows(rt, trails, performance.now());
                }
                idle = setTimeout(tick, document.hidden ? 500 : 50);
            };
            tick();
        }
    }
    function draw() {
        const frameStart = performance.now();
        syncTrig();
        rt.resetDash();
        if (!rt.svg) {
            rt.ctx.fillStyle = rt.pal().canvas;
            rt.ctx.fillRect(0, 0, rt.W, rt.H);
        }
        if (!data)
            return;
        const ordered = towers.slice().sort((a, b) => rt.depth(a) - rt.depth(b));
        const byId = new Map(ordered.map(b => [b.id, b]));
        const active = byId.get(selected);
        for (const b of ordered) {
            const cut = b === active ? Math.max(1 / b.files.length, Math.round(settings.cut * b.files.length) / b.files.length) : 1;
            b.roof = rt.project([b.x, b.y, b.h * cut]);
        }
        useGPU = false;
        if (!rt.svg) {
            if (settings.renderer === 'webgl') {
                try {
                    if (gpu === undefined)
                        gpu = surface(repaint);
                    if (gpu) {
                        const extent = ordered.reduce((n, b) => Math.max(n, Math.abs(rt.depth(b)) + b.w + b.d + b.h), 1);
                        useGPU = gpu.start(rt.W, rt.H, rt.dpr, extent, active ? .42 : 1);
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
        if (!rt.svg && settings.ambient && !reducedMotion()) {
            const dtSec = ambientLastMs ? Math.min(.12, Math.max(0, (frameStart - ambientLastMs) / 1000)) : .016;
            ambientLastMs = frameStart;
            ambient.step(dtSec);
        }
        else if (!rt.svg)
            ambientLastMs = frameStart;
        const poseSig = [cx.toFixed(2), cy.toFixed(2), rt.s.toFixed(4), rt.angle.toFixed(4), rt.tilt.toFixed(4), rt.W, rt.H, rt.dpr, dataVersion].join('|');
        const hasGrowth = ghosts.length > 0 || towers.some(b => b.changed);
        const gKey = poseSig + '|' + settings.theme + '|' + (selected || '') + '|' + (hover?.id || '') + '|' + settings.cut + '|' + settings.links + '|' + (settings.names ? 1 : 0) + '|' + (settings.ambient ? 1 : 0);
        renderCachedGround(ordered, active, byId, gKey, hasGrowth);
        if (!rt.svg && settings.ambient)
            for (const craft of ambient.aircraft)
                drawAircraftShadow(rt, craft);
        const curPickKey = poseSig + '|' + (selected || '') + '|' + settings.cut;
        const recordPick = !rt.svg && (curPickKey !== pickedKey || hasGrowth);
        if (recordPick)
            buildingPicked = [];
        const structOpts = { settings, hover, useGPU, gpu, buildingPicked };
        renderGhosts(rt, ghosts, active, structOpts);
        renderCityBodies(rt, ordered, active, collectStreetActors(rt, ambient, settings.ambient), recordPick, structOpts);
        if (recordPick)
            pickedKey = curPickKey;
        if (useGPU)
            gpu.finish(rt.ctx, rt.W, rt.H);
        if (!rt.svg)
            rt.ctx.globalAlpha = 1;
        renderCachedOverlay(ordered, active, byId, gKey + '|' + (hover?.floor ?? ''), hasGrowth);
        if (!rt.svg && settings.ambient)
            for (const craft of ambient.aircraft)
                drawAircraftSky(rt, craft);
        if (rt.svg) {
            drawFlows(rt, trails, 0);
            return;
        }
        clearTimeout(idle);
        handlers.zoom?.(zoomPercent(rt.s, base), rt.angle);
        const nowMs = performance.now();
        while (pulses.length && nowMs - pulses[0].t > 8000)
            pulses.shift();
        const gAnim = drawGrowthMarks(rt, growthMarks, byId, nowMs);
        const aAnim = drawActivityGlow(rt, activityGlow, byId, nowMs);
        const pAnim = drawPulses(rt, pulses, activityGlow, byId, nowMs);
        const hasLiveAnim = gAnim || aAnim || pAnim;
        if (settings.loupe && mouse)
            drawLoupe(rt, canvas, mouse, settings);
        scheduleNextFrame(frameStart, nowMs, hasLiveAnim);
    }
    function vector() {
        rt.svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + rt.W + ' ' + rt.H + '" width="' + rt.W + '" height="' + rt.H + '" stroke-linejoin="round"><rect width="100%" height="100%" fill="' + rt.pal().canvas + '"/>'];
        const previous = trails;
        try {
            draw();
            return rt.svg.join('') + '</svg>';
        }
        finally {
            rt.svg = null;
            trails = previous;
        }
    }
    const hit = (x, y) => hitTestPicked(picked, selected, x, y);
    bindCanvasInput(canvas, {
        getState: () => ({ angle: rt.angle, s: rt.s, cx, cy, selected, hover, towers, settings }),
        setMouse: pt => { mouse = pt; },
        setHover: h => { hover = h; },
        panBy: (dx, dy) => { cx += dx; cy += dy; repaint(); },
        cancelAnim: () => { animation++; },
        orbitPivot, turn, coast, travel, zoom,
        rotate: (delta, v = 0) => { animation++; turn(orbitPivot(), delta, v); },
        focus, fit, hit, repaint, reducedMotion, handlers,
    });
    new ResizeObserver(resize).observe(canvas);
    resize();
    return {
        set, zoom, fit, focus, vector, goTo,
        rotate(delta, v = 0) { animation++; turn(orbitPivot(), delta, v); },
        pose: () => ({ x: cx, y: cy, scale: rt.s, heading: rt.angle, target: rt.tilt, manualTilt, width: rt.W, height: rt.H }),
        tourStops: () => towers.length ? computeTourStops(rt.W, rt.H, yaw, pitch, towers, fitPose(yaw, pitch)) : [],
        zoomHere() { const [x, y] = mouse || [rt.W / 2, rt.H / 2]; const scale = Math.min(64, rt.s * 2.8); travel(rt.W / 2 + (cx - x) * scale / rt.s, rt.H / 2 + (cy - y) * scale / rt.s, scale); },
        inFrame(id) { const b = towers.find(t => t.id === id); if (!b)
            return false; const [x, y] = rt.project([b.x, b.y, .45 * b.h]); return Math.abs(x - rt.W / 2) < .35 * rt.W && Math.abs(y - rt.H / 2) < .35 * rt.H; },
        home() { manualTilt = false; fit(true, yaw); },
        frameGroup(ids) { const group = towers.filter(b => ids.includes(b.id)); if (group.length)
            goTo({ ...fitPose(rt.angle, rt.tilt, group, true), manualTilt }); },
        cancel() { animation++; },
        pan(dx, dy) { animation++; cx += dx; cy += dy; repaint(); },
        choose(id) { selected = id; repaint(); },
        configure(options) { Object.assign(settings, options); repaint(); },
        timelineState(state = {}) {
            if (typeof state.playing === 'boolean')
                ambient.setTimelinePlaying(state.playing);
            if (typeof state.scrubDelta === 'number' && state.scrubDelta !== 0)
                ambient.onTimelineScrub(state.scrubDelta);
            if (settings.ambient)
                repaint();
        },
        ambientInfo: () => ({ pedestrians: ambient.pedestrians.length, vehicles: ambient.vehicles.length, aircraft: ambient.aircraft.map(c => ({ kind: c.kind, z: c.z, alpha: c.alpha })) }),
        clearEvents() { pulses.length = 0; activityGlow.clear(); repaint(); },
        event(e) {
            const id = activityTarget(data, e.path);
            if (!id)
                return;
            if (pulses.length === 14)
                pulses.shift();
            const now = performance.now(), prevGlow = activityGlow.get(id);
            const hits = prevGlow && now - prevGlow.t < 9000 ? prevGlow.hits + 1 : 1;
            activityGlow.set(id, { kind: e.kind || 'read', t: now, hits });
            pulses.push({ ...e, id, life: ['read', 'search'].includes(e.kind) ? 8000 : 4200, t: now });
            repaint();
            return id;
        },
    };
}
