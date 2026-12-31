// 单栋建筑正交相对投影缓存、紧凑位图精灵绘制与 GPU 渲染路径。
import { building, family } from "../city/architecture.js";
export function buildBuildingProj(rt, b, active, cut, detail) {
    const projKey = [b.key, rt.s.toFixed(4), rt.angle.toFixed(4), rt.tilt.toFixed(4)].join('|');
    if (b.proj && b.proj.key === projKey)
        return b.proj;
    const kind = family(b.language);
    const translucent = kind === 'glass' || kind === 'bauhaus' || kind === 'helix' || kind === 'rotunda' || kind === 'dome';
    const back = [], front = [], lineEntries = [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const projectRel = ([x, y, z = 0]) => {
        const px = (x * rt.cosA - y * rt.sinA) * rt.s;
        const py = ((x * rt.sinA + y * rt.cosA) * rt.sinT - z * rt.cosT) * rt.s;
        const vz = (x * rt.sinA + y * rt.cosA) * rt.cosT + z * rt.sinT;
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
    const midZ = (b.h * cut * .5) * rt.sinT;
    back.sort((a, c) => a.z - c.z);
    front.sort((a, c) => a.z - c.z);
    lineEntries.sort((a, c) => a.z - c.z);
    b.proj = { key: projKey, back, front, lineEntries, midZ, minX, maxX, minY, maxY };
    return b.proj;
}
function drawRelPoly(rt, ps, ox, oy, fill, stroke, width) {
    if (rt.svg) {
        rt.path(ps.map(p => [p[0] + ox, p[1] + oy]), fill, stroke, width);
        return;
    }
    rt.ctx.beginPath();
    rt.ctx.moveTo(ps[0][0] + ox, ps[0][1] + oy);
    for (let i = 1; i < ps.length; i++)
        rt.ctx.lineTo(ps[i][0] + ox, ps[i][1] + oy);
    if (fill) {
        rt.ctx.closePath();
        rt.ctx.fillStyle = fill;
        rt.ctx.fill();
    }
    if (stroke && width) {
        rt.setDash([]);
        rt.ctx.lineWidth = width;
        rt.ctx.strokeStyle = stroke;
        rt.ctx.stroke();
    }
}
export function paintProjectedBuilding(rt, b, proj, ox, oy, active, detail, baseAlpha, hover, recordPick, buildingPicked) {
    const kind = family(b.language);
    const faintGlass = kind === 'glass' && !active && b.h < 10 && detail === 2;
    if (proj.back.length) {
        if (!rt.svg)
            rt.ctx.globalAlpha = baseAlpha * (active ? .28 : .18);
        for (const { face, ps } of proj.back) {
            if (face.fill && !rt.svg)
                drawRelPoly(rt, ps, ox, oy, face.fill, null, 0);
        }
        if (!rt.svg)
            rt.ctx.globalAlpha = baseAlpha * (active ? .34 : .22);
        for (const { line, ps, z } of proj.lineEntries) {
            if (z < proj.midZ && !rt.svg)
                drawRelPoly(rt, ps, ox, oy, null, line.stroke, line.width * .75);
        }
        if (!rt.svg)
            rt.ctx.globalAlpha = baseAlpha;
    }
    for (const { face, ps } of proj.front) {
        const hot = hover && hover.id === b.id && hover.floor === face.floor;
        const status = b.files[face.floor]?.status;
        const paint = status === 'A' ? '#67c29995' : status === 'M' ? '#efb45b80' : faintGlass ? '#dfe8eb38' : face.fill;
        drawRelPoly(rt, ps, ox, oy, hot ? '#f6bc81' : paint, face.stroke, face.width);
        if (recordPick) {
            const baseVz = (b.x * rt.sinA + b.y * rt.cosA) * rt.cosT;
            buildingPicked.push({ id: b.id, floor: face.floor, ps: ps.map((p) => [p[0] + ox, p[1] + oy, p[2] + baseVz]) });
        }
    }
    for (const { line, ps } of proj.lineEntries)
        drawRelPoly(rt, ps, ox, oy, null, line.stroke, line.width);
}
function renderStructureGpu(rt, gpu, b, active, detail, hover, recordPick, buildingPicked) {
    const local = ([x, y, z]) => {
        const wx = x + b.x, wy = y + b.y;
        const ps = rt.project([wx, wy, z]);
        ps.push(rt.viewDepth([wx, wy, z]));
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
}
export function renderStructure(rt, b, active, baseAlpha, recordPick, opts) {
    const { settings, hover, useGPU, gpu, buildingPicked } = opts;
    const detail = rt.s * b.w < 32 ? 0 : rt.s * b.w < 104 ? 1 : 2;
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
        renderStructureGpu(rt, gpu, b, active, detail, hover, recordPick, buildingPicked);
        return;
    }
    const proj = buildBuildingProj(rt, b, active, cut, detail);
    const [ox, oy] = rt.project([b.x, b.y, 0]);
    const isHovered = !!(hover && hover.id === b.id);
    const sw = Math.ceil(proj.maxX - proj.minX + 6), sh = Math.ceil(proj.maxY - proj.minY + 6);
    const canSprite = !rt.svg && !active && !isHovered && !b.changed && Number.isFinite(sw) && sw > 1 && sh > 1 && sw * rt.dpr <= 360 && sh * rt.dpr <= 480;
    if (canSprite) {
        const sprKey = proj.key + '|' + rt.dpr + '|' + baseAlpha.toFixed(2);
        if (!b.sprite || b.sprite.key !== sprKey) {
            const layerObj = b.sprite ? { canvas: b.sprite.canvas, ctx: b.sprite.ctx } : rt.makeLayer();
            if (layerObj) {
                rt.prepLayer(layerObj, sw, sh, rt.dpr);
                const prevCtx = rt.ctx;
                try {
                    rt.ctx = layerObj.ctx;
                    rt.resetDash();
                    rt.ctx.globalAlpha = baseAlpha;
                    paintProjectedBuilding(rt, b, proj, -proj.minX + 3, -proj.minY + 3, false, detail, baseAlpha, hover, false, buildingPicked);
                    rt.ctx.globalAlpha = 1;
                }
                finally {
                    rt.ctx = prevCtx;
                    rt.resetDash();
                }
                b.sprite = { key: sprKey, canvas: layerObj.canvas, ctx: layerObj.ctx, dx: proj.minX - 3, dy: proj.minY - 3, w: sw, h: sh };
            }
        }
        if (b.sprite) {
            const prevAlpha = rt.ctx.globalAlpha;
            rt.ctx.globalAlpha = 1;
            rt.ctx.drawImage(b.sprite.canvas, ox + b.sprite.dx, oy + b.sprite.dy, b.sprite.w, b.sprite.h);
            rt.ctx.globalAlpha = prevAlpha;
            if (recordPick) {
                const baseVz = (b.x * rt.sinA + b.y * rt.cosA) * rt.cosT;
                for (const { face, ps } of proj.front) {
                    buildingPicked.push({ id: b.id, floor: face.floor, ps: ps.map((p) => [p[0] + ox, p[1] + oy, p[2] + baseVz]) });
                }
            }
            return;
        }
    }
    paintProjectedBuilding(rt, b, proj, ox, oy, active, detail, baseAlpha, hover, recordPick, buildingPicked);
}
