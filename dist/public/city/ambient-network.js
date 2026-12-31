import { BUILDING_CLEARANCE, clamp, } from "./ambient-types.js";
import { pointInObstacle, segmentHitsObstacle } from "./ambient-spatial.js";
function edgeJitter(routeHash, edgeId) {
    let h = (routeHash ^ Math.imul(edgeId + 1, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
    return 0.88 + ((h & 0xffff) / 65535) * 0.24;
}
function hashPair(a, b) {
    let h = 0x811c9dc5;
    for (let i = 0; i < a.length; i++)
        h = Math.imul(h ^ a.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ 0x3e, 0x01000193);
    for (let i = 0; i < b.length; i++)
        h = Math.imul(h ^ b.charCodeAt(i), 0x01000193);
    return h >>> 0;
}
function nearestRoadAnchor(bx, by, edges) {
    let bestId = -1, bestT = 0.5, bestDist = Infinity, bestX = bx, bestY = by;
    for (const e of edges) {
        if (!e.isRoad)
            continue;
        const proj = clamp(((bx - e.ax) * e.ux + (by - e.ay) * e.uy) / e.len, 0.06, 0.94);
        const px = e.ax + e.ux * e.len * proj, py = e.ay + e.uy * e.len * proj;
        const d = Math.hypot(bx - px, by - py);
        if (d < bestDist) {
            bestDist = d;
            bestId = e.id;
            bestT = proj;
            bestX = px;
            bestY = py;
        }
    }
    return bestId >= 0 ? { edgeId: bestId, t: bestT, x: bestX, y: bestY } : null;
}
function runDijkstra(start, nodes, edges, routeHash) {
    const n = nodes.length;
    const eStart = edges[start.edgeId];
    const dist = new Float64Array(n).fill(Infinity);
    const prevNode = new Int32Array(n).fill(-1);
    const prevEdge = new Int32Array(n).fill(-1);
    const visited = new Uint8Array(n);
    dist[eStart.a] = start.t * eStart.len;
    dist[eStart.b] = (1 - start.t) * eStart.len;
    for (let iter = 0; iter < n; iter++) {
        let u = -1, best = Infinity;
        for (let i = 0; i < n; i++)
            if (!visited[i] && dist[i] < best) {
                best = dist[i];
                u = i;
            }
        if (u < 0 || !Number.isFinite(best))
            break;
        visited[u] = 1;
        for (const eid of nodes[u].edges) {
            const e = edges[eid];
            if (!e.isRoad)
                continue;
            const v = e.a === u ? e.b : e.a;
            const nd = best + e.len * edgeJitter(routeHash, eid) * (e.carAllowed ? 1.0 : 2.6);
            if (nd < dist[v]) {
                dist[v] = nd;
                prevNode[v] = u;
                prevEdge[v] = eid;
            }
        }
    }
    return { dist, prevNode, prevEdge };
}
function shortestRoadSteps(start, end, nodes, edges, routeHash) {
    const eStart = edges[start.edgeId], eEnd = edges[end.edgeId];
    if (!eStart?.isRoad || !eEnd?.isRoad)
        return null;
    if (start.edgeId === end.edgeId) {
        const dist = Math.abs(end.t - start.t) * eStart.len;
        if (dist < 0.35)
            return null;
        return { steps: [{ edgeId: start.edgeId, dir: end.t >= start.t ? 1 : -1, startT: start.t, endT: end.t }], totalLen: dist };
    }
    const { dist, prevNode, prevEdge } = runDijkstra(start, nodes, edges, routeHash);
    const candA = dist[eEnd.a] + end.t * eEnd.len;
    const candB = dist[eEnd.b] + (1 - end.t) * eEnd.len;
    if (!Number.isFinite(Math.min(candA, candB)))
        return null;
    const endNode = candA <= candB ? eEnd.a : eEnd.b;
    const midEdges = [];
    let cur = endNode, guard = 0;
    while (prevNode[cur] >= 0 && guard++ < nodes.length + 2) {
        const p = prevNode[cur], eid = prevEdge[cur];
        midEdges.push({ edgeId: eid, dir: edges[eid].a === p ? 1 : -1 });
        cur = p;
    }
    midEdges.reverse();
    const steps = [];
    let realLen = 0;
    if (cur === eStart.a && start.t > 0.01) {
        steps.push({ edgeId: start.edgeId, dir: -1, startT: start.t, endT: 0 });
        realLen += start.t * eStart.len;
    }
    else if (cur === eStart.b && start.t < 0.99) {
        steps.push({ edgeId: start.edgeId, dir: 1, startT: start.t, endT: 1 });
        realLen += (1 - start.t) * eStart.len;
    }
    for (const m of midEdges) {
        steps.push({ edgeId: m.edgeId, dir: m.dir, startT: m.dir === 1 ? 0 : 1, endT: m.dir === 1 ? 1 : 0 });
        realLen += edges[m.edgeId].len;
    }
    if (endNode === eEnd.a && end.t > 0.01) {
        steps.push({ edgeId: end.edgeId, dir: 1, startT: 0, endT: end.t });
        realLen += end.t * eEnd.len;
    }
    else if (endNode === eEnd.b && end.t < 0.99) {
        steps.push({ edgeId: end.edgeId, dir: -1, startT: 1, endT: end.t });
        realLen += (1 - end.t) * eEnd.len;
    }
    return steps.length && realLen >= 0.4 ? { steps, totalLen: realLen } : null;
}
/** 根据模块依赖箭头（from -> to）构建对应的真实道路分流通勤路线。 */
export function buildDependencyRoutes(nodes, edges, buildings, links = []) {
    if (!links.length || !edges.some(e => e.isRoad))
        return [];
    const byId = new Map();
    for (const b of buildings)
        if (b.id)
            byId.set(b.id, b);
    const anchorCache = new Map();
    const anchorOf = (id) => {
        if (anchorCache.has(id))
            return anchorCache.get(id);
        const b = byId.get(id);
        const a = b ? nearestRoadAnchor(b.x, b.y, edges) : null;
        anchorCache.set(id, a);
        return a;
    };
    const routes = [];
    const seen = new Set();
    for (const link of links.slice().sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1)).slice(0, 320)) {
        if (!link.from || !link.to || link.from === link.to)
            continue;
        const key = link.from + '->' + link.to;
        if (seen.has(key))
            continue;
        seen.add(key);
        const start = anchorOf(link.from), end = anchorOf(link.to);
        if (!start || !end)
            continue;
        const path = shortestRoadSteps(start, end, nodes, edges, hashPair(link.from, link.to));
        if (!path)
            continue;
        routes.push({
            from: link.from, to: link.to, weight: Math.max(1, link.weight ?? 1),
            steps: path.steps, totalLen: path.totalLen,
            startX: start.x, startY: start.y, endX: end.x, endY: end.y,
        });
    }
    return routes;
}
function analyzeRoadComponents(segs) {
    const splits = segs.map(() => [0, 1]);
    for (let i = 0; i < segs.length; i++) {
        const a = segs[i], dax = a.x2 - a.x1, day = a.y2 - a.y1;
        if (Math.hypot(dax, day) < 0.1)
            continue;
        for (let j = i + 1; j < segs.length; j++) {
            const b = segs[j], dbx = b.x2 - b.x1, dby = b.y2 - b.y1;
            const denom = dax * dby - day * dbx;
            if (Math.abs(denom) <= 1e-6)
                continue;
            const t = ((b.x1 - a.x1) * dby - (b.y1 - a.y1) * dbx) / denom;
            const u = ((b.x1 - a.x1) * day - (b.y1 - a.y1) * dax) / denom;
            if (t >= -0.01 && t <= 1.01 && u >= -0.01 && u <= 1.01) {
                if (t > 0.005 && t < 0.995)
                    splits[i].push(t);
                if (u > 0.005 && u < 0.995)
                    splits[j].push(u);
            }
        }
    }
    const pts = [];
    const getPt = (x, y) => {
        for (let i = 0; i < pts.length; i++)
            if (Math.hypot(pts[i].x - x, pts[i].y - y) < 0.18)
                return i;
        pts.push({ x, y, adj: [] });
        return pts.length - 1;
    };
    const segCompNode = new Array(segs.length).fill(-1);
    for (let i = 0; i < segs.length; i++) {
        const s = segs[i], ts = splits[i].sort((u, v) => u - v);
        for (let k = 0; k < ts.length - 1; k++) {
            if (ts[k + 1] - ts[k] < 1e-3)
                continue;
            const u = getPt(s.x1 + (s.x2 - s.x1) * ts[k], s.y1 + (s.y2 - s.y1) * ts[k]);
            const v = getPt(s.x1 + (s.x2 - s.x1) * ts[k + 1], s.y1 + (s.y2 - s.y1) * ts[k + 1]);
            if (u === v)
                continue;
            if (segCompNode[i] < 0)
                segCompNode[i] = u;
            pts[u].adj.push(v);
            pts[v].adj.push(u);
        }
    }
    const compOf = new Int32Array(pts.length).fill(-1);
    let compCount = 0;
    for (let i = 0; i < pts.length; i++) {
        if (compOf[i] >= 0)
            continue;
        const cid = compCount++, q = [i];
        compOf[i] = cid;
        while (q.length) {
            for (const v of pts[q.shift()].adj)
                if (compOf[v] < 0) {
                    compOf[v] = cid;
                    q.push(v);
                }
        }
    }
    return { pts, compOf, segComp: segCompNode.map(n => (n >= 0 ? compOf[n] : -1)), compCount };
}
function collectTExtensions(roadOnly, g, clearSeg) {
    const exts = [];
    for (let i = 0; i < roadOnly.length; i++) {
        const s = roadOnly[i], ca = g.segComp[i];
        const slen = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
        if (ca < 0 || slen < 0.2)
            continue;
        const ux = (s.x2 - s.x1) / slen, uy = (s.y2 - s.y1) / slen;
        const horiz = Math.abs(ux) >= Math.abs(uy);
        for (const [ex, ey, dx, dy] of [[s.x1, s.y1, -ux, -uy], [s.x2, s.y2, ux, uy]]) {
            let bestDist = 7.2, bestHit = null;
            for (let j = 0; j < roadOnly.length; j++) {
                const cb = g.segComp[j];
                if (i === j || cb < 0 || cb === ca)
                    continue;
                const t = roadOnly[j];
                if (horiz === (Math.abs(t.x2 - t.x1) >= Math.abs(t.y2 - t.y1)))
                    continue;
                const tx = horiz ? (t.x1 + t.x2) * 0.5 : ex;
                const ty = horiz ? ey : (t.y1 + t.y2) * 0.5;
                const dist = horiz ? (tx - ex) * dx : (ty - ey) * dy;
                const lo = horiz ? Math.min(t.y1, t.y2) - 0.15 : Math.min(t.x1, t.x2) - 0.15;
                const hi = horiz ? Math.max(t.y1, t.y2) + 0.15 : Math.max(t.x1, t.x2) + 0.15;
                const pos = horiz ? ey : ex;
                if (dist > 0.25 && dist < bestDist && pos >= lo && pos <= hi && clearSeg(ex, ey, tx, ty)) {
                    bestDist = dist;
                    bestHit = { ca, cb, x1: ex, y1: ey, x2: tx, y2: ty, len: dist };
                }
            }
            if (bestHit)
                exts.push(bestHit);
        }
    }
    return exts.sort((a, b) => a.len - b.len);
}
function collectDirectAndLBridges(g, allSegs, pad, clearSeg) {
    const cands = [];
    for (let i = 0; i < g.pts.length; i++) {
        const a = g.pts[i], ca = g.compOf[i];
        for (let j = 0; j < allSegs.length; j++) {
            const cb = g.segComp[j];
            if (cb < 0 || cb === ca)
                continue;
            const s = allSegs[j], slen = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
            if (slen < 0.15)
                continue;
            const t = clamp(((a.x - s.x1) * (s.x2 - s.x1) + (a.y - s.y1) * (s.y2 - s.y1)) / (slen * slen), 0, 1);
            const hx = s.x1 + (s.x2 - s.x1) * t, hy = s.y1 + (s.y2 - s.y1) * t;
            const manhattan = Math.abs(a.x - hx) + Math.abs(a.y - hy);
            if (manhattan > 24)
                continue;
            if (Math.abs(a.x - hx) < 0.08 && clearSeg(a.x, a.y, a.x, hy, pad)) {
                cands.push({ ca, cb, len: Math.abs(a.y - hy), segs: [[a.x, a.y, a.x, hy]] });
            }
            else if (Math.abs(a.y - hy) < 0.08 && clearSeg(a.x, a.y, hx, a.y, pad)) {
                cands.push({ ca, cb, len: Math.abs(a.x - hx), segs: [[a.x, a.y, hx, a.y]] });
            }
            else {
                if (clearSeg(a.x, a.y, hx, a.y, pad) && clearSeg(hx, a.y, hx, hy, pad)) {
                    cands.push({ ca, cb, len: manhattan + 0.4, segs: [[a.x, a.y, hx, a.y], [hx, a.y, hx, hy]] });
                }
                if (clearSeg(a.x, a.y, a.x, hy, pad) && clearSeg(a.x, hy, hx, hy, pad)) {
                    cands.push({ ca, cb, len: manhattan + 0.4, segs: [[a.x, a.y, a.x, hy], [a.x, hy, hx, hy]] });
                }
            }
        }
    }
    return cands;
}
function appendZCorridors(g, xs, ys, pad, clearSeg, cands) {
    const bestPairLen = new Map();
    for (const c of cands) {
        const pk = c.ca < c.cb ? c.ca + ':' + c.cb : c.cb + ':' + c.ca;
        const prev = bestPairLen.get(pk);
        if (prev === undefined || c.len < prev)
            bestPairLen.set(pk, c.len);
    }
    for (let i = 0; i < g.pts.length; i++) {
        const a = g.pts[i], ca = g.compOf[i];
        for (let j = i + 1; j < g.pts.length; j++) {
            const b = g.pts[j], cb = g.compOf[j];
            const baseDist = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
            if (ca === cb || baseDist > 28)
                continue;
            const pk = ca < cb ? ca + ':' + cb : cb + ':' + ca;
            const cap = Math.min(baseDist + 14, bestPairLen.get(pk) ?? Infinity);
            const midY = (a.y + b.y) * 0.5, midX = (a.x + b.x) * 0.5;
            let cy = 0, cx = 0;
            for (let yi = 0; yi < ys.length && cy < 10; yi++) {
                const my = ys[yi], len = Math.abs(a.y - my) + Math.abs(a.x - b.x) + Math.abs(b.y - my);
                if (Math.abs(my - midY) > 10 || len + 1.0 >= cap)
                    continue;
                cy++;
                if (clearSeg(a.x, a.y, a.x, my, pad) && clearSeg(a.x, my, b.x, my, pad) && clearSeg(b.x, my, b.x, b.y, pad)) {
                    cands.push({ ca, cb, len: len + 1.0, segs: [[a.x, a.y, a.x, my], [a.x, my, b.x, my], [b.x, my, b.x, b.y]] });
                    bestPairLen.set(pk, len + 1.0);
                }
            }
            for (let xi = 0; xi < xs.length && cx < 10; xi++) {
                const mx = xs[xi], len = Math.abs(a.x - mx) + Math.abs(a.y - b.y) + Math.abs(b.x - mx);
                if (Math.abs(mx - midX) > 10 || len + 1.0 >= cap)
                    continue;
                cx++;
                if (clearSeg(a.x, a.y, mx, a.y, pad) && clearSeg(mx, a.y, mx, b.y, pad) && clearSeg(mx, b.y, b.x, b.y, pad)) {
                    cands.push({ ca, cb, len: len + 1.0, segs: [[a.x, a.y, mx, a.y], [mx, a.y, mx, b.y], [mx, b.y, b.x, b.y]] });
                    bestPairLen.set(pk, len + 1.0);
                }
            }
        }
    }
}
function dedupeCoords(vals) {
    vals.sort((a, b) => a - b);
    const out = [];
    for (const v of vals)
        if (!out.length || v - out[out.length - 1] > 0.6)
            out.push(v);
    return out;
}
function computeOrthogonalConnectors(baseRoads, plan, obstacles) {
    const roadOnly = baseRoads.filter(r => r.isRoad);
    if (roadOnly.length < 2)
        return [];
    const blockers = obstacles.slice();
    for (const pl of (plan?.plazas ?? [])) {
        const r = Math.min(pl.w, pl.d) * 0.36;
        if (r > 0.3)
            blockers.push({ x: pl.x, y: pl.y, minX: pl.x - r, maxX: pl.x + r, minY: pl.y - r, maxY: pl.y + r, h: 1 });
    }
    const clearSeg = (x1, y1, x2, y2, pad = 0.06) => Math.hypot(x2 - x1, y2 - y1) < 0.08 || !segmentHitsObstacle(x1, y1, x2, y2, blockers, pad);
    const allSegs = roadOnly.map(r => ({ x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2 }));
    const connectors = [];
    const pushConn = (x1, y1, x2, y2) => {
        if (Math.hypot(x2 - x1, y2 - y1) < 0.15)
            return;
        connectors.push({ x1, y1, x2, y2, major: false });
        allSegs.push({ x1, y1, x2, y2 });
    };
    const g0 = analyzeRoadComponents(allSegs);
    if (g0.compCount <= 1)
        return connectors;
    const uf0 = Array.from({ length: g0.compCount }, (_, k) => k);
    const find0 = (x) => (uf0[x] === x ? x : (uf0[x] = find0(uf0[x])));
    for (const e of collectTExtensions(roadOnly, g0, clearSeg)) {
        const ra = find0(e.ca), rb = find0(e.cb);
        if (ra !== rb || e.len <= 3.8) {
            uf0[ra] = rb;
            pushConn(e.x1, e.y1, e.x2, e.y2);
        }
    }
    const xs = dedupeCoords([
        ...(plan?.districts ?? []).flatMap(d => [d.x - d.w * 0.5 - 1.62, d.x + d.w * 0.5 + 1.62]),
        ...roadOnly.filter(r => Math.abs(r.x2 - r.x1) < 0.1).map(r => (r.x1 + r.x2) * 0.5),
    ]);
    const ys = dedupeCoords([
        ...(plan?.districts ?? []).flatMap(d => [d.y - d.d * 0.5 - 1.62, d.y + d.d * 0.5 + 1.62]),
        ...roadOnly.filter(r => Math.abs(r.y2 - r.y1) < 0.1).map(r => (r.y1 + r.y2) * 0.5),
    ]);
    for (let round = 0; round < 3; round++) {
        const g = analyzeRoadComponents(allSegs);
        if (g.compCount <= 1)
            break;
        const pad = round === 0 ? 0.06 : 0.01;
        const cands = collectDirectAndLBridges(g, allSegs, pad, clearSeg);
        if (round >= 1)
            appendZCorridors(g, xs, ys, pad, clearSeg, cands);
        cands.sort((x, y) => x.len - y.len);
        const uf = Array.from({ length: g.compCount }, (_, k) => k);
        const find = (x) => (uf[x] === x ? x : (uf[x] = find(uf[x])));
        let merged = 0;
        for (const c of cands) {
            const ra = find(c.ca), rb = find(c.cb);
            if (ra === rb)
                continue;
            uf[ra] = rb;
            merged++;
            for (const [x1, y1, x2, y2] of c.segs)
                pushConn(x1, y1, x2, y2);
        }
        if (!merged && round >= 1)
            break;
    }
    return connectors;
}
function assignThreeTierLanes(ax, ay, bx, by, nx, ny, major, isRoad, obstacles) {
    const fits = (offset, pad) => !segmentHitsObstacle(ax + nx * offset, ay + ny * offset, bx + nx * offset, by + ny * offset, obstacles, pad) &&
        !segmentHitsObstacle(ax - nx * offset, ay - ny * offset, bx - nx * offset, by - ny * offset, obstacles, pad);
    let maxOffset = 0;
    for (const c of major ? [0.92, 0.84, 0.76, 0.66, 0.56, 0.44, 0.30, 0.12] : [0.72, 0.64, 0.56, 0.48, 0.38, 0.28, 0.18, 0.08]) {
        if (fits(c, 0.02)) {
            maxOffset = c;
            break;
        }
    }
    let carLaneOffset = 0, carAllowed = false;
    if (isRoad && maxOffset >= 0.48) {
        for (const c of major ? [0.24, 0.20, 0.16] : [0.18, 0.15]) {
            if (maxOffset - c >= 0.30 && fits(c, 0.14)) {
                carLaneOffset = c;
                carAllowed = true;
                break;
            }
        }
    }
    let riderLaneOffset = 0, riderAllowed = false;
    if (isRoad && maxOffset >= 0.44) {
        const minR = carAllowed ? carLaneOffset + 0.22 : 0.16, maxR = maxOffset - 0.24;
        for (const c of major ? [0.50, 0.46, 0.42] : [0.40, 0.36, 0.32]) {
            if (c >= minR && c <= maxR && fits(c, 0.09)) {
                riderLaneOffset = c;
                riderAllowed = true;
                break;
            }
        }
        if (!riderAllowed && carAllowed) {
            riderLaneOffset = carLaneOffset;
            riderAllowed = true;
        }
    }
    return { carAllowed, riderAllowed, carLaneOffset, riderLaneOffset, maxOffset };
}
function splitRawRoads(rawRoads) {
    const splits = rawRoads.map(() => [0, 1]);
    for (let i = 0; i < rawRoads.length; i++) {
        const a = rawRoads[i], dax = a.x2 - a.x1, day = a.y2 - a.y1;
        if (Math.hypot(dax, day) < 0.2)
            continue;
        for (let j = i + 1; j < rawRoads.length; j++) {
            const b = rawRoads[j], dbx = b.x2 - b.x1, dby = b.y2 - b.y1;
            const denom = dax * dby - day * dbx;
            if (Math.abs(denom) <= 1e-6)
                continue;
            const t = ((b.x1 - a.x1) * dby - (b.y1 - a.y1) * dbx) / denom;
            const u = ((b.x1 - a.x1) * day - (b.y1 - a.y1) * dax) / denom;
            if (t > 0.01 && t < 0.99 && u >= -0.04 && u <= 1.04)
                splits[i].push(t);
            if (u > 0.01 && u < 0.99 && t >= -0.04 && t <= 1.04)
                splits[j].push(u);
        }
    }
    return splits;
}
function buildPlazaRings(plan, obstacles) {
    const plazas = [];
    for (const pl of (plan?.plazas ?? [])) {
        const walkR = Math.min(pl.w, pl.d) * 0.43 * 1.02;
        if (walkR < 0.7)
            continue;
        const validAngles = [];
        for (let i = 0; i < 24; i++) {
            const ang = (i / 24) * Math.PI * 2;
            if (!pointInObstacle(pl.x + walkR * Math.cos(ang), pl.y + walkR * Math.sin(ang), obstacles, 0.06))
                validAngles.push(ang);
        }
        if (validAngles.length >= 16)
            plazas.push({ cx: pl.x, cy: pl.y, radius: walkR, validAngles });
    }
    return plazas;
}
/** 从城市道路、广场、建筑布局与依赖连线中构建全连通三层物理分道路网。 */
export function buildWalkNetwork(plan, buildings, links = []) {
    const obstacles = [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxHeight = 6;
    for (const b of buildings) {
        const hw = b.w / 2, hd = b.d / 2, h = b.h ?? 4;
        obstacles.push({
            id: b.id, x: b.x, y: b.y,
            minX: b.x - hw - BUILDING_CLEARANCE, maxX: b.x + hw + BUILDING_CLEARANCE,
            minY: b.y - hd - BUILDING_CLEARANCE, maxY: b.y + hd + BUILDING_CLEARANCE, h,
        });
        minX = Math.min(minX, b.x - hw - 2);
        maxX = Math.max(maxX, b.x + hw + 2);
        minY = Math.min(minY, b.y - hd - 2);
        maxY = Math.max(maxY, b.y + hd + 2);
        if (h > maxHeight)
            maxHeight = h;
    }
    const rawRoads = (plan?.roads ?? []).map(r => ({ x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2, major: !!r.major, isRoad: true }));
    const connectors = computeOrthogonalConnectors(rawRoads, plan, obstacles);
    for (const c of connectors)
        rawRoads.push({ x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2, major: false, isRoad: true });
    for (const r of rawRoads) {
        minX = Math.min(minX, r.x1 - 1, r.x2 - 1);
        maxX = Math.max(maxX, r.x1 + 1, r.x2 + 1);
        minY = Math.min(minY, r.y1 - 1, r.y2 - 1);
        maxY = Math.max(maxY, r.y1 + 1, r.y2 + 1);
    }
    if (!rawRoads.length && buildings.length) {
        for (const b of buildings) {
            const rx = b.w / 2 + BUILDING_CLEARANCE + 0.36, ry = b.d / 2 + BUILDING_CLEARANCE + 0.36;
            const pts = [[b.x - rx, b.y - ry], [b.x + rx, b.y - ry], [b.x + rx, b.y + ry], [b.x - rx, b.y + ry]];
            for (let i = 0; i < 4; i++)
                rawRoads.push({ x1: pts[i][0], y1: pts[i][1], x2: pts[(i + 1) % 4][0], y2: pts[(i + 1) % 4][1], major: false, isRoad: false });
        }
    }
    if (!Number.isFinite(minX)) {
        minX = -10;
        maxX = 10;
        minY = -10;
        maxY = 10;
    }
    const splits = splitRawRoads(rawRoads);
    const nodes = [], edges = [], edgeKeys = new Set();
    const getNode = (x, y) => {
        for (let i = 0; i < nodes.length; i++)
            if (Math.hypot(nodes[i].x - x, nodes[i].y - y) < 0.30)
                return i;
        const id = nodes.length;
        nodes.push({ id, x, y, edges: [] });
        return id;
    };
    for (let i = 0; i < rawRoads.length; i++) {
        const r = rawRoads[i], ts = splits[i].sort((u, v) => u - v);
        for (let k = 0; k < ts.length - 1; k++) {
            if (ts[k + 1] - ts[k] < 1e-3)
                continue;
            const ax = r.x1 + (r.x2 - r.x1) * ts[k], ay = r.y1 + (r.y2 - r.y1) * ts[k];
            const bx = r.x1 + (r.x2 - r.x1) * ts[k + 1], by = r.y1 + (r.y2 - r.y1) * ts[k + 1];
            const len = Math.hypot(bx - ax, by - ay);
            if (len < 0.22 || segmentHitsObstacle(ax, ay, bx, by, obstacles, 0.02))
                continue;
            const a = getNode(ax, ay), b = getNode(bx, by);
            if (a === b)
                continue;
            const pairKey = a < b ? `${a}-${b}` : `${b}-${a}`;
            if (edgeKeys.has(pairKey))
                continue;
            edgeKeys.add(pairKey);
            const ux = (bx - ax) / len, uy = (by - ay) / len, nx = -uy, ny = ux;
            const lanes = assignThreeTierLanes(ax, ay, bx, by, nx, ny, r.major, r.isRoad, obstacles);
            const id = edges.length;
            edges.push({ id, a, b, ax, ay, bx, by, ux, uy, nx, ny, len, major: r.major, isRoad: r.isRoad, ...lanes });
            nodes[a].edges.push(id);
            nodes[b].edges.push(id);
        }
    }
    const plazas = buildPlazaRings(plan, obstacles);
    const routes = buildDependencyRoutes(nodes, edges, buildings, links);
    return {
        nodes, edges, plazas, obstacles, buildings: buildings.map(b => ({ ...b })),
        connectors, routes, bounds: { minX, maxX, minY, maxY }, maxHeight,
    };
}
