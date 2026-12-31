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
        project: () => [0, 0],
        viewDepth: ([x, y, z = 0]) => (x * rt.sinA + y * rt.cosA) * rt.cosT + z * rt.sinT,
        depth: b => b.x * rt.sinA + b.y * rt.cosA,
        setDash(dash) { const k = dash.length ? dash.join(',') : ''; if (k !== lastDash) {
            rt.ctx.setLineDash(dash);
            lastDash = k;
        } },
        resetDash() { lastDash = ''; },
        makeLayer() {
            if (typeof document === 'undefined' || typeof document.createElement !== 'function')
                return null;
            const c = document.createElement('canvas'), g = c?.getContext?.('2d');
            return g && typeof g.clearRect === 'function' && typeof g.drawImage === 'function' ? { canvas: c, ctx: g } : null;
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
                rt.svg.push('<path d="M' + start + (curve ? ' Q' + rest.join(' ') : ' L' + rest.join(' L')) + (closed ? 'Z' : '') + '" fill="' + (fill || 'none') + '" stroke="' + (stroke || 'none') + '" stroke-width="' + width + '" stroke-dasharray="' + (dash.join(' ') || 'none') + '"/>');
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
            const width = (rt.ctx.measureText?.(text).width ?? text.length * 5) + 10, l = right ? x - 5 : x + 5 - width;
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
function drawNonActiveTower(rt, b, active, recordPick, structOpts) {
    const [x, y] = b.roof, r = (b.w + b.d) * rt.s;
    if (x + r < 0 || x - r > rt.W || y - r > rt.H || y + r + b.h * rt.s < 0)
        return;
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
function renderCityBodies(rt, ordered, active, streetActors, recordPick, structOpts) {
    let actorIdx = 0;
    const drawActor = (a) => a.kind === 'ped' ? drawPedestrian(rt, a.item, rt.s) : drawVehicle(rt, a.item);
    for (const b of ordered) {
        const bd = rt.depth(b);
        while (actorIdx < streetActors.length && streetActors[actorIdx].d < bd)
            drawActor(streetActors[actorIdx++]);
        if (b !== active)
            drawNonActiveTower(rt, b, active, recordPick, structOpts);
    }
    while (actorIdx < streetActors.length)
        drawActor(streetActors[actorIdx++]);
    if (!active)
        return;
    if (!rt.svg)
        rt.ctx.globalAlpha = 1;
    if (structOpts.useGPU)
        structOpts.gpu.focus();
    renderStructure(rt, active, true, 1, recordPick, structOpts);
}
function makeTowerEntry(b, plan, prevTowers, consumers, initial, canAnimate, now, growthMarks) {
    const lot = plan.lots.get(b.id);
    const growth = b.files.reduce((sum, f) => sum + (f.growth ?? 1), 0) / b.files.length;
    const targetH = (lot.h ?? heightFor(b)) * growth;
    const prev = prevTowers.get(b.id), isBirth = !initial && !prev;
    const fromH = initial ? targetH : (prev ? prev.h : Math.max(.12, targetH * .04));
    const delta = targetH - fromH, changed = !initial && Math.abs(delta) > .05;
    if (changed && canAnimate)
        growthMarks.set(b.id, { kind: isBirth ? 'birth' : delta > 0 ? 'grow' : 'shrink', t: now, dur: isBirth ? 480 : 420, fromH, targetH });
    else if (!changed && canAnimate && b.files.some((f) => f.status === 'A' || f.status === 'M'))
        growthMarks.set(b.id, { kind: 'diff', t: now, dur: 1050, fromH: targetH, targetH });
    return { ...b, ...lot, rank: measure({ ...b, fanIn: consumers.get(b.id) || 0 }).weight, h: targetH, targetH, fromH, changed };
}
function buildNextTowers(data, plan, prevTowers, initial, canAnimate, now, growthMarks) {
    const consumers = new Map();
    for (const e of data.links)
        if (e.edges.some((f) => !f.secondary || f.strong))
            consumers.set(e.to, (consumers.get(e.to) || 0) + 1);
    const nextIds = new Set(data.buildings.map((b) => b.id));
    const ghosts = canAnimate ? [...prevTowers.values()].filter(t => !nextIds.has(t.id) && t.h > .1).map(t => ({ ...t, fromH: t.h, targetH: 0, start: now, dur: 420, key: null })) : [];
    growthMarks.clear();
    const towers = data.buildings.map((b) => makeTowerEntry(b, plan, prevTowers, consumers, initial, canAnimate, now, growthMarks));
    return { towers, ghosts, needsGrowth: ghosts.length > 0 || towers.some((t) => t.changed) };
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
function renderGroundLayer(st, ordered, active, byId, gKey, hasGrowth) {
    const { rt } = st;
    if (rt.svg || hasGrowth) {
        drawGround(rt, st.plan, st.ambient, ordered, active, st.settings);
        drawConduits(rt, st.network, byId, st.selected, st.hover, st.settings);
        return;
    }
    if (!st.groundCache) {
        const l = rt.makeLayer();
        if (l)
            st.groundCache = { canvas: l.canvas, ctx: l.ctx, key: '' };
    }
    if (!st.groundCache) {
        drawGround(rt, st.plan, st.ambient, ordered, active, st.settings);
        drawConduits(rt, st.network, byId, st.selected, st.hover, st.settings);
        return;
    }
    if (st.groundCache.key !== gKey) {
        rt.prepLayer(st.groundCache, rt.W, rt.H, rt.dpr);
        const prevCtx = rt.ctx;
        try {
            rt.ctx = st.groundCache.ctx;
            rt.resetDash();
            drawGround(rt, st.plan, st.ambient, ordered, active, st.settings);
            drawConduits(rt, st.network, byId, st.selected, st.hover, st.settings);
        }
        finally {
            rt.ctx = prevCtx;
            rt.resetDash();
        }
        st.groundCache.key = gKey;
    }
    rt.ctx.drawImage(st.groundCache.canvas, 0, 0, rt.W, rt.H);
}
function renderOverlayLayer(st, ordered, active, byId, oKey, hasGrowth) {
    const { rt } = st;
    const runOverlay = (collectPicked) => drawStaticOverlay(rt, { data: st.data, network: st.network, towers: st.towers, ordered, byId, active, selected: st.selected, hover: st.hover, settings: st.settings, repoName: st.handlers.name(), collectPicked });
    if (rt.svg || hasGrowth) {
        const oPicked = [];
        st.trails = runOverlay(oPicked);
        if (!rt.svg)
            st.picked = oPicked.length ? st.buildingPicked.concat(oPicked) : st.buildingPicked;
        return;
    }
    if (!st.overlayCache) {
        const l = rt.makeLayer();
        if (l)
            st.overlayCache = { canvas: l.canvas, ctx: l.ctx, key: '', trails: [], picked: [] };
    }
    if (!st.overlayCache) {
        const oPicked = [];
        st.trails = runOverlay(oPicked);
        st.picked = oPicked.length ? st.buildingPicked.concat(oPicked) : st.buildingPicked;
        return;
    }
    if (st.overlayCache.key !== oKey) {
        rt.prepLayer(st.overlayCache, rt.W, rt.H, rt.dpr);
        const oPicked = [], prevCtx = rt.ctx;
        try {
            rt.ctx = st.overlayCache.ctx;
            rt.resetDash();
            st.overlayCache.trails = runOverlay(oPicked);
        }
        finally {
            rt.ctx = prevCtx;
            rt.resetDash();
        }
        st.overlayCache.key = oKey;
        st.overlayCache.picked = oPicked;
    }
    st.trails = st.overlayCache.trails;
    rt.ctx.drawImage(st.overlayCache.canvas, 0, 0, rt.W, rt.H);
    st.picked = st.overlayCache.picked.length ? st.buildingPicked.concat(st.overlayCache.picked) : st.buildingPicked;
}
function startStaticTrailLoop(st) {
    const { rt } = st;
    st.layer ??= document.createElement('canvas');
    if (st.layer.width !== st.canvas.width || st.layer.height !== st.canvas.height) {
        st.layer.width = st.canvas.width;
        st.layer.height = st.canvas.height;
    }
    st.layer.getContext('2d').drawImage(st.canvas, 0, 0);
    const tick = () => {
        if (st.frame)
            return;
        if (!document.hidden) {
            rt.ctx.drawImage(st.layer, 0, 0, rt.W, rt.H);
            drawFlows(rt, st.trails, performance.now());
        }
        st.idle = setTimeout(tick, document.hidden ? 500 : 50);
    };
    tick();
}
function scheduleNextFrame(st, frameStart, nowMs, hasLiveAnim) {
    const { rt, settings } = st;
    st.frameCostMs = st.frameCostMs * .82 + (performance.now() - frameStart) * .18;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (hasLiveAnim || st.ghosts.length) {
        if (st.trails.length && !settings.loupe)
            drawFlows(rt, st.trails, nowMs);
        if (!reducedMotion() && !hidden)
            st.repaint();
        return;
    }
    if (settings.ambient && !reducedMotion() && st.towers.length) {
        if (st.trails.length && !settings.loupe)
            drawFlows(rt, st.trails, nowMs);
        const interval = hidden ? 500 : st.frameCostMs > 14 ? Math.min(90, Math.round(st.frameCostMs * 2.8)) : 36;
        st.idle = setTimeout(() => { if (!st.frame && typeof requestAnimationFrame === 'function')
            st.repaint(); }, interval);
        st.idle?.unref?.();
        return;
    }
    if (st.trails.length && !settings.loupe && !reducedMotion())
        startStaticTrailLoop(st);
}
function resolveGpuPass(st, ordered, active) {
    const { rt } = st;
    st.useGPU = false;
    if (rt.svg)
        return;
    if (st.settings.renderer === 'webgl') {
        try {
            if (st.gpu === undefined)
                st.gpu = surface(st.repaint);
            if (st.gpu) {
                const extent = ordered.reduce((n, b) => Math.max(n, Math.abs(rt.depth(b)) + b.w + b.d + b.h), 1);
                st.useGPU = st.gpu.start(rt.W, rt.H, rt.dpr, extent, active ? .42 : 1);
            }
        }
        catch (err) {
            console.warn('WebGL 2', err);
            st.gpu = null;
        }
    }
    const engine = st.useGPU ? 'WebGL 2' : 'Painter 2D';
    if (st.backend !== engine)
        st.handlers.backend?.(st.backend = engine);
}
function stepAmbientClock(st, frameStart) {
    if (st.rt.svg)
        return;
    if (st.settings.ambient && !reducedMotion()) {
        const dtSec = st.ambientLastMs ? Math.min(.12, Math.max(0, (frameStart - st.ambientLastMs) / 1000)) : .016;
        st.ambient.step(dtSec);
    }
    st.ambientLastMs = frameStart;
}
function renderBodiesPass(st, ordered, active, poseSig, hasGrowth) {
    const { rt, settings } = st;
    const curPickKey = poseSig + '|' + (st.selected || '') + '|' + settings.cut;
    const recordPick = !rt.svg && (curPickKey !== st.pickedKey || hasGrowth);
    if (recordPick)
        st.buildingPicked = [];
    const structOpts = { settings, hover: st.hover, useGPU: st.useGPU, gpu: st.gpu, buildingPicked: st.buildingPicked };
    renderGhosts(rt, st.ghosts, active, structOpts);
    renderCityBodies(rt, ordered, active, collectStreetActors(rt, st.ambient, settings.ambient), recordPick, structOpts);
    if (recordPick)
        st.pickedKey = curPickKey;
    if (st.useGPU)
        st.gpu.finish(rt.ctx, rt.W, rt.H);
    if (!rt.svg)
        rt.ctx.globalAlpha = 1;
}
function drawLiveEffectsAndSchedule(st, byId, frameStart) {
    const { rt, settings } = st;
    clearTimeout(st.idle);
    st.handlers.zoom?.(zoomPercent(rt.s, st.base), rt.angle);
    const nowMs = performance.now();
    while (st.pulses.length && nowMs - st.pulses[0].t > 8000)
        st.pulses.shift();
    const gAnim = drawGrowthMarks(rt, st.growthMarks, byId, nowMs);
    const aAnim = drawActivityGlow(rt, st.activityGlow, byId, nowMs);
    const pAnim = drawPulses(rt, st.pulses, st.activityGlow, byId, nowMs);
    if (settings.loupe && st.mouse)
        drawLoupe(rt, st.canvas, st.mouse, settings);
    scheduleNextFrame(st, frameStart, nowMs, gAnim || aAnim || pAnim);
}
function drawFrame(st) {
    const { rt, settings } = st, frameStart = performance.now();
    rt.cosA = Math.cos(rt.angle);
    rt.sinA = Math.sin(rt.angle);
    rt.sinT = Math.sin(rt.tilt);
    rt.cosT = Math.cos(rt.tilt);
    rt.resetDash();
    if (!rt.svg) {
        rt.ctx.fillStyle = rt.pal().canvas;
        rt.ctx.fillRect(0, 0, rt.W, rt.H);
    }
    if (!st.data)
        return;
    const ordered = st.towers.slice().sort((a, b) => rt.depth(a) - rt.depth(b));
    const byId = new Map(ordered.map(b => [b.id, b])), active = byId.get(st.selected);
    for (const b of ordered) {
        const cut = b === active ? Math.max(1 / b.files.length, Math.round(settings.cut * b.files.length) / b.files.length) : 1;
        b.roof = rt.project([b.x, b.y, b.h * cut]);
    }
    resolveGpuPass(st, ordered, active);
    stepAmbientClock(st, frameStart);
    const poseSig = [st.cx.toFixed(2), st.cy.toFixed(2), rt.s.toFixed(4), rt.angle.toFixed(4), rt.tilt.toFixed(4), rt.W, rt.H, rt.dpr, st.dataVersion].join('|');
    const hasGrowth = st.ghosts.length > 0 || st.towers.some(b => b.changed);
    const gKey = [poseSig, settings.theme, st.selected || '', st.hover?.id || '', settings.cut, settings.links, +settings.names, +settings.ambient].join('|');
    renderGroundLayer(st, ordered, active, byId, gKey, hasGrowth);
    if (!rt.svg && settings.ambient)
        for (const craft of st.ambient.aircraft)
            drawAircraftShadow(rt, craft);
    renderBodiesPass(st, ordered, active, poseSig, hasGrowth);
    renderOverlayLayer(st, ordered, active, byId, gKey + '|' + (st.hover?.floor ?? ''), hasGrowth);
    if (!rt.svg && settings.ambient)
        for (const craft of st.ambient.aircraft)
            drawAircraftSky(rt, craft);
    if (rt.svg) {
        drawFlows(rt, st.trails, 0);
        return;
    }
    drawLiveEffectsAndSchedule(st, byId, frameStart);
}
function runGrowthAnimation(st, now) {
    const run = st.growthAnim;
    for (const b of st.towers)
        if (b.changed) {
            b.h = b.fromH;
            b.key = null;
        }
    const step = () => {
        if (run !== st.growthAnim)
            return;
        const { activeAny, nextGhosts } = advanceGrowthFrame(st.towers, st.ghosts, st.growthMarks, now, performance.now());
        st.ghosts = nextGhosts;
        st.repaint();
        if (activeAny) {
            requestAnimationFrame(step);
            return;
        }
        for (const b of st.towers)
            if (b.changed) {
                b.h = b.targetH;
                b.changed = false;
                b.key = null;
            }
        st.ghosts = [];
        st.repaint();
    };
    step();
}
export function city(canvas, handlers) {
    const settings = { links: 'selected', names: true, ambient: true, loupe: false, zMode: false, space: false, cut: 1, renderer: 'auto', theme: 'light' };
    const rt = createSurface(canvas.getContext('2d'), () => settings.theme);
    const st = {
        canvas, handlers, settings, rt, ambient: createAmbientWorld(),
        plan: null, data: null, network: null, manualTilt: false, towers: [], picked: [], selected: null, frame: null,
        base: 1, cx: 0, cy: 0, animation: 0, hover: null, mouse: null, gpu: undefined, useGPU: false, backend: null,
        growthAnim: 0, ghosts: [], ambientLastMs: 0, dataVersion: 0, frameCostMs: 6, pickedKey: '', buildingPicked: [],
        trails: [], idle: null, layer: null, groundCache: null, overlayCache: null,
        pulses: [], activityGlow: new Map(), growthMarks: new Map(),
        repaint() {
            if (st.frame)
                return;
            if (typeof document !== 'undefined' && document.hidden)
                st.frame = setTimeout(() => { st.frame = null; drawFrame(st); }, 0);
            else
                st.frame = requestAnimationFrame(() => { st.frame = null; drawFrame(st); });
        },
    };
    rt.project = ([x, y, z = 0]) => [st.cx + (x * rt.cosA - y * rt.sinA) * rt.s, st.cy + ((x * rt.sinA + y * rt.cosA) * rt.sinT - z * rt.cosT) * rt.s];
    const syncTrig = () => { rt.cosA = Math.cos(rt.angle); rt.sinA = Math.sin(rt.angle); rt.sinT = Math.sin(rt.tilt); rt.cosT = Math.cos(rt.tilt); };
    const projectAt = ([x, y, z = 0], inc) => [st.cx + (x * Math.cos(rt.angle) - y * Math.sin(rt.angle)) * rt.s, st.cy + ((x * Math.sin(rt.angle) + y * Math.cos(rt.angle)) * Math.sin(inc) - z * Math.cos(inc)) * rt.s];
    const invalidateCaches = () => { if (st.groundCache)
        st.groundCache.key = ''; if (st.overlayCache)
        st.overlayCache.key = ''; st.pickedKey = ''; };
    function travel(x, y, scale, animate = true, target = rt.tilt, heading = rt.angle) {
        const delta = wrapAngle(rt.angle - heading), initial = rt.tilt, start = performance.now(), id = ++st.animation;
        const arc = flight([st.cx, st.cy, rt.s], [x, y, scale], rt.W, rt.H);
        const instant = !animate || reducedMotion() || (typeof document !== 'undefined' && document.hidden);
        function move() {
            if (id !== st.animation)
                return;
            const t = instant ? 1 : (performance.now() - start) / arc.duration, left = Math.max(0, 1 - t) ** 5;
            rt.tilt = target + (initial - target) * left;
            rt.angle = wrapAngle(heading + delta * left);
            [st.cx, st.cy, rt.s] = arc.sample(t);
            syncTrig();
            st.repaint();
            if (t < 1)
                requestAnimationFrame(move);
        }
        move();
    }
    const fitPose = (heading, target, objects = [...st.towers, ...st.plan.districts, ...st.plan.plazas], group = false) => computeFitPose(rt.W, rt.H, rt.s, heading, target, objects, group);
    function fit(animate = true, heading = rt.angle) {
        if (!st.towers.length)
            return st.repaint();
        const goal = fitPose(heading, st.manualTilt ? rt.tilt : pitch);
        st.base = goal.scale;
        travel(goal.x, goal.y, st.base, animate, goal.target, heading);
    }
    function resize() {
        rt.W = canvas.clientWidth;
        rt.H = canvas.clientHeight;
        rt.dpr = Math.min(rt.W * rt.H > 2000000 ? 1.5 : 2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);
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
    function goTo(goal) {
        const k = goal.width ? Math.min(rt.W / goal.width, rt.H / goal.height) : 1;
        st.manualTilt = !!goal.manualTilt;
        st.hover = null;
        handlers.tip();
        travel(rt.W / 2 + k * (goal.x - (goal.width || rt.W) / 2), rt.H / 2 + k * (goal.y - (goal.height || rt.H) / 2), k * goal.scale, true, goal.target, goal.heading);
    }
    function focus(id) {
        const b = st.towers.find(t => t.id === id);
        if (!b)
            return;
        const target = st.manualTilt ? rt.tilt : .56, { x, y, scale } = framing(rt.W, rt.H, b, target, 292 / 326);
        const [u, v] = projectAt([b.x, b.y, .45 * b.h], target);
        st.hover = null;
        handlers.tip();
        travel(x - (u - st.cx) * scale / rt.s, y - (v - st.cy) * scale / rt.s, scale, true, target);
    }
    function zoom(f, x = rt.W * .46, y = rt.H * .5) {
        st.animation++;
        const scale = clamp(rt.s * f, .06, Math.max(90, 1.12 * Math.max(60, st.base * 20)));
        const target = st.manualTilt ? rt.tilt : zoomPitch(scale, st.base);
        st.cx = x + (st.cx - x) * scale / rt.s;
        st.cy = y + (st.cy - y) * scale / rt.s * Math.sin(target) / Math.sin(rt.tilt);
        rt.tilt = target;
        rt.s = scale;
        syncTrig();
        st.repaint();
    }
    function orbitPivot() {
        const b = st.selected && st.towers.find(t => t.id === st.selected);
        if (b) {
            const pt = [b.x, b.y, .45 * b.h], [x, y] = rt.project(pt);
            if (x >= 0 && x <= rt.W && y >= 0 && y <= rt.H)
                return pt;
        }
        const dx = (rt.W * .5 - st.cx) / rt.s, dy = (rt.H * .532 - st.cy) / rt.s / Math.sin(rt.tilt);
        return [dx * Math.cos(rt.angle) + dy * Math.sin(rt.angle), -dx * Math.sin(rt.angle) + dy * Math.cos(rt.angle), 0];
    }
    function turn(pivot, delta, v) {
        const [x, y] = rt.project(pivot);
        if (v)
            st.manualTilt = true;
        rt.angle = wrapAngle(rt.angle + delta);
        rt.tilt = clamp(rt.tilt + v, .18, 1.42);
        syncTrig();
        const [u, w] = rt.project(pivot);
        st.cx += x - u;
        st.cy += y - w;
        st.repaint();
    }
    function coast(drag) {
        let last = performance.now();
        const motion = releaseOrbit(rt.angle, drag.velocity, (last - drag.time) / 1000, drag.free);
        if (reducedMotion()) {
            if (motion.remaining)
                turn(drag.pivot, motion.remaining, 0);
            return;
        }
        const id = ++st.animation;
        function tick(now) {
            if (id !== st.animation)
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
    function set(d, id) {
        const prevTowers = new Map(st.towers.map(t => [t.id, t])), initial = !st.plan || !st.towers.length;
        st.data = d;
        st.selected = id;
        st.hover = null;
        st.plan = layout(st.data.buildings, st.plan, handlers.name());
        st.network = routes(st.data.buildings, st.data.links);
        const now = performance.now(), canAnimate = !initial && !reducedMotion() && !(typeof document !== 'undefined' && document.hidden) && typeof requestAnimationFrame === 'function';
        const built = buildNextTowers(st.data, st.plan, prevTowers, initial, canAnimate, now, st.growthMarks);
        st.towers = built.towers;
        st.ghosts = built.ghosts;
        st.ambient.syncCity(st.plan, st.towers, st.data.links);
        st.dataVersion++;
        invalidateCaches();
        st.growthAnim++;
        if (initial) {
            fit(false);
            st.repaint();
            return;
        }
        if (!built.needsGrowth || !canAnimate) {
            st.repaint();
            return;
        }
        runGrowthAnimation(st, now);
    }
    function vector() {
        rt.svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + rt.W + ' ' + rt.H + '" width="' + rt.W + '" height="' + rt.H + '" stroke-linejoin="round"><rect width="100%" height="100%" fill="' + rt.pal().canvas + '"/>'];
        const previous = st.trails;
        try {
            drawFrame(st);
            return rt.svg.join('') + '</svg>';
        }
        finally {
            rt.svg = null;
            st.trails = previous;
        }
    }
    bindCanvasInput(canvas, {
        getState: () => ({ angle: rt.angle, s: rt.s, cx: st.cx, cy: st.cy, selected: st.selected, hover: st.hover, towers: st.towers, settings }),
        setMouse: pt => { st.mouse = pt; }, setHover: h => { st.hover = h; }, panBy: (dx, dy) => { st.cx += dx; st.cy += dy; st.repaint(); },
        cancelAnim: () => { st.animation++; }, orbitPivot, turn, coast, travel, zoom,
        rotate: (delta, v = 0) => { st.animation++; turn(orbitPivot(), delta, v); },
        focus, fit, hit: (x, y) => hitTestPicked(st.picked, st.selected, x, y), repaint: st.repaint, reducedMotion, handlers,
    });
    new ResizeObserver(resize).observe(canvas);
    resize();
    return {
        set, zoom, fit, focus, vector, goTo,
        rotate(delta, v = 0) { st.animation++; turn(orbitPivot(), delta, v); },
        pose: () => ({ x: st.cx, y: st.cy, scale: rt.s, heading: rt.angle, target: rt.tilt, manualTilt: st.manualTilt, width: rt.W, height: rt.H }),
        tourStops: () => st.towers.length ? computeTourStops(rt.W, rt.H, yaw, pitch, st.towers, fitPose(yaw, pitch)) : [],
        zoomHere() { const [x, y] = st.mouse || [rt.W / 2, rt.H / 2]; const scale = Math.min(64, rt.s * 2.8); travel(rt.W / 2 + (st.cx - x) * scale / rt.s, rt.H / 2 + (st.cy - y) * scale / rt.s, scale); },
        inFrame(id) { const b = st.towers.find(t => t.id === id); if (!b)
            return false; const [x, y] = rt.project([b.x, b.y, .45 * b.h]); return Math.abs(x - rt.W / 2) < .35 * rt.W && Math.abs(y - rt.H / 2) < .35 * rt.H; },
        home() { st.manualTilt = false; fit(true, yaw); },
        frameGroup(ids) { const group = st.towers.filter(b => ids.includes(b.id)); if (group.length)
            goTo({ ...fitPose(rt.angle, rt.tilt, group, true), manualTilt: st.manualTilt }); },
        cancel() { st.animation++; },
        pan(dx, dy) { st.animation++; st.cx += dx; st.cy += dy; st.repaint(); },
        choose(id) { st.selected = id; st.repaint(); },
        configure(options) { Object.assign(settings, options); st.repaint(); },
        timelineState(state = {}) {
            if (typeof state.playing === 'boolean')
                st.ambient.setTimelinePlaying(state.playing);
            if (typeof state.scrubDelta === 'number' && state.scrubDelta !== 0)
                st.ambient.onTimelineScrub(state.scrubDelta);
            if (settings.ambient)
                st.repaint();
        },
        ambientInfo: () => ({ pedestrians: st.ambient.pedestrians.length, vehicles: st.ambient.vehicles.length, aircraft: st.ambient.aircraft.map(c => ({ kind: c.kind, z: c.z, alpha: c.alpha })) }),
        clearEvents() { st.pulses.length = 0; st.activityGlow.clear(); st.repaint(); },
        event(e) {
            const id = activityTarget(st.data, e.path);
            if (!id)
                return;
            if (st.pulses.length === 14)
                st.pulses.shift();
            const now = performance.now(), prevGlow = st.activityGlow.get(id);
            st.activityGlow.set(id, { kind: e.kind || 'read', t: now, hits: prevGlow && now - prevGlow.t < 9000 ? prevGlow.hits + 1 : 1 });
            st.pulses.push({ ...e, id, life: ['read', 'search'].includes(e.kind) ? 8000 : 4200, t: now });
            st.repaint();
            return id;
        },
    };
}
