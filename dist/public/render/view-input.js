// 城市交互输入绑定（拖拽轨道、平移、捏合缩放、滚轮与点击拾取）与相机巡游计算。
import { overview, orbitStep } from "./camera.js";
import { clamp, corner, len } from "./view-types.js";
export function computeFitPose(W, H, s, heading, target, objects, group = false) {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const b of objects) {
        for (const [u, v, z] of b.h ? [...corner(b), ...corner(b, 0, 1.1 * b.h)] : corner(b)) {
            const x = u * Math.cos(heading) - v * Math.sin(heading);
            const y = (u * Math.sin(heading) + v * Math.cos(heading)) * Math.sin(target) - z * Math.cos(target);
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
        }
    }
    if (group) {
        const scale = Math.min(s, W * .72 / (right - left + 12), H * .68 / (bottom - top + 12));
        return { x: W / 2 - scale * (left + right) / 2, y: H / 2 - scale * (top + bottom) / 2, scale, heading, target };
    }
    return { ...overview(W, H, { left, right, top, bottom }), heading, target };
}
export function computeTourStops(W, H, yaw, pitch, towers, start) {
    if (!towers.length)
        return [];
    const stops = [start];
    const views = [
        [.52, .36, .55, b => b.h],
        [1.45, .77, .55, b => b.fanIn + b.fanOut],
        [2.30, .56, .55, b => 100 - b.score.aai + (b.cycle.length ? 25 : 0)],
        [1.10, .68, .32, b => b.churn],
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
function handleDragMove(e, ds, ctrl) {
    const x = e.clientX, y = e.clientY;
    ds.touches.set(e.pointerId, [x, y]);
    if (ds.touches.size === 2) {
        const [a, b] = ds.touches.values(), d = len(a, b);
        if (ds.lastPinch)
            ctrl.zoom(d / ds.lastPinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        ds.lastPinch = d;
        return;
    }
    const dx = x - ds.drag.x, dy = y - ds.drag.y;
    if (!ds.drag.started && Math.hypot(dx, dy) < 4)
        return;
    if (!ds.drag.started)
        ctrl.setHover(null);
    const now = performance.now(), dt = Math.max(1, now - ds.drag.time);
    ds.drag.vx = dx / dt;
    ds.drag.vy = dy / dt;
    ds.drag.time = now;
    ds.drag.started = true;
    ds.drag.x = x;
    ds.drag.y = y;
    if (ds.drag.orbit) {
        ds.drag.pivot ??= ctrl.orbitPivot();
        ds.drag.free = e.altKey;
        const [da, dv] = orbitStep(ctrl.getState().angle, dx, dy, dt / 1000, ds.drag.velocity, ds.drag.free);
        ctrl.turn(ds.drag.pivot, da, dv);
    }
    else
        ctrl.panBy(dx, dy);
}
function handleHoverMove(canvas, x, y, ctrl) {
    const st = ctrl.getState(), h = ctrl.hit(x, y);
    if (h?.id !== st.hover?.id || h?.floor !== st.hover?.floor || st.settings.loupe) {
        ctrl.setHover(h);
        ctrl.repaint();
    }
    canvas.style.cursor = h ? 'pointer' : 'grab';
    const b = h && st.towers.find((t) => t.id === h.id);
    ctrl.handlers.tip?.(b?.files[h?.floor], x, y);
}
function handlePointerEnd(e, ds, ctrl) {
    ds.touches.delete(e.pointerId);
    if (!ds.drag)
        return;
    if (ds.touches.size) {
        [ds.drag.x, ds.drag.y] = ds.touches.values().next().value;
        return;
    }
    const st = ctrl.getState(), drag = ds.drag;
    ds.drag = null;
    if (!drag.started && drag.primary) {
        const h = ctrl.hit(e.clientX, e.clientY);
        if (h?.file)
            ctrl.handlers.file(h.file);
        else if (h && h.id === st.selected && e.altKey)
            ctrl.handlers.file(st.towers.find((t) => t.id === h.id).files[h.floor].path);
        else
            ctrl.handlers.select(h?.id || null, !!h);
    }
    else if (drag.started && drag.orbit && drag.pivot) {
        ctrl.coast(drag);
    }
    else if (drag.started && !drag.orbit && !ctrl.reducedMotion() && performance.now() - drag.time < 60 && Math.hypot(drag.vx, drag.vy) > .3) {
        ctrl.travel(st.cx + clamp(drag.vx * 95, -270, 270), st.cy + clamp(drag.vy * 95, -270, 270), st.s);
    }
}
export function bindCanvasInput(canvas, ctrl) {
    const ds = { drag: null, touches: new Map() };
    canvas.oncontextmenu = (e) => e.preventDefault();
    canvas.onpointerdown = (e) => {
        ctrl.cancelAnim();
        canvas.setPointerCapture(e.pointerId);
        ds.touches.set(e.pointerId, [e.clientX, e.clientY]);
        const primary = e.button === 0 && !e.shiftKey && !ctrl.getState().settings.space;
        ds.drag = { x: e.clientX, y: e.clientY, started: false, primary, orbit: primary && e.pointerType !== 'touch', velocity: { x: 0, y: 0 }, time: performance.now() };
        if (ds.touches.size === 2) {
            const [a, b] = [...ds.touches.values()];
            ds.lastPinch = len(a, b);
            ds.drag.started = true;
        }
        ctrl.handlers.tip?.();
    };
    canvas.onpointermove = (e) => {
        ctrl.setMouse([e.clientX, e.clientY]);
        if (ds.drag)
            handleDragMove(e, ds, ctrl);
        else
            handleHoverMove(canvas, e.clientX, e.clientY, ctrl);
    };
    canvas.onpointerup = (e) => handlePointerEnd(e, ds, ctrl);
    canvas.onpointercancel = () => { ds.touches.clear(); ds.drag = null; };
    canvas.ondblclick = (e) => { const h = ctrl.hit(e.clientX, e.clientY); if (h)
        ctrl.focus(h.id);
    else
        ctrl.fit(); };
    canvas.onpointerleave = () => { ctrl.setHover(null); ctrl.setMouse(null); ctrl.handlers.tip?.(); ctrl.repaint(); };
    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        ctrl.handlers.tip?.();
        if (e.shiftKey)
            ctrl.rotate((e.deltaX || e.deltaY) * .005);
        else
            ctrl.zoom(Math.exp(-clamp(e.deltaY, -110, 110) * (e.ctrlKey ? .012 : .002)), e.clientX, e.clientY);
    }, { passive: false });
}
