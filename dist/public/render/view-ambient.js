// 城市动态配景绘制：行人、道路车辆、空中飞行器与地面投影。
import { aircraftGeometry, vehicleGeometry } from "../city/ambient.js";
import { clamp } from "./view-types.js";
export function drawPersonAt(rt, u, v, scalePx) {
    const p = rt.pal();
    const pt = (dx, z) => rt.project([u + dx, v, z]);
    const inkA = p.dark ? 'rgba(180,210,240,0.72)' : 'rgba(68,64,58,0.72)';
    const coat = p.dark ? 'rgba(138,184,230,0.82)' : 'rgba(88,78,68,0.82)';
    rt.path([pt(-.085, 0), pt(0, .42), pt(.085, 0)], null, inkA, .8);
    rt.path([pt(0, .36), pt(0, .72)], null, coat, clamp(.11 * scalePx, .9, 2.2));
    const head = pt(0, .84);
    rt.circle2d(head[0], head[1], clamp(.065 * scalePx, .8, 2.1), inkA, null, 0);
    rt.path([pt(-.13, .40), pt(0, .66), pt(.13, .44)], null, inkA, .68);
}
export function drawPedestrian(rt, ped, scalePx) {
    if (ped.alpha <= .02)
        return;
    if (ped.portal && ped.phase !== 'travel') {
        const outD = (ped.x - ped.portal.doorX) * ped.portal.outX + (ped.y - ped.portal.doorY) * ped.portal.outY;
        if (outD < -.05)
            return;
    }
    const p = rt.pal();
    const [sx, sy] = rt.project([ped.x, ped.y, 0]);
    if (sx < -24 || sx > rt.W + 24 || sy < -24 || sy > rt.H + 24)
        return;
    const swing = ped.pauseLeft > 0 ? 0 : Math.sin(ped.stride) * .11;
    const hx = ped.dx, hy = ped.dy;
    const sideX = -hy, sideY = hx;
    const pt = (along, side, z) => rt.project([ped.x + hx * along + sideX * side, ped.y + hy * along + sideY * side, z]);
    const inkA = p.ambient.pedInk;
    const coat = p.ambient.pedCoats[ped.variant] || p.ambient.pedCoats[0];
    rt.ctx.save();
    rt.ctx.globalAlpha *= ped.alpha;
    const sh = rt.project([ped.x + .06, ped.y + .07, 0]);
    rt.circle2d(sh[0], sh[1], clamp(.09 * scalePx, 1.1, 2.8), p.shadow, null, 0);
    rt.path([pt(-swing, -.04, 0), pt(0, 0, .40), pt(swing, .04, 0)], null, inkA, clamp(.065 * scalePx, .75, 1.25));
    rt.path([pt(0, 0, .35), pt(0, 0, .72)], null, coat, clamp(.115 * scalePx, 1.0, 2.3));
    const head = pt(0, 0, .85);
    rt.circle2d(head[0], head[1], clamp(.068 * scalePx, .85, 2.2), inkA, null, 0);
    rt.path([pt(swing * .85, -.11, .42), pt(0, 0, .66), pt(-swing * .85, .11, .44)], null, inkA, clamp(.055 * scalePx, .62, 1.05));
    rt.ctx.restore();
}
export function drawVehicle(rt, v) {
    if (v.alpha <= .02)
        return;
    const [sx, sy] = rt.project([v.x, v.y, 0]);
    if (sx < -40 || sx > rt.W + 40 || sy < -40 || sy > rt.H + 40)
        return;
    const p = rt.pal(), amb = p.ambient;
    const geom = vehicleGeometry(v);
    if (!geom.fills.length && !geom.strokes.length && !geom.headlights.length && !geom.taillights.length && !geom.riderHead)
        return;
    const accent = amb.vehAccents[v.variant] || amb.vehAccents[0];
    rt.ctx.save();
    rt.ctx.globalAlpha *= v.alpha;
    if (geom.shadow.length >= 3)
        rt.path(geom.shadow.map(rt.project), p.shadow, null, 0, [], true);
    const fillMap = {
        top: amb.vehBodyTop,
        side: amb.vehBodySide,
        glass: amb.vehGlass,
        accent,
    };
    for (const f of geom.fills)
        rt.path(f.points.map(rt.project), fillMap[f.shade], null, 0, [], true);
    const lineScale = clamp(rt.s / 12, .6, 1.25);
    for (const st of geom.strokes) {
        rt.path(st.points.map(rt.project), null, st.accent ? accent : amb.vehInk, st.width * lineScale, [], !!st.closed);
    }
    if (geom.riderHead) {
        const [rxPt, ryPt] = rt.project(geom.riderHead);
        const headR = clamp(rt.s * .068, .95, 2.2);
        rt.circle2d(rxPt, ryPt, headR, v.kind === 'cyclist' ? amb.pedInk : accent, amb.vehInk, .45);
    }
    const dotR = clamp(rt.s * .055, .85, 1.8);
    for (const hpt of geom.headlights) {
        const [hx, hy] = rt.project(hpt);
        rt.circle2d(hx, hy, dotR, amb.vehHeadlight, null, 0);
    }
    for (const tpt of geom.taillights) {
        const [tx, ty] = rt.project(tpt);
        rt.circle2d(tx, ty, dotR * .88, amb.vehTaillight, null, 0);
    }
    rt.ctx.restore();
}
export function drawAircraftShadow(rt, craft) {
    if (craft.alpha <= .02)
        return;
    const geom = aircraftGeometry(craft);
    if (geom.shadow.length < 3)
        return;
    const p = rt.pal();
    rt.ctx.save();
    rt.ctx.globalAlpha = craft.alpha * p.ambient.craftShadowAlpha;
    rt.path(geom.shadow.map(rt.project), p.shadow, null, 0, [], true);
    rt.ctx.restore();
}
export function drawAircraftSky(rt, craft) {
    if (craft.alpha <= .02)
        return;
    const geom = aircraftGeometry(craft);
    const p = rt.pal();
    const [cxPt, cyPt] = rt.project([craft.x, craft.y, craft.z]);
    if (cxPt < -180 || cxPt > rt.W + 180 || cyPt < -180 || cyPt > rt.H + 180)
        return;
    rt.ctx.save();
    for (const trail of geom.trails) {
        const proj = trail.map(rt.project);
        const n = proj.length;
        const baseCol = craft.kind === 'jet' ? p.ambient.craftTrailJet : p.ambient.craftTrailLine;
        const baseW = craft.kind === 'jet' ? clamp(rt.s * .10, 1.0, 2.4) : clamp(rt.s * .06, .65, 1.25);
        for (let i = 0; i < n - 1; i++) {
            const frac = (i + 1) / n;
            const segAlpha = craft.alpha * frac * frac * (craft.kind === 'jet' ? .48 : .34);
            if (segAlpha <= .01)
                continue;
            rt.path([proj[i], proj[i + 1]], null, baseCol + segAlpha.toFixed(3) + ')', baseW * (.45 + .55 * frac), craft.kind === 'jet' ? [] : [3, 3]);
        }
    }
    rt.ctx.globalAlpha = craft.alpha;
    const fillMap = {
        top: p.ambient.craftFillTop,
        side: p.ambient.craftFillSide,
        accent: p.ambient.craftFillAccent,
    };
    for (const f of geom.fills)
        rt.path(f.points.map(rt.project), fillMap[f.shade], null, 0, [], true);
    for (const st of geom.strokes) {
        rt.path(st.points.map(rt.project), null, st.accent ? p.ambient.craftAccent : p.ambient.craftInk, st.width, st.dashed || [], !!st.closed);
    }
    rt.ctx.restore();
}
export function collectStreetActors(rt, ambient, enabled) {
    const list = [];
    if (rt.svg || !enabled)
        return list;
    const actorDepth = (item) => {
        const baseD = rt.depth(item);
        if (item.portal && item.phase !== 'travel') {
            const faceFacing = item.portal.outX * rt.sinA + item.portal.outY * rt.cosA;
            const bDepth = item.portal.bx * rt.sinA + item.portal.by * rt.cosA;
            return faceFacing > 0 ? Math.max(baseD, bDepth + .002) : Math.min(baseD, bDepth - .002);
        }
        return baseD;
    };
    if (rt.s > 3.6)
        for (const ped of ambient.pedestrians)
            list.push({ kind: 'ped', d: actorDepth(ped), item: ped });
    if (rt.s > 2.2)
        for (const veh of ambient.vehicles)
            list.push({ kind: 'veh', d: actorDepth(veh), item: veh });
    list.sort((a, b) => a.d - b.d);
    return list;
}
