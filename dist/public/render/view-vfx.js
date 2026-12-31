// 实时动态特效绘制：流光依赖包、Git 生长脚手架、AI 活动光环、多 Agent 脉冲与放大镜。
import { clamp, corner, isoRing } from "./view-types.js";
export function drawFlows(rt, trails, time) {
    for (const { start, end, control, color, phase } of trails) {
        const t = (time / 4500 + phase) % 1;
        const at = (k) => start.map((v, i) => v * (1 - k) ** 2 + 2 * control[i] * k * (1 - k) + end[i] * k * k);
        const pt = at(t), r = clamp(.42 * rt.s, 1.8, 4.6);
        for (let j = 0; j < 4; j++) {
            const a = Math.max(0, t - (j + 1) * .033), b = Math.max(0, t - j * .033);
            if (a === b)
                continue;
            rt.path([at(a), at((a + b) / 2), at(b)], null, color + ['92', '70', '4d', '30'][j], r);
        }
        const [x, y] = pt;
        const [u, v] = at(t + .001), d = Math.hypot(u - x, v - y);
        if (!d)
            continue;
        const dx = r * (u - x) / d, dy = r * (v - y) / d;
        rt.path([[x - 1.5 * dx - dy, y - 1.5 * dy + dx], [x + 1.4 * dx, y + 1.4 * dy], [x - 1.5 * dx + dy, y - 1.5 * dy - dx]], color + 'e0');
    }
}
export function drawGrowthMarks(rt, growthMarks, byId, nowMs) {
    const p = rt.pal();
    let active = false;
    for (const [bid, m] of growthMarks) {
        const age = nowMs - m.t;
        if (age > m.dur) {
            growthMarks.delete(bid);
            continue;
        }
        const b = byId.get(bid);
        if (!b)
            continue;
        active = true;
        const u = clamp(age / m.dur, 0, 1), fade = 1 - u;
        const rx = b.w * .62 + u * Math.max(b.w, b.d) * .55;
        const ry = b.d * .62 + u * Math.max(b.w, b.d) * .55;
        rt.ctx.save();
        if (m.kind === 'birth') {
            const c = p.vfx.read;
            rt.ctx.globalAlpha = fade * .85;
            rt.path(isoRing(rt, b.x, b.y, 0, rx, ry), null, c, 1.35, [], true);
            const scafB = corner(b, .12, 0).map(rt.project), scafT = corner(b, .12, b.targetH).map(rt.project);
            for (let i = 0; i < 4; i++)
                rt.path([scafB[i], scafT[i]], null, c + '88', .7, [2.5, 2.5]);
            rt.path(scafT, null, c + '99', .75, [3, 3], true);
            if (fade > .15)
                rt.badge('+NEW', b.roof[0] + 6, b.roof[1] - 12, c, 700, true);
        }
        else if (m.kind === 'grow') {
            const c = p.vfx.write;
            rt.ctx.globalAlpha = fade * .75;
            const scanZ = m.fromH + (m.targetH - m.fromH) * u;
            rt.path(corner(b, .05, scanZ).map(rt.project), c + '24', c, 1.1, [], true);
            rt.path(isoRing(rt, b.x, b.y, 0, rx * .85, ry * .85), null, c + '99', .95, [3, 2], true);
        }
        else if (m.kind === 'shrink') {
            rt.ctx.globalAlpha = fade * .6;
            rt.path(corner(b, .08, b.h).map(rt.project), null, p.cycle, 1, [3, 3], true);
        }
        else if (m.kind === 'diff') {
            const c = b.files.some((f) => f.status === 'A') ? p.vfx.read : p.vfx.write;
            rt.ctx.globalAlpha = fade * .55;
            rt.path(corner(b, .15, 0).map(rt.project), c + '1e', c, 1.05, [], true);
        }
        rt.ctx.restore();
    }
    return active;
}
export function drawActivityGlow(rt, activityGlow, byId, nowMs) {
    const p = rt.pal();
    let active = false;
    for (const [bid, entry] of activityGlow) {
        const age = nowMs - entry.t;
        if (age > 9000) {
            activityGlow.delete(bid);
            continue;
        }
        const b = byId.get(bid);
        if (!b)
            continue;
        active = true;
        const fade = 1 - age / 9000;
        const glowColor = p.vfx[entry.kind] || p.vfx.read;
        const boost = Math.min(1.5, 1 + (entry.hits - 1) * .18);
        rt.ctx.save();
        rt.ctx.globalAlpha = fade * .58 * Math.min(1, boost * .75);
        rt.path(corner(b, .18).map(rt.project), glowColor + '24', glowColor, 1.05 * boost, [], true);
        if (entry.hits > 1)
            rt.path(isoRing(rt, b.x, b.y, 0, b.w * .68, b.d * .68), null, glowColor + '88', .8, [3, 3], true);
        rt.ctx.restore();
    }
    return active;
}
function drawAgentArc(rt, prev, x, y, color, age, fade) {
    const ctrl = [(prev[0] + x) / 2, Math.min(prev[1], y) - 42];
    rt.ctx.save();
    rt.ctx.globalAlpha = Math.max(.35, fade);
    rt.path([prev, ctrl, [x, y]], null, color + 'a8', 1.45, [4, 3], false, true);
    const dx = x - ctrl[0], dy = y - ctrl[1], dl = Math.max(.1, Math.hypot(dx, dy));
    const ux = dx / dl * 5, uy = dy / dl * 5;
    rt.path([[x - ux - uy * .55, y - uy + ux * .55], [x, y], [x - ux + uy * .55, y - uy - ux * .55]], color + 'dc');
    const pk = (age / 680) % 1;
    const at = (u) => [
        prev[0] * (1 - u) ** 2 + 2 * ctrl[0] * u * (1 - u) + x * u * u,
        prev[1] * (1 - u) ** 2 + 2 * ctrl[1] * u * (1 - u) + y * u * u,
    ];
    for (let j = 0; j < 4; j++) {
        const a = Math.max(0, pk - (j + 1) * .05), cPt = Math.max(0, pk - j * .05);
        if (a < cPt)
            rt.path([at(a), at((a + cPt) / 2), at(cPt)], null, color + ['ee', 'b4', '78', '40'][j], 3.1 - j * .55);
    }
    const head = at(pk);
    rt.circle2d(head[0], head[1], 2.4, color, null, 0);
    rt.ctx.restore();
}
function drawPulseEffect(rt, pulse, b, color, age, k, fade) {
    const [x, y] = b.roof;
    const rx = b.w * .62 + k * Math.max(b.w, b.d) * .65;
    const ry = b.d * .62 + k * Math.max(b.w, b.d) * .65;
    rt.ctx.save();
    if (pulse.kind === 'read') {
        const scanZ = b.h * (.5 + .48 * Math.cos(age / 240));
        rt.ctx.globalAlpha = fade * .82;
        rt.path(corner(b, .06, scanZ).map(rt.project), color + '26', color, 1.25, [], true);
        rt.ctx.globalAlpha = fade * .45;
        rt.path([[x, y], [x, Math.max(18, y - 48)]], null, color, 2.1, [3, 3]);
        rt.ctx.globalAlpha = (1 - k) * fade * .9;
        rt.path(isoRing(rt, b.x, b.y, 0, rx, ry), null, color, 1.4, [], true);
    }
    else if (pulse.kind === 'edit' || pulse.kind === 'write') {
        rt.ctx.globalAlpha = fade * .78;
        rt.path(corner(b, .04, b.h).map(rt.project), color + '2c', color, 1.45, [], true);
        const sb = corner(b, .08, 0).map(rt.project), st = corner(b, .08, b.h).map(rt.project);
        rt.ctx.globalAlpha = fade * .42;
        for (let i = 0; i < 4; i++)
            rt.path([sb[i], st[i]], null, color, .8, [2.5, 2.5]);
        for (let i = 0; i < 3; i++) {
            const sp = ((age / 700) + i * .33) % 1;
            rt.ctx.globalAlpha = (1 - sp) * fade * .95;
            rt.circle2d(x + (i - 1) * 9 * Math.sin(sp * Math.PI), y - 6 - sp * 34, 1.9 - sp * .8, color, null, 0);
        }
        rt.ctx.globalAlpha = (1 - k) * fade * .9;
        rt.path(isoRing(rt, b.x, b.y, 0, rx, ry), null, color, 1.6, [], true);
        const k2 = (k + .5) % 1;
        rt.ctx.globalAlpha = (1 - k2) * fade * .6;
        rt.path(isoRing(rt, b.x, b.y, 0, b.w * .55 + k2 * Math.max(b.w, b.d) * .55, b.d * .55 + k2 * Math.max(b.w, b.d) * .55), null, color, 1, [], true);
    }
    else if (pulse.kind === 'search') {
        const a0 = (age / 240) % (Math.PI * 2), rad = Math.max(b.w, b.d) * .82, rz = b.h * .55;
        const wedge = [rt.project([b.x, b.y, rz])];
        for (let i = 0; i <= 8; i++) {
            const ang = a0 + i * Math.PI * .65 / 8;
            wedge.push(rt.project([b.x + rad * Math.cos(ang), b.y + rad * Math.sin(ang), rz]));
        }
        rt.ctx.globalAlpha = fade * .78;
        rt.path(wedge, color + '28', color, 1.3, [], true);
        rt.ctx.globalAlpha = fade * .48;
        rt.path(isoRing(rt, b.x, b.y, rz, rad, rad), null, color, .95, [3, 4], true);
    }
    else if (pulse.kind === 'command') {
        const dr = Math.max(b.w, b.d) * (.65 + k * .95);
        const dia = [[b.x - dr, b.y, 0], [b.x, b.y - dr, 0], [b.x + dr, b.y, 0], [b.x, b.y + dr, 0]].map(rt.project);
        rt.ctx.globalAlpha = (1 - k) * fade * .92;
        rt.path(dia, color + '20', color, 1.75, [], true);
        rt.ctx.globalAlpha = fade * .55;
        rt.path([rt.project([b.x, b.y, 0]), [x, Math.max(16, y - 54)]], null, color, 2.4, [4, 3]);
    }
    else {
        rt.ctx.globalAlpha = (1 - k) * fade * .92;
        rt.path(isoRing(rt, b.x, b.y, b.h, rx * .8, ry * .8), null, color, 1.65, [], true);
        rt.ctx.globalAlpha = fade * .82;
        rt.path([[x - 10, y], [x + 10, y]], null, color, 1.2);
        rt.path([[x, y - 10], [x, y + 10]], null, color, 1.2);
        const orb = rt.project([b.x + b.w * .65 * Math.cos(age / 180), b.y + b.d * .65 * Math.sin(age / 180), b.h]);
        rt.circle2d(orb[0], orb[1], 2.4, color, null, 0);
    }
    rt.ctx.restore();
}
export function drawPulses(rt, pulses, activityGlow, byId, nowMs) {
    const p = rt.pal();
    const byAgent = new Map();
    let active = false;
    for (const pulse of pulses) {
        const age = nowMs - pulse.t;
        if (age > pulse.life)
            continue;
        const b = byId.get(pulse.id);
        if (!b)
            continue;
        active = true;
        const [x, y] = b.roof, k = (age % 1100) / 1100, fade = Math.max(0, 1 - age / pulse.life);
        const color = p.vfx[pulse.kind] || p.vfx.read;
        const agentKey = pulse.agent || 'default';
        const prev = byAgent.get(agentKey);
        if (prev && (prev[0] !== x || prev[1] !== y))
            drawAgentArc(rt, prev, x, y, color, age, fade);
        byAgent.set(agentKey, [x, y]);
        drawPulseEffect(rt, pulse, b, color, age, k, fade);
        const hits = activityGlow.get(pulse.id)?.hits || 1;
        const labels = { read: '[READ]', edit: '[WRITE ^]', write: '[WRITE ^]', search: '[SEARCH]', command: '[CMD]', agent: '[AGENT]' };
        const baseTag = labels[pulse.kind] || pulse.action;
        rt.badge(hits > 1 ? `${baseTag} ×${hits}` : baseTag, x + 6, y - 14, color, 700, true);
    }
    return active;
}
export function drawLoupe(rt, canvas, mouse, settings) {
    const p = rt.pal();
    const [x, y] = mouse, r = 92;
    rt.ctx.save();
    rt.ctx.beginPath();
    rt.ctx.arc(x, y, r, 0, 2 * Math.PI);
    rt.ctx.clip();
    rt.ctx.drawImage(canvas, (x - r / 2) * rt.dpr, (y - r / 2) * rt.dpr, r * rt.dpr, r * rt.dpr, x - r, y - r, 2 * r, 2 * r);
    rt.ctx.strokeStyle = p.selectWarn + '88';
    rt.ctx.lineWidth = .8;
    rt.ctx.setLineDash([3, 3]);
    rt.ctx.beginPath();
    rt.ctx.moveTo(x - r, y);
    rt.ctx.lineTo(x + r, y);
    rt.ctx.moveTo(x, y - r);
    rt.ctx.lineTo(x, y + r);
    rt.ctx.stroke();
    rt.ctx.restore();
    rt.ctx.save();
    rt.ctx.beginPath();
    rt.ctx.arc(x, y, r, 0, 2 * Math.PI);
    rt.ctx.strokeStyle = p.ink;
    rt.ctx.lineWidth = 2.4;
    rt.ctx.stroke();
    rt.ctx.beginPath();
    rt.ctx.arc(x, y, r - 4, 0, 2 * Math.PI);
    rt.ctx.strokeStyle = p.selectWarn + 'b0';
    rt.ctx.lineWidth = .8;
    rt.ctx.stroke();
    rt.ctx.restore();
    rt.badge('2.0×', x - 14, y - r - 8, p.ink, 700, true);
    if (settings.zMode)
        rt.badge('Enter 飞入 · 松开退出', x - 52, y + r + 12, p.selectWarn, 650, true);
}
