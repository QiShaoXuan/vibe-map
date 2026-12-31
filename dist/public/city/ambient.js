export const BUILDING_CLEARANCE = 0.28;
export const AIRCRAFT_KINDS = ['glider', 'prop', 'jet', 'airship'];
export const CAR_KINDS = ['sedan', 'hatchback', 'coupe', 'suv', 'truck'];
export const RIDER_KINDS = ['cyclist', 'moto', 'delivery'];
export const VEHICLE_KINDS = [...CAR_KINDS, ...RIDER_KINDS];
export const AIRCRAFT_MIN_INTERVAL = 15;
export const AIRCRAFT_MAX_INTERVAL = 33;
export const PED_SPAWN_MIN = 0.16;
export const PED_SPAWN_MAX = 0.52;
export const VEH_SPAWN_MIN = 0.28;
export const VEH_SPAWN_MAX = 0.78;
export const MAX_VEHICLES_PER_EDGE_DIR = 2;
export const MAX_YIELD_SECONDS = 1.8;
function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}
function smoothstep(x) {
    const t = clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
}
function createRng(seed = 0x51a7c3) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}
/** 轻量级确定性哈希，用于给不同依赖路径的平行道路注入 ±12% 边权微扰以自然分流。 */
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
const OBSTACLE_GRID_CACHE = new WeakMap();
function gridKey(cx, cy) {
    return ((cx + 32768) << 16) | ((cy + 32768) & 0xffff);
}
function getObstacleGrid(obstacles) {
    if (obstacles.length < 24)
        return null;
    let grid = OBSTACLE_GRID_CACHE.get(obstacles);
    if (grid)
        return grid;
    const cell = 8;
    const cells = new Map();
    for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
        const x0 = Math.floor((o.minX - 0.5) / cell);
        const x1 = Math.floor((o.maxX + 0.5) / cell);
        const y0 = Math.floor((o.minY - 0.5) / cell);
        const y1 = Math.floor((o.maxY + 0.5) / cell);
        for (let cx = x0; cx <= x1; cx++) {
            for (let cy = y0; cy <= y1; cy++) {
                const k = gridKey(cx, cy);
                let bucket = cells.get(k);
                if (!bucket) {
                    bucket = [];
                    cells.set(k, bucket);
                }
                bucket.push(o);
            }
        }
    }
    grid = { cell, cells };
    OBSTACLE_GRID_CACHE.set(obstacles, grid);
    return grid;
}
export function pointInObstacle(x, y, obstacles, pad = 0, excludeBuildingId) {
    const grid = pad <= 0.5 ? getObstacleGrid(obstacles) : null;
    if (grid) {
        const bucket = grid.cells.get(gridKey(Math.floor(x / grid.cell), Math.floor(y / grid.cell)));
        if (!bucket)
            return false;
        for (let i = 0; i < bucket.length; i++) {
            const o = bucket[i];
            if (excludeBuildingId && o.id === excludeBuildingId)
                continue;
            if (x >= o.minX - pad && x <= o.maxX + pad && y >= o.minY - pad && y <= o.maxY + pad)
                return true;
        }
        return false;
    }
    for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
        if (excludeBuildingId && o.id === excludeBuildingId)
            continue;
        if (x >= o.minX - pad && x <= o.maxX + pad && y >= o.minY - pad && y <= o.maxY + pad)
            return true;
    }
    return false;
}
function segmentHitsSingleObstacle(ax, ay, dx, dy, segMinX, segMaxX, segMinY, segMaxY, o, pad) {
    const minX = o.minX - pad, maxX = o.maxX + pad;
    if (segMaxX < minX || segMinX > maxX)
        return false;
    const minY = o.minY - pad, maxY = o.maxY + pad;
    if (segMaxY < minY || segMinY > maxY)
        return false;
    let t0 = 0, t1 = 1;
    const clip = (p, q) => {
        if (Math.abs(p) < 1e-9)
            return q >= 0;
        const r = q / p;
        if (p < 0) {
            if (r > t1)
                return false;
            if (r > t0)
                t0 = r;
        }
        else {
            if (r < t0)
                return false;
            if (r < t1)
                t1 = r;
        }
        return true;
    };
    return clip(-dx, ax - minX) && clip(dx, maxX - ax) && clip(-dy, ay - minY) && clip(dy, maxY - ay) && t0 <= t1;
}
export function segmentHitsObstacle(ax, ay, bx, by, obstacles, pad = 0, excludeBuildingId) {
    const dx = bx - ax, dy = by - ay;
    const segMinX = ax < bx ? ax : bx, segMaxX = ax > bx ? ax : bx;
    const segMinY = ay < by ? ay : by, segMaxY = ay > by ? ay : by;
    const grid = pad <= 0.5 ? getObstacleGrid(obstacles) : null;
    if (grid) {
        const x0 = Math.floor(segMinX / grid.cell);
        const x1 = Math.floor(segMaxX / grid.cell);
        const y0 = Math.floor(segMinY / grid.cell);
        const y1 = Math.floor(segMaxY / grid.cell);
        for (let cx = x0; cx <= x1; cx++) {
            for (let cy = y0; cy <= y1; cy++) {
                const bucket = grid.cells.get(gridKey(cx, cy));
                if (!bucket)
                    continue;
                for (let i = 0; i < bucket.length; i++) {
                    const o = bucket[i];
                    if (excludeBuildingId && o.id === excludeBuildingId)
                        continue;
                    if (segmentHitsSingleObstacle(ax, ay, dx, dy, segMinX, segMaxX, segMinY, segMaxY, o, pad))
                        return true;
                }
            }
        }
        return false;
    }
    for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
        if (excludeBuildingId && o.id === excludeBuildingId)
            continue;
        if (segmentHitsSingleObstacle(ax, ay, dx, dy, segMinX, segMaxX, segMinY, segMaxY, o, pad))
            return true;
    }
    return false;
}
/** 计算建筑面向道路的出入口通道（室内起止点 -> 建筑门面 -> 道路车道接入点）。 */
export function buildBuildingPortal(b, roadX, roadY, inset, obstacles, lateralShift = 0) {
    const hw = Math.max(0.25, b.w * 0.5);
    const hd = Math.max(0.25, b.d * 0.5);
    const vx = roadX - b.x;
    const vy = roadY - b.y;
    let doorX = b.x, doorY = b.y, outX = 0, outY = 0, maxInset = 0.25;
    if (Math.abs(vx) / hw >= Math.abs(vy) / hd) {
        outX = vx >= 0 ? 1 : -1;
        outY = 0;
        doorX = b.x + outX * hw;
        const shift = hd >= 0.55 ? lateralShift * outX : 0;
        doorY = clamp(roadY + shift, b.y - hd * 0.72, b.y + hd * 0.72);
        maxInset = hw * 0.88;
    }
    else {
        outX = 0;
        outY = vy >= 0 ? 1 : -1;
        const shift = hw >= 0.55 ? -lateralShift * outY : 0;
        doorX = clamp(roadX + shift, b.x - hw * 0.72, b.x + hw * 0.72);
        doorY = b.y + outY * hd;
        maxInset = hd * 0.88;
    }
    const bid = b.id ?? `${b.x.toFixed(2)},${b.y.toFixed(2)}`;
    const actualInset = clamp(inset, 0.22, Math.max(0.22, maxInset));
    const inX = doorX - outX * actualInset;
    const inY = doorY - outY * actualInset;
    // 校验门面到道路接入点之间无其他建筑遮挡。
    const checkStartX = doorX + outX * 0.04;
    const checkStartY = doorY + outY * 0.04;
    if (segmentHitsObstacle(checkStartX, checkStartY, roadX, roadY, obstacles, 0.04, b.id))
        return null;
    const len = Math.hypot(roadX - inX, roadY - inY);
    if (len < 0.30 || len > 7.5)
        return null;
    return {
        buildingId: bid,
        bx: b.x,
        by: b.y,
        inX,
        inY,
        doorX,
        doorY,
        roadX,
        roadY,
        outX,
        outY,
        len,
    };
}
/** 3D 半空间门面裁切：仅保留位于建筑门面外侧的顶点，使车辆/骑行者真实地从建筑墙体内部进出。 */
function clipPolygonToPortal(pts, portal) {
    const { doorX, doorY, outX, outY } = portal;
    const signed = (p) => (p[0] - doorX) * outX + (p[1] - doorY) * outY;
    const out = [];
    const n = pts.length;
    if (n < 3)
        return out;
    for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const da = signed(a), db = signed(b);
        if (da >= 0)
            out.push(a);
        if ((da >= 0) !== (db >= 0)) {
            const denom = da - db;
            const t = Math.abs(denom) > 1e-9 ? da / denom : 0.5;
            out.push([
                a[0] + (b[0] - a[0]) * t,
                a[1] + (b[1] - a[1]) * t,
                a[2] + (b[2] - a[2]) * t,
            ]);
        }
    }
    return out.length >= 3 ? out : [];
}
function clipPolylineToPortal(pts, closed, portal) {
    const { doorX, doorY, outX, outY } = portal;
    const signed = (p) => (p[0] - doorX) * outX + (p[1] - doorY) * outY;
    const n = pts.length;
    if (n < 2)
        return [];
    const segCount = closed ? n : n - 1;
    const pieces = [];
    let current = null;
    const pushPt = (p) => {
        if (!current)
            current = [p];
        else {
            const last = current[current.length - 1];
            if (Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) > 1e-5)
                current.push(p);
        }
    };
    const flush = () => {
        if (current && current.length >= 2)
            pieces.push(current);
        current = null;
    };
    for (let i = 0; i < segCount; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const da = signed(a), db = signed(b);
        if (da >= 0 && db >= 0) {
            pushPt(a);
            pushPt(b);
        }
        else if (da >= 0 && db < 0) {
            const t = da / (da - db);
            pushPt(a);
            pushPt([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
            flush();
        }
        else if (da < 0 && db >= 0) {
            const t = da / (da - db);
            flush();
            pushPt([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
            pushPt(b);
        }
        else {
            flush();
        }
    }
    flush();
    return pieces;
}
function clipVehicleGeometryToPortal(geom, portal) {
    const { doorX, doorY, outX, outY } = portal;
    const insideOut = (p) => (p[0] - doorX) * outX + (p[1] - doorY) * outY >= 0;
    const fills = [];
    for (const f of geom.fills) {
        const clipped = clipPolygonToPortal(f.points, portal);
        if (clipped.length >= 3)
            fills.push({ points: clipped, shade: f.shade });
    }
    const strokes = [];
    for (const st of geom.strokes) {
        const pieces = clipPolylineToPortal(st.points, !!st.closed, portal);
        for (const pts of pieces) {
            strokes.push({ points: pts, width: st.width, closed: false, accent: st.accent });
        }
    }
    const shadow = clipPolygonToPortal(geom.shadow, portal);
    const headlights = geom.headlights.filter(insideOut);
    const taillights = geom.taillights.filter(insideOut);
    const riderHead = geom.riderHead && insideOut(geom.riderHead) ? geom.riderHead : undefined;
    return { fills, strokes, shadow, headlights, taillights, riderHead };
}
function nearestRoadAnchor(bx, by, edges) {
    let bestId = -1, bestT = 0.5, bestDist = Infinity, bestX = bx, bestY = by;
    for (const e of edges) {
        if (!e.isRoad)
            continue;
        const proj = clamp(((bx - e.ax) * e.ux + (by - e.ay) * e.uy) / e.len, 0.06, 0.94);
        const px = e.ax + e.ux * e.len * proj;
        const py = e.ay + e.uy * e.len * proj;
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
/** 在真实路网上计算从起点到终点的轻度分流最短路径（Dijkstra + ±12% 确定性微扰）。 */
function shortestRoadSteps(start, end, nodes, edges, routeHash) {
    const eStart = edges[start.edgeId];
    const eEnd = edges[end.edgeId];
    if (!eStart || !eEnd || !eStart.isRoad || !eEnd.isRoad)
        return null;
    if (start.edgeId === end.edgeId) {
        const dist = Math.abs(end.t - start.t) * eStart.len;
        if (dist < 0.35)
            return null;
        const dir = end.t >= start.t ? 1 : -1;
        return {
            steps: [{ edgeId: start.edgeId, dir, startT: start.t, endT: end.t }],
            totalLen: dist,
        };
    }
    const n = nodes.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prevNode = new Int32Array(n).fill(-1);
    const prevEdge = new Int32Array(n).fill(-1);
    const visited = new Uint8Array(n);
    dist[eStart.a] = start.t * eStart.len;
    dist[eStart.b] = (1 - start.t) * eStart.len;
    for (let iter = 0; iter < n; iter++) {
        let u = -1, best = Infinity;
        for (let i = 0; i < n; i++) {
            if (!visited[i] && dist[i] < best) {
                best = dist[i];
                u = i;
            }
        }
        if (u < 0 || !Number.isFinite(best))
            break;
        visited[u] = 1;
        for (const eid of nodes[u].edges) {
            const e = edges[eid];
            if (!e.isRoad)
                continue;
            const v = e.a === u ? e.b : e.a;
            const narrowPenalty = e.carAllowed ? 1.0 : 2.6;
            const nd = best + e.len * edgeJitter(routeHash, eid) * narrowPenalty;
            if (nd < dist[v]) {
                dist[v] = nd;
                prevNode[v] = u;
                prevEdge[v] = eid;
            }
        }
    }
    const candA = dist[eEnd.a] + end.t * eEnd.len;
    const candB = dist[eEnd.b] + (1 - end.t) * eEnd.len;
    const endNode = candA <= candB ? eEnd.a : eEnd.b;
    if (!Number.isFinite(Math.min(candA, candB)))
        return null;
    const midEdges = [];
    let cur = endNode;
    let guard = 0;
    while (prevNode[cur] >= 0 && guard++ < n + 2) {
        const p = prevNode[cur];
        const eid = prevEdge[cur];
        const e = edges[eid];
        const dir = e.a === p ? 1 : -1;
        midEdges.push({ edgeId: eid, dir });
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
    const sortedLinks = links.slice().sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1)).slice(0, 320);
    for (const link of sortedLinks) {
        if (!link.from || !link.to || link.from === link.to)
            continue;
        const key = link.from + '->' + link.to;
        if (seen.has(key))
            continue;
        seen.add(key);
        const start = anchorOf(link.from);
        const end = anchorOf(link.to);
        if (!start || !end)
            continue;
        const path = shortestRoadSteps(start, end, nodes, edges, hashPair(link.from, link.to));
        if (!path)
            continue;
        routes.push({
            from: link.from,
            to: link.to,
            weight: Math.max(1, link.weight ?? 1),
            steps: path.steps,
            totalLen: path.totalLen,
            startX: start.x,
            startY: start.y,
            endX: end.x,
            endY: end.y,
        });
    }
    return routes;
}
/**
 * 生成严格横平竖直、避开所有建筑与广场的正交联络支路，将孤立街区路网连通为单张全城路网：
 * 1) 优先沿支路端点自身方向做正交 T 字自然延伸（无缝接通街区支路与城市主干道）；
 * 2) 对剩余孤立分量，在直线 / 单拐角 L 型 / 街区外环空廊 Z 型候选中以 Kruskal 最小生成树打通至全连通。
 */
function computeOrthogonalConnectors(baseRoads, plan, obstacles) {
    if (baseRoads.length < 2)
        return [];
    const roadOnly = baseRoads.filter(r => r.isRoad);
    if (roadOnly.length < 2)
        return [];
    // 合并建筑与广场障碍（广场留内缩余量，防止联络道横穿喷泉广场中心）。
    const blockers = obstacles.slice();
    for (const pl of (plan?.plazas ?? [])) {
        const r = Math.min(pl.w, pl.d) * 0.36;
        if (r > 0.3) {
            blockers.push({
                x: pl.x, y: pl.y,
                minX: pl.x - r, maxX: pl.x + r,
                minY: pl.y - r, maxY: pl.y + r,
                h: 1,
            });
        }
    }
    const clearSeg = (x1, y1, x2, y2, pad = 0.06) => {
        if (Math.hypot(x2 - x1, y2 - y1) < 0.08)
            return true;
        return !segmentHitsObstacle(x1, y1, x2, y2, blockers, pad);
    };
    const allSegs = roadOnly.map(r => ({ x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2 }));
    const connectors = [];
    const pushConnector = (x1, y1, x2, y2) => {
        if (Math.hypot(x2 - x1, y2 - y1) < 0.15)
            return;
        const seg = { x1, y1, x2, y2, major: false };
        connectors.push(seg);
        allSegs.push({ x1, y1, x2, y2 });
    };
    // 根据当前线段集合计算节点与连通分量。
    const analyzeComponents = (segs) => {
        const splits = segs.map(() => [0, 1]);
        for (let i = 0; i < segs.length; i++) {
            const a = segs[i];
            const dax = a.x2 - a.x1, day = a.y2 - a.y1;
            if (Math.hypot(dax, day) < 0.1)
                continue;
            for (let j = i + 1; j < segs.length; j++) {
                const b = segs[j];
                const dbx = b.x2 - b.x1, dby = b.y2 - b.y1;
                const denom = dax * dby - day * dbx;
                if (Math.abs(denom) > 1e-6) {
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
        }
        const pts = [];
        const getPt = (x, y) => {
            for (let i = 0; i < pts.length; i++) {
                if (Math.hypot(pts[i].x - x, pts[i].y - y) < 0.18)
                    return i;
            }
            pts.push({ x, y, adj: [], deg: 0 });
            return pts.length - 1;
        };
        const segCompNode = new Array(segs.length).fill(-1);
        for (let i = 0; i < segs.length; i++) {
            const s = segs[i];
            const ts = splits[i].sort((u, v) => u - v);
            for (let k = 0; k < ts.length - 1; k++) {
                if (ts[k + 1] - ts[k] < 1e-3)
                    continue;
                const ax = s.x1 + (s.x2 - s.x1) * ts[k], ay = s.y1 + (s.y2 - s.y1) * ts[k];
                const bx = s.x1 + (s.x2 - s.x1) * ts[k + 1], by = s.y1 + (s.y2 - s.y1) * ts[k + 1];
                const u = getPt(ax, ay), v = getPt(bx, by);
                if (u === v)
                    continue;
                if (segCompNode[i] < 0)
                    segCompNode[i] = u;
                pts[u].adj.push(v);
                pts[u].deg++;
                pts[v].adj.push(u);
                pts[v].deg++;
            }
        }
        const compOf = new Int32Array(pts.length).fill(-1);
        let compCount = 0;
        for (let i = 0; i < pts.length; i++) {
            if (compOf[i] >= 0)
                continue;
            const cid = compCount++;
            const q = [i];
            compOf[i] = cid;
            while (q.length) {
                const u = q.shift();
                for (const v of pts[u].adj) {
                    if (compOf[v] < 0) {
                        compOf[v] = cid;
                        q.push(v);
                    }
                }
            }
        }
        const segComp = segCompNode.map(nid => (nid >= 0 ? compOf[nid] : -1));
        return { pts, compOf, segComp, compCount };
    };
    // 第一步：对每条原始道路端点沿自身轴向做正交 T 字自然延伸（接通街区支路与外围主干道）。
    {
        const g = analyzeComponents(allSegs);
        if (g.compCount <= 1)
            return connectors;
        const exts = [];
        for (let i = 0; i < roadOnly.length; i++) {
            const s = roadOnly[i];
            const ca = g.segComp[i];
            if (ca < 0)
                continue;
            const slen = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
            if (slen < 0.2)
                continue;
            const ux = (s.x2 - s.x1) / slen, uy = (s.y2 - s.y1) / slen;
            const horiz = Math.abs(ux) >= Math.abs(uy);
            const endpoints = [
                [s.x1, s.y1, -ux, -uy],
                [s.x2, s.y2, ux, uy],
            ];
            for (const [ex, ey, dx, dy] of endpoints) {
                let bestDist = 7.2;
                let bestHit = null;
                for (let j = 0; j < roadOnly.length; j++) {
                    if (i === j)
                        continue;
                    const cb = g.segComp[j];
                    if (cb < 0 || cb === ca)
                        continue;
                    const t = roadOnly[j];
                    const tHoriz = Math.abs(t.x2 - t.x1) >= Math.abs(t.y2 - t.y1);
                    if (horiz === tHoriz)
                        continue;
                    if (horiz) {
                        const tx = (t.x1 + t.x2) * 0.5;
                        const dist = (tx - ex) * dx;
                        const yMin = Math.min(t.y1, t.y2) - 0.15, yMax = Math.max(t.y1, t.y2) + 0.15;
                        if (dist > 0.25 && dist < bestDist && ey >= yMin && ey <= yMax) {
                            if (clearSeg(ex, ey, tx, ey)) {
                                bestDist = dist;
                                bestHit = { ca, cb, x1: ex, y1: ey, x2: tx, y2: ey, len: dist };
                            }
                        }
                    }
                    else {
                        const ty = (t.y1 + t.y2) * 0.5;
                        const dist = (ty - ey) * dy;
                        const xMin = Math.min(t.x1, t.x2) - 0.15, xMax = Math.max(t.x1, t.x2) + 0.15;
                        if (dist > 0.25 && dist < bestDist && ex >= xMin && ex <= xMax) {
                            if (clearSeg(ex, ey, ex, ty)) {
                                bestDist = dist;
                                bestHit = { ca, cb, x1: ex, y1: ey, x2: ex, y2: ty, len: dist };
                            }
                        }
                    }
                }
                if (bestHit)
                    exts.push(bestHit);
            }
        }
        exts.sort((a, b) => a.len - b.len);
        const uf = Array.from({ length: g.compCount }, (_, k) => k);
        const find = (x) => (uf[x] === x ? x : (uf[x] = find(uf[x])));
        for (const e of exts) {
            const ra = find(e.ca), rb = find(e.cb);
            // 合并不同分量，或补齐 <=3.8 单位的短 T 字断口，让街区道路自然接入主干道。
            if (ra !== rb || e.len <= 3.8) {
                uf[ra] = rb;
                pushConnector(e.x1, e.y1, e.x2, e.y2);
            }
        }
    }
    // 第二步：对仍孤立的分量用直线 / 单拐角 L 型 / 街区外环空廊 Z 型正交联络道做最小生成树连通。
    const corridorXs = [];
    const corridorYs = [];
    for (const d of (plan?.districts ?? [])) {
        corridorXs.push(d.x - d.w * 0.5 - 1.62, d.x + d.w * 0.5 + 1.62);
        corridorYs.push(d.y - d.d * 0.5 - 1.62, d.y + d.d * 0.5 + 1.62);
    }
    for (const r of roadOnly) {
        if (Math.abs(r.x2 - r.x1) < 0.1)
            corridorXs.push((r.x1 + r.x2) * 0.5);
        if (Math.abs(r.y2 - r.y1) < 0.1)
            corridorYs.push((r.y1 + r.y2) * 0.5);
    }
    const dedupeCoords = (vals) => {
        vals.sort((a, b) => a - b);
        const out = [];
        for (const v of vals)
            if (!out.length || v - out[out.length - 1] > 0.6)
                out.push(v);
        return out;
    };
    const xs = dedupeCoords(corridorXs);
    const ys = dedupeCoords(corridorYs);
    for (let round = 0; round < 3; round++) {
        const g = analyzeComponents(allSegs);
        if (g.compCount <= 1)
            break;
        const pad = round === 0 ? 0.06 : 0.01;
        const cands = [];
        // 2a. 节点向异分量线段做直线或单拐角 L 型正交连接。
        for (let i = 0; i < g.pts.length; i++) {
            const a = g.pts[i];
            const ca = g.compOf[i];
            for (let j = 0; j < allSegs.length; j++) {
                const cb = g.segComp[j];
                if (cb < 0 || cb === ca)
                    continue;
                const s = allSegs[j];
                const slen = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
                if (slen < 0.15)
                    continue;
                const ux = (s.x2 - s.x1) / slen, uy = (s.y2 - s.y1) / slen;
                const t = clamp(((a.x - s.x1) * ux + (a.y - s.y1) * uy) / slen, 0, 1);
                const hx = s.x1 + (s.x2 - s.x1) * t;
                const hy = s.y1 + (s.y2 - s.y1) * t;
                const manhattan = Math.abs(a.x - hx) + Math.abs(a.y - hy);
                if (manhattan > 24)
                    continue;
                if (Math.abs(a.x - hx) < 0.08) {
                    if (clearSeg(a.x, a.y, a.x, hy, pad)) {
                        cands.push({ ca, cb, len: Math.abs(a.y - hy), segs: [[a.x, a.y, a.x, hy]] });
                    }
                }
                else if (Math.abs(a.y - hy) < 0.08) {
                    if (clearSeg(a.x, a.y, hx, a.y, pad)) {
                        cands.push({ ca, cb, len: Math.abs(a.x - hx), segs: [[a.x, a.y, hx, a.y]] });
                    }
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
        // 2b. 若仍有被建筑遮挡的远距孤岛，仅对未打通的近邻点对沿最近的街区空廊试探 Z 型双拐角正交连接。
        if (round >= 1) {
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
                    if (ca === cb)
                        continue;
                    const baseDist = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
                    if (baseDist > 28)
                        continue;
                    const pk = ca < cb ? ca + ':' + cb : cb + ':' + ca;
                    const cap = Math.min(baseDist + 14, bestPairLen.get(pk) ?? Infinity);
                    const midY = (a.y + b.y) * 0.5;
                    let checkedY = 0;
                    for (let yi = 0; yi < ys.length && checkedY < 10; yi++) {
                        const my = ys[yi];
                        if (Math.abs(my - midY) > 10)
                            continue;
                        const len = Math.abs(a.y - my) + Math.abs(a.x - b.x) + Math.abs(b.y - my);
                        if (len + 1.0 >= cap)
                            continue;
                        checkedY++;
                        if (clearSeg(a.x, a.y, a.x, my, pad) && clearSeg(a.x, my, b.x, my, pad) && clearSeg(b.x, my, b.x, b.y, pad)) {
                            cands.push({ ca, cb, len: len + 1.0, segs: [[a.x, a.y, a.x, my], [a.x, my, b.x, my], [b.x, my, b.x, b.y]] });
                            bestPairLen.set(pk, len + 1.0);
                        }
                    }
                    const midX = (a.x + b.x) * 0.5;
                    let checkedX = 0;
                    for (let xi = 0; xi < xs.length && checkedX < 10; xi++) {
                        const mx = xs[xi];
                        if (Math.abs(mx - midX) > 10)
                            continue;
                        const len = Math.abs(a.x - mx) + Math.abs(a.y - b.y) + Math.abs(b.x - mx);
                        if (len + 1.0 >= cap)
                            continue;
                        checkedX++;
                        if (clearSeg(a.x, a.y, mx, a.y, pad) && clearSeg(mx, a.y, mx, b.y, pad) && clearSeg(mx, b.y, b.x, b.y, pad)) {
                            cands.push({ ca, cb, len: len + 1.0, segs: [[a.x, a.y, mx, a.y], [mx, a.y, mx, b.y], [mx, b.y, b.x, b.y]] });
                            bestPairLen.set(pk, len + 1.0);
                        }
                    }
                }
            }
        }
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
                pushConnector(x1, y1, x2, y2);
        }
        if (!merged && round === 0)
            continue;
        if (!merged && round >= 1)
            break;
    }
    return connectors;
}
/** 从城市道路、广场、建筑布局与依赖连线中构建三层物理分道路网。 */
export function buildWalkNetwork(plan, buildings, links = []) {
    const obstacles = [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxHeight = 6;
    for (const b of buildings) {
        const hw = b.w / 2, hd = b.d / 2, h = b.h ?? 4;
        obstacles.push({
            id: b.id,
            x: b.x,
            y: b.y,
            minX: b.x - hw - BUILDING_CLEARANCE,
            maxX: b.x + hw + BUILDING_CLEARANCE,
            minY: b.y - hd - BUILDING_CLEARANCE,
            maxY: b.y + hd + BUILDING_CLEARANCE,
            h,
        });
        minX = Math.min(minX, b.x - hw - 2);
        maxX = Math.max(maxX, b.x + hw + 2);
        minY = Math.min(minY, b.y - hd - 2);
        maxY = Math.max(maxY, b.y + hd + 2);
        if (h > maxHeight)
            maxHeight = h;
    }
    const rawRoads = (plan?.roads ?? []).map(r => ({
        x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2, major: !!r.major, isRoad: true,
    }));
    const connectors = computeOrthogonalConnectors(rawRoads, plan, obstacles);
    for (const c of connectors) {
        rawRoads.push({ x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2, major: false, isRoad: true });
    }
    for (const r of rawRoads) {
        minX = Math.min(minX, r.x1 - 1, r.x2 - 1);
        maxX = Math.max(maxX, r.x1 + 1, r.x2 + 1);
        minY = Math.min(minY, r.y1 - 1, r.y2 - 1);
        maxY = Math.max(maxY, r.y1 + 1, r.y2 + 1);
    }
    if (!rawRoads.length && buildings.length) {
        for (const b of buildings) {
            const rx = b.w / 2 + BUILDING_CLEARANCE + 0.36;
            const ry = b.d / 2 + BUILDING_CLEARANCE + 0.36;
            const pts = [
                [b.x - rx, b.y - ry],
                [b.x + rx, b.y - ry],
                [b.x + rx, b.y + ry],
                [b.x - rx, b.y + ry],
            ];
            for (let i = 0; i < 4; i++) {
                const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % 4];
                rawRoads.push({ x1, y1, x2, y2, major: false, isRoad: false });
            }
        }
    }
    if (!Number.isFinite(minX)) {
        minX = -10;
        maxX = 10;
        minY = -10;
        maxY = 10;
    }
    const splits = rawRoads.map(() => [0, 1]);
    for (let i = 0; i < rawRoads.length; i++) {
        const a = rawRoads[i];
        const dax = a.x2 - a.x1, day = a.y2 - a.y1;
        if (Math.hypot(dax, day) < 0.2)
            continue;
        for (let j = i + 1; j < rawRoads.length; j++) {
            const b = rawRoads[j];
            const dbx = b.x2 - b.x1, dby = b.y2 - b.y1;
            const denom = dax * dby - day * dbx;
            if (Math.abs(denom) > 1e-6) {
                const t = ((b.x1 - a.x1) * dby - (b.y1 - a.y1) * dbx) / denom;
                const u = ((b.x1 - a.x1) * day - (b.y1 - a.y1) * dax) / denom;
                if (t > 0.01 && t < 0.99 && u >= -0.04 && u <= 1.04)
                    splits[i].push(t);
                if (u > 0.01 && u < 0.99 && t >= -0.04 && t <= 1.04)
                    splits[j].push(u);
            }
        }
    }
    const nodes = [];
    const edges = [];
    const edgeKeys = new Set();
    const getNode = (x, y) => {
        for (let i = 0; i < nodes.length; i++) {
            if (Math.hypot(nodes[i].x - x, nodes[i].y - y) < 0.30)
                return i;
        }
        const id = nodes.length;
        nodes.push({ id, x, y, edges: [] });
        return id;
    };
    const laneFits = (ax, ay, bx, by, nx, ny, offset, pad) => !segmentHitsObstacle(ax + nx * offset, ay + ny * offset, bx + nx * offset, by + ny * offset, obstacles, pad) &&
        !segmentHitsObstacle(ax - nx * offset, ay - ny * offset, bx - nx * offset, by - ny * offset, obstacles, pad);
    for (let i = 0; i < rawRoads.length; i++) {
        const r = rawRoads[i];
        const ts = splits[i].sort((u, v) => u - v);
        for (let k = 0; k < ts.length - 1; k++) {
            const t0 = ts[k], t1 = ts[k + 1];
            if (t1 - t0 < 1e-3)
                continue;
            const ax = r.x1 + (r.x2 - r.x1) * t0;
            const ay = r.y1 + (r.y2 - r.y1) * t0;
            const bx = r.x1 + (r.x2 - r.x1) * t1;
            const by = r.y1 + (r.y2 - r.y1) * t1;
            const len = Math.hypot(bx - ax, by - ay);
            if (len < 0.22)
                continue;
            if (segmentHitsObstacle(ax, ay, bx, by, obstacles, 0.02))
                continue;
            const a = getNode(ax, ay);
            const b = getNode(bx, by);
            if (a === b)
                continue;
            const pairKey = a < b ? `${a}-${b}` : `${b}-${a}`;
            if (edgeKeys.has(pairKey))
                continue;
            edgeKeys.add(pairKey);
            const ux = (bx - ax) / len, uy = (by - ay) / len;
            const nx = -uy, ny = ux;
            // 先测算最外侧人行道宽度，再严格向内分配三层物理车道，保证任何路段上行人、骑行者与汽车之间均留出充足隔离净空。
            let maxOffset = 0;
            const pedCandidates = r.major
                ? [0.92, 0.84, 0.76, 0.66, 0.56, 0.44, 0.30, 0.12]
                : [0.72, 0.64, 0.56, 0.48, 0.38, 0.28, 0.18, 0.08];
            for (const c of pedCandidates) {
                if (laneFits(ax, ay, bx, by, nx, ny, c, 0.02)) {
                    maxOffset = c;
                    break;
                }
            }
            let carLaneOffset = 0, carAllowed = false;
            if (r.isRoad && maxOffset >= 0.48) {
                for (const c of r.major ? [0.24, 0.20, 0.16] : [0.18, 0.15]) {
                    if (maxOffset - c < 0.30)
                        continue;
                    if (laneFits(ax, ay, bx, by, nx, ny, c, 0.14)) {
                        carLaneOffset = c;
                        carAllowed = true;
                        break;
                    }
                }
            }
            let riderLaneOffset = 0, riderAllowed = false;
            if (r.isRoad && maxOffset >= 0.44) {
                const minRider = carAllowed ? carLaneOffset + 0.22 : 0.16;
                const maxRider = maxOffset - 0.24;
                for (const c of r.major ? [0.50, 0.46, 0.42] : [0.40, 0.36, 0.32]) {
                    if (c < minRider || c > maxRider)
                        continue;
                    if (laneFits(ax, ay, bx, by, nx, ny, c, 0.09)) {
                        riderLaneOffset = c;
                        riderAllowed = true;
                        break;
                    }
                }
                // 窄路放不下独立第三层时，骑行者安全退回内侧车道（仍与人行道保持 >=0.30 净空）。
                if (!riderAllowed && carAllowed) {
                    riderLaneOffset = carLaneOffset;
                    riderAllowed = true;
                }
            }
            const id = edges.length;
            edges.push({
                id, a, b, ax, ay, bx, by, ux, uy, nx, ny, len,
                major: r.major, isRoad: r.isRoad,
                carAllowed, riderAllowed,
                carLaneOffset, riderLaneOffset, maxOffset,
            });
            nodes[a].edges.push(id);
            nodes[b].edges.push(id);
        }
    }
    const plazas = [];
    for (const pl of (plan?.plazas ?? [])) {
        const baseR = Math.min(pl.w, pl.d) * 0.43;
        const walkR = baseR * 1.02;
        if (walkR < 0.7)
            continue;
        const validAngles = [];
        const samples = 24;
        for (let i = 0; i < samples; i++) {
            const ang = (i / samples) * Math.PI * 2;
            const px = pl.x + walkR * Math.cos(ang);
            const py = pl.y + walkR * Math.sin(ang);
            if (!pointInObstacle(px, py, obstacles, 0.06))
                validAngles.push(ang);
        }
        if (validAngles.length >= 16) {
            plazas.push({ cx: pl.x, cy: pl.y, radius: walkR, validAngles });
        }
    }
    const routes = buildDependencyRoutes(nodes, edges, buildings, links);
    return {
        nodes,
        edges,
        plazas,
        obstacles,
        buildings: buildings.map(b => ({ ...b })),
        connectors,
        routes,
        bounds: { minX, maxX, minY, maxY },
        maxHeight,
    };
}
/** 生成 4 种建筑制图风 3D 飞行器的局部->世界几何与地面投影。 */
export function aircraftGeometry(craft) {
    const { x, y, z, dx, dy, scale, kind, age } = craft;
    const rx = -dy, ry = dx;
    const bank = kind === 'glider' ? Math.sin(age * 1.3) * 0.14 : kind === 'airship' ? Math.sin(age * 0.7) * 0.05 : 0;
    const cb = Math.cos(bank), sb = Math.sin(bank);
    const pt = (lx, ly, lz = 0) => {
        const by = ly * cb - lz * sb;
        const bz = ly * sb + lz * cb;
        return [
            x + (lx * dx + by * rx) * scale,
            y + (lx * dy + by * ry) * scale,
            z + bz * scale,
        ];
    };
    const shDx = clamp(z * 0.16, 1.2, 4.2);
    const shDy = clamp(z * 0.14, 1.0, 3.6);
    const shadowPt = (lx, ly) => [
        x + shDx + (lx * dx + ly * rx) * scale * 0.88,
        y + shDy + (lx * dy + ly * ry) * scale * 0.88,
        0.04,
    ];
    const fills = [];
    const strokes = [];
    let shadow = [];
    if (kind === 'glider') {
        const nose = pt(1.05, 0, 0.02);
        const wingL = pt(-0.78, -0.95, 0.08);
        const wingR = pt(-0.78, 0.95, 0.08);
        const spineL = pt(-0.62, -0.14, 0.03);
        const spineR = pt(-0.62, 0.14, 0.03);
        const keel = pt(-0.56, 0, -0.20);
        fills.push({ points: [nose, wingL, spineL], shade: 'top' }, { points: [nose, spineR, wingR], shade: 'top' }, { points: [nose, spineL, keel], shade: 'side' }, { points: [nose, keel, spineR], shade: 'side' });
        strokes.push({ points: [nose, wingL, spineL, keel, spineR, wingR, nose], width: 0.95, closed: true }, { points: [nose, keel], width: 0.72, accent: true });
        shadow = [shadowPt(1.05, 0), shadowPt(-0.78, -0.95), shadowPt(-0.55, 0), shadowPt(-0.78, 0.95)];
    }
    else if (kind === 'prop') {
        const nose = pt(0.95, 0, 0);
        const tail = pt(-0.92, 0, 0.03);
        const wing = [pt(0.28, -1.18, 0.05), pt(0.28, 1.18, 0.05), pt(-0.14, 1.18, 0.05), pt(-0.14, -1.18, 0.05)];
        const body = [nose, pt(0.32, 0.14, 0.02), tail, pt(0.32, -0.14, 0.02)];
        const hTail = [pt(-0.66, -0.42, 0.04), pt(-0.66, 0.42, 0.04), pt(-0.90, 0.36, 0.04), pt(-0.90, -0.36, 0.04)];
        const vFin = [pt(-0.58, 0, 0.04), pt(-0.88, 0, 0.36), pt(-0.94, 0, 0.04)];
        fills.push({ points: wing, shade: 'top' }, { points: body, shade: 'side' }, { points: hTail, shade: 'top' }, { points: vFin, shade: 'accent' });
        const propAngle = age * 22;
        const pr = 0.28;
        const p1 = pt(1.02, Math.cos(propAngle) * pr, Math.sin(propAngle) * pr);
        const p2 = pt(1.02, -Math.cos(propAngle) * pr, -Math.sin(propAngle) * pr);
        const p3 = pt(1.02, -Math.sin(propAngle) * pr, Math.cos(propAngle) * pr);
        const p4 = pt(1.02, Math.sin(propAngle) * pr, -Math.cos(propAngle) * pr);
        strokes.push({ points: wing, width: 0.9, closed: true }, { points: body, width: 0.9, closed: true }, { points: hTail, width: 0.72, closed: true }, { points: vFin, width: 0.75, closed: true, accent: true }, { points: [p1, p2], width: 0.7, accent: true }, { points: [p3, p4], width: 0.55 });
        shadow = [
            shadowPt(0.95, 0), shadowPt(0.28, -1.18), shadowPt(-0.14, -1.18),
            shadowPt(-0.92, -0.38), shadowPt(-0.92, 0.38), shadowPt(-0.14, 1.18), shadowPt(0.28, 1.18),
        ];
    }
    else if (kind === 'jet') {
        const nose = pt(1.18, 0, 0);
        const tail = pt(-1.05, 0, 0.04);
        const body = [nose, pt(0.55, 0.13, 0.02), tail, pt(0.55, -0.13, 0.02)];
        const wingL = [pt(0.32, -0.12, 0.01), pt(-0.46, -1.24, 0.05), pt(-0.68, -1.18, 0.05), pt(-0.18, -0.12, 0.01)];
        const wingR = [pt(0.32, 0.12, 0.01), pt(-0.46, 1.24, 0.05), pt(-0.68, 1.18, 0.05), pt(-0.18, 0.12, 0.01)];
        const hTail = [pt(-0.74, -0.06, 0.05), pt(-1.04, -0.46, 0.07), pt(-1.12, -0.42, 0.07), pt(-0.96, 0, 0.05), pt(-1.12, 0.42, 0.07), pt(-1.04, 0.46, 0.07), pt(-0.74, 0.06, 0.05)];
        const vFin = [pt(-0.66, 0, 0.05), pt(-1.06, 0, 0.44), pt(-1.14, 0, 0.42), pt(-1.02, 0, 0.05)];
        fills.push({ points: wingL, shade: 'top' }, { points: wingR, shade: 'top' }, { points: hTail, shade: 'top' }, { points: body, shade: 'side' }, { points: vFin, shade: 'accent' });
        strokes.push({ points: wingL, width: 0.9, closed: true }, { points: wingR, width: 0.9, closed: true }, { points: body, width: 0.95, closed: true }, { points: hTail, width: 0.72, closed: true }, { points: vFin, width: 0.8, closed: true, accent: true }, { points: [pt(0.06, -0.46, -0.06), pt(-0.24, -0.46, -0.06)], width: 1.35, accent: true }, { points: [pt(0.06, 0.46, -0.06), pt(-0.24, 0.46, -0.06)], width: 1.35, accent: true });
        shadow = [
            shadowPt(1.18, 0), shadowPt(0.32, -0.14), shadowPt(-0.46, -1.24), shadowPt(-0.68, -1.16),
            shadowPt(-1.05, -0.44), shadowPt(-1.05, 0.44), shadowPt(-0.68, 1.16), shadowPt(-0.46, 1.24), shadowPt(0.32, 0.14),
        ];
    }
    else {
        const segs = 12;
        const rxHull = 1.05, ryHull = 0.36, rzHull = 0.34;
        const topOutline = [];
        const sideProfile = [];
        const shadowHull = [];
        for (let i = 0; i < segs; i++) {
            const a = (i / segs) * Math.PI * 2;
            topOutline.push(pt(Math.cos(a) * rxHull, Math.sin(a) * ryHull, 0.08));
            sideProfile.push(pt(Math.cos(a) * rxHull, 0, 0.08 + Math.sin(a) * rzHull));
            shadowHull.push(shadowPt(Math.cos(a) * rxHull, Math.sin(a) * ryHull));
        }
        const finTop = [pt(-0.56, 0, 0.32), pt(-1.06, 0, 0.50), pt(-1.04, 0, 0.12)];
        const finL = [pt(-0.62, -0.24, 0.08), pt(-1.04, -0.46, 0.08), pt(-1.02, -0.12, 0.08)];
        const finR = [pt(-0.62, 0.24, 0.08), pt(-1.04, 0.46, 0.08), pt(-1.02, 0.12, 0.08)];
        const gondola = [pt(0.24, -0.09, -0.34), pt(0.24, 0.09, -0.34), pt(-0.28, 0.09, -0.34), pt(-0.28, -0.09, -0.34)];
        fills.push({ points: topOutline, shade: 'top' }, { points: sideProfile, shade: 'side' }, { points: finTop, shade: 'accent' }, { points: finL, shade: 'side' }, { points: finR, shade: 'side' }, { points: gondola, shade: 'accent' });
        strokes.push({ points: topOutline, width: 0.9, closed: true }, { points: sideProfile, width: 0.78, closed: true }, { points: finTop, width: 0.75, closed: true, accent: true }, { points: finL, width: 0.68, closed: true }, { points: finR, width: 0.68, closed: true }, { points: gondola, width: 0.78, closed: true, accent: true }, { points: [pt(0.18, 0, -0.24), pt(0.18, 0, -0.34)], width: 0.55 }, { points: [pt(-0.22, 0, -0.24), pt(-0.22, 0, -0.34)], width: 0.55 });
        for (const frac of [-0.45, 0, 0.45]) {
            const lx = frac * rxHull;
            const k = Math.sqrt(Math.max(0.05, 1 - frac * frac));
            const rib = [];
            for (let i = 0; i <= 8; i++) {
                const a = (i / 8) * Math.PI * 2;
                rib.push(pt(lx, Math.cos(a) * ryHull * k, 0.08 + Math.sin(a) * rzHull * k));
            }
            strokes.push({ points: rib, width: 0.5, dashed: [2, 2] });
        }
        shadow = shadowHull;
    }
    const trails = [];
    if (craft.trail.length >= 2)
        trails.push(craft.trail);
    if (craft.trailRight && craft.trailRight.length >= 2)
        trails.push(craft.trailRight);
    return { fills, strokes, shadow, trails };
}
function pushVehicleBox(pt, x0, x1, hw, z0, z1, topShade, sideShade, fills, strokes, strokeWidth = 0.72, accentStroke = false) {
    const top = [pt(x1, -hw, z1), pt(x1, hw, z1), pt(x0, hw, z1), pt(x0, -hw, z1)];
    const sideL = [pt(x1, -hw, z0), pt(x0, -hw, z0), pt(x0, -hw, z1), pt(x1, -hw, z1)];
    const sideR = [pt(x1, hw, z0), pt(x0, hw, z0), pt(x0, hw, z1), pt(x1, hw, z1)];
    const front = [pt(x1, -hw, z0), pt(x1, hw, z0), pt(x1, hw, z1), pt(x1, -hw, z1)];
    const back = [pt(x0, -hw, z0), pt(x0, hw, z0), pt(x0, hw, z1), pt(x0, -hw, z1)];
    fills.push({ points: sideL, shade: sideShade }, { points: sideR, shade: sideShade }, { points: back, shade: sideShade }, { points: front, shade: sideShade }, { points: top, shade: topShade });
    strokes.push({ points: top, width: strokeWidth, closed: true, accent: accentStroke }, { points: front, width: strokeWidth * 0.85, closed: true }, { points: back, width: strokeWidth * 0.85, closed: true }, { points: [pt(x1, -hw, z0), pt(x0, -hw, z0)], width: strokeWidth * 0.75 }, { points: [pt(x1, hw, z0), pt(x0, hw, z0)], width: strokeWidth * 0.75 });
}
/** 生成 5 种汽车（轿车/掀背车/轿跑/SUV/厢式货车）与 3 种骑行者（骑车/摩托/摩托送货）的 3D 几何（含建筑门面半空间裁切）。 */
export function vehicleGeometry(v) {
    const geom = rawVehicleGeometry(v);
    if (v.portal && (v.phase === 'exiting' || v.phase === 'entering')) {
        return clipVehicleGeometryToPortal(geom, v.portal);
    }
    return geom;
}
function rawVehicleGeometry(v) {
    const { x, y, dx, dy, length, width, kind, pedalPhase } = v;
    const rx = -dy, ry = dx;
    const hl = length * 0.5, hw = width * 0.5;
    const pt = (lx, ly, lz = 0) => [
        x + lx * dx + ly * rx,
        y + lx * dy + ly * ry,
        lz,
    ];
    const shPt = (lx, ly) => [
        x + 0.05 + lx * dx + ly * rx,
        y + 0.06 + lx * dy + ly * ry,
        0.02,
    ];
    const fills = [];
    const strokes = [];
    const shadow = [
        shPt(hl * 1.04, -hw * 1.08),
        shPt(hl * 1.04, hw * 1.08),
        shPt(-hl * 1.04, hw * 1.08),
        shPt(-hl * 1.04, -hw * 1.08),
    ];
    if (kind === 'sedan') {
        pushVehicleBox(pt, -hl, hl, hw, 0.04, 0.18, 'top', 'side', fills, strokes, 0.75);
        pushVehicleBox(pt, -hl * 0.54, hl * 0.34, hw * 0.84, 0.18, 0.33, 'top', 'glass', fills, strokes, 0.65);
        strokes.push({ points: [pt(hl * 0.34, -hw * 0.82, 0.33), pt(hl * 0.56, -hw * 0.90, 0.18)], width: 0.55 }, { points: [pt(hl * 0.34, hw * 0.82, 0.33), pt(hl * 0.56, hw * 0.90, 0.18)], width: 0.55 });
    }
    else if (kind === 'hatchback') {
        pushVehicleBox(pt, -hl, hl, hw, 0.04, 0.19, 'top', 'side', fills, strokes, 0.75);
        pushVehicleBox(pt, -hl * 0.86, hl * 0.36, hw * 0.88, 0.19, 0.36, 'accent', 'glass', fills, strokes, 0.66);
        strokes.push({ points: [pt(-hl * 0.86, -hw * 0.86, 0.36), pt(-hl * 0.98, -hw * 0.92, 0.19)], width: 0.58 }, { points: [pt(-hl * 0.86, hw * 0.86, 0.36), pt(-hl * 0.98, hw * 0.92, 0.19)], width: 0.58 });
    }
    else if (kind === 'coupe') {
        pushVehicleBox(pt, -hl, hl, hw, 0.03, 0.15, 'accent', 'side', fills, strokes, 0.76, true);
        pushVehicleBox(pt, -hl * 0.48, hl * 0.22, hw * 0.78, 0.15, 0.27, 'top', 'glass', fills, strokes, 0.62);
        strokes.push({ points: [pt(hl * 0.96, 0, 0.155), pt(-hl * 0.92, 0, 0.155)], width: 0.95, accent: true }, { points: [pt(-hl * 0.48, -hw * 0.76, 0.27), pt(-hl * 0.88, -hw * 0.86, 0.15)], width: 0.55 }, { points: [pt(-hl * 0.48, hw * 0.76, 0.27), pt(-hl * 0.88, hw * 0.86, 0.15)], width: 0.55 });
    }
    else if (kind === 'suv') {
        pushVehicleBox(pt, -hl, hl, hw, 0.07, 0.24, 'top', 'side', fills, strokes, 0.78);
        pushVehicleBox(pt, -hl * 0.92, hl * 0.38, hw * 0.90, 0.24, 0.45, 'top', 'glass', fills, strokes, 0.70);
        strokes.push({ points: [pt(-hl * 0.82, -hw * 0.66, 0.47), pt(hl * 0.28, -hw * 0.66, 0.47)], width: 0.85, accent: true }, { points: [pt(-hl * 0.82, hw * 0.66, 0.47), pt(hl * 0.28, hw * 0.66, 0.47)], width: 0.85, accent: true }, { points: [pt(-hl * 0.28, -hw * 0.90, 0.24), pt(-hl * 0.28, -hw * 0.90, 0.45)], width: 0.55 }, { points: [pt(-hl * 0.28, hw * 0.90, 0.24), pt(-hl * 0.28, hw * 0.90, 0.45)], width: 0.55 });
    }
    else if (kind === 'truck') {
        pushVehicleBox(pt, hl * 0.36, hl, hw * 0.92, 0.04, 0.38, 'accent', 'glass', fills, strokes, 0.72, true);
        pushVehicleBox(pt, -hl, hl * 0.30, hw, 0.06, 0.52, 'top', 'side', fills, strokes, 0.78);
        strokes.push({ points: [pt(-hl * 0.35, -hw, 0.08), pt(-hl * 0.35, -hw, 0.52)], width: 0.5 }, { points: [pt(-hl * 0.35, hw, 0.08), pt(-hl * 0.35, hw, 0.52)], width: 0.5 });
    }
    else if (kind === 'cyclist') {
        const pedal = Math.sin(pedalPhase) * 0.07;
        const wheelF = [pt(hl * 0.95, 0, 0.02), pt(hl * 0.68, 0, 0.22), pt(hl * 0.40, 0, 0.02)];
        const wheelR = [pt(-hl * 0.95, 0, 0.02), pt(-hl * 0.68, 0, 0.22), pt(-hl * 0.40, 0, 0.02)];
        fills.push({ points: [pt(hl * 0.42, 0, 0.34), pt(-hl * 0.20, 0, 0.36), pt(0, 0, 0.14)], shade: 'glass' });
        strokes.push({ points: wheelF, width: 0.85, closed: true }, { points: wheelR, width: 0.85, closed: true }, { points: [pt(-hl * 0.68, 0, 0.14), pt(0, 0, 0.14), pt(hl * 0.44, 0, 0.36), pt(-hl * 0.20, 0, 0.36), pt(-hl * 0.68, 0, 0.14)], width: 0.8, accent: true }, { points: [pt(hl * 0.68, 0, 0.14), pt(hl * 0.42, 0, 0.44)], width: 0.78 }, { points: [pt(hl * 0.42, -hw * 0.95, 0.44), pt(hl * 0.42, hw * 0.95, 0.44)], width: 0.78 }, { points: [pt(-hl * 0.14, 0, 0.38), pt(hl * 0.12, 0, 0.68)], width: 1.45, accent: true }, { points: [pt(hl * 0.10, 0, 0.64), pt(hl * 0.40, -hw * 0.65, 0.44)], width: 0.72 }, { points: [pt(hl * 0.10, 0, 0.64), pt(hl * 0.40, hw * 0.65, 0.44)], width: 0.72 }, { points: [pt(-hl * 0.12, -0.03, 0.38), pt(0.02 + pedal, -0.04, 0.16 + Math.abs(pedal))], width: 0.78 }, { points: [pt(-hl * 0.12, 0.03, 0.38), pt(0.02 - pedal, 0.04, 0.16 + Math.abs(pedal))], width: 0.78 });
        return {
            fills, strokes, shadow,
            headlights: [pt(hl * 0.52, 0, 0.38)],
            taillights: [pt(-hl * 0.88, 0, 0.22)],
            riderHead: pt(hl * 0.18, 0, 0.79),
        };
    }
    else if (kind === 'moto') {
        pushVehicleBox(pt, -hl * 0.78, hl * 0.72, hw * 0.58, 0.08, 0.28, 'side', 'side', fills, strokes, 0.75);
        fills.push({ points: [pt(hl * 0.42, -hw * 0.55, 0.28), pt(hl * 0.68, 0, 0.44), pt(hl * 0.42, hw * 0.55, 0.28)], shade: 'glass' });
        strokes.push({ points: [pt(hl * 0.46, -hw * 0.92, 0.40), pt(hl * 0.46, hw * 0.92, 0.40)], width: 0.85 }, { points: [pt(-hl * 0.18, 0, 0.30), pt(hl * 0.08, 0, 0.64)], width: 1.65, accent: true }, { points: [pt(hl * 0.06, 0, 0.60), pt(hl * 0.42, -hw * 0.75, 0.40)], width: 0.76 }, { points: [pt(hl * 0.06, 0, 0.60), pt(hl * 0.42, hw * 0.75, 0.40)], width: 0.76 }, { points: [pt(-hl * 0.16, -hw * 0.60, 0.32), pt(0.02, -hw * 0.65, 0.14)], width: 0.8 }, { points: [pt(-hl * 0.16, hw * 0.60, 0.32), pt(0.02, hw * 0.65, 0.14)], width: 0.8 });
        return {
            fills, strokes, shadow,
            headlights: [pt(hl * 0.82, 0, 0.28)],
            taillights: [pt(-hl * 0.84, 0, 0.24)],
            riderHead: pt(hl * 0.14, 0, 0.77),
        };
    }
    else {
        pushVehicleBox(pt, -hl * 0.88, hl * 0.76, hw * 0.56, 0.08, 0.26, 'side', 'side', fills, strokes, 0.72);
        pushVehicleBox(pt, -hl * 0.96, -hl * 0.24, hw * 0.86, 0.26, 0.62, 'accent', 'accent', fills, strokes, 0.78, true);
        strokes.push({ points: [pt(hl * 0.48, -hw * 0.88, 0.40), pt(hl * 0.48, hw * 0.88, 0.40)], width: 0.82 }, { points: [pt(hl * 0.02, 0, 0.28), pt(hl * 0.18, 0, 0.63)], width: 1.58 }, { points: [pt(hl * 0.16, 0, 0.58), pt(hl * 0.46, -hw * 0.72, 0.40)], width: 0.74 }, { points: [pt(hl * 0.16, 0, 0.58), pt(hl * 0.46, hw * 0.72, 0.40)], width: 0.74 });
        return {
            fills, strokes, shadow,
            headlights: [pt(hl * 0.82, 0, 0.27)],
            taillights: [pt(-hl * 0.98, 0, 0.22)],
            riderHead: pt(hl * 0.22, 0, 0.76),
        };
    }
    const lightZ = kind === 'coupe' ? 0.11 : kind === 'suv' ? 0.17 : 0.14;
    const headlights = [pt(hl * 1.01, -hw * 0.62, lightZ), pt(hl * 1.01, hw * 0.62, lightZ)];
    const taillights = [pt(-hl * 1.01, -hw * 0.64, lightZ), pt(-hl * 1.01, hw * 0.64, lightZ)];
    return { fills, strokes, shadow, headlights, taillights };
}
/** 检测点 (px, py) 是否与某辆汽车或骑行者的碰撞包络重叠。 */
export function pointHitsVehicle(px, py, v, extraPad = 0.08) {
    const vx = px - v.x, vy = py - v.y;
    const along = Math.abs(vx * v.dx + vy * v.dy);
    const lateral = Math.abs(vx * (-v.dy) + vy * v.dx);
    return along < v.length * 0.5 + extraPad && lateral < v.width * 0.5 + extraPad;
}
/** 创建城市动态生态世界（三层物理分道防堵车 + 依赖路径通勤 + 飞行器巡航）。 */
export function createAmbientWorld(options = {}) {
    const rand = createRng(options.seed ?? 0x51a7c3);
    const maxPedestrians = options.maxPedestrians ?? 52;
    const maxVehicles = options.maxVehicles ?? 34;
    const maxAircraft = options.maxAircraft ?? 2;
    const firstAircraftDelay = options.firstAircraftDelay ?? 5.0;
    let network = {
        nodes: [], edges: [], plazas: [], obstacles: [], buildings: [], connectors: [], routes: [],
        bounds: { minX: -10, maxX: 10, minY: -10, maxY: 10 },
        maxHeight: 6,
    };
    let buildingById = new Map();
    const pedestrians = [];
    const vehicles = [];
    const aircraft = [];
    let nextId = 1;
    let timelinePlaying = false;
    let speedScale = 1;
    let scrubImpulse = 0;
    let scrubSuppressTimer = 0;
    let pedSpawnTimer = 0.12;
    let vehSpawnTimer = 0.18;
    let aircraftSpawnTimer = firstAircraftDelay;
    let lastAircraftKind = null;
    let lastVehicleKind = null;
    function isRider(kind) {
        return kind === 'cyclist' || kind === 'moto' || kind === 'delivery';
    }
    function roadEdgesForKind(kind) {
        const rider = isRider(kind);
        return network.edges.filter(e => e.isRoad && e.len >= 0.8 && (rider ? e.riderAllowed : e.carAllowed));
    }
    function targetPedCount() {
        if (network.routes.length) {
            return clamp(Math.round(network.routes.length * 0.9 + network.edges.length * 0.45), 10, maxPedestrians);
        }
        const capacity = Math.round(network.edges.length * 0.84 + network.plazas.length * 4);
        if (!network.edges.length && !network.plazas.length)
            return 0;
        return clamp(capacity, Math.min(10, network.edges.length * 2 + network.plazas.length * 2), maxPedestrians);
    }
    function targetVehicleCount() {
        const roadCount = network.edges.filter(e => e.isRoad && (e.carAllowed || e.riderAllowed) && e.len >= 0.8).length;
        if (!roadCount)
            return 0;
        if (network.routes.length) {
            return clamp(Math.round(network.routes.length * 0.65 + roadCount * 0.25), Math.min(6, roadCount * 2), maxVehicles);
        }
        return clamp(Math.round(roadCount * 0.48), Math.min(4, roadCount), maxVehicles);
    }
    function pickDependencyRoute(list = network.routes) {
        if (!list.length)
            return null;
        let totalW = 0;
        for (const r of list)
            totalW += Math.sqrt(r.weight);
        let pick = rand() * totalW;
        for (const r of list) {
            pick -= Math.sqrt(r.weight);
            if (pick <= 0)
                return r;
        }
        return list[0];
    }
    function portalOutDist(x, y, portal) {
        return (x - portal.doorX) * portal.outX + (y - portal.doorY) * portal.outY;
    }
    function isVehicleHiddenInside(v) {
        if (!v.portal || v.phase === 'travel')
            return false;
        return portalOutDist(v.x, v.y, v.portal) < -v.length * 0.45;
    }
    function isPedHiddenInside(p) {
        if (!p.portal || p.phase === 'travel')
            return false;
        return portalOutDist(p.x, p.y, p.portal) < -0.04;
    }
    function findNearbyBuildingPortal(roadX, roadY, inset, preferredId, lateralShift = 0) {
        if (preferredId) {
            const pref = buildingById.get(preferredId);
            if (pref && Math.hypot(pref.x - roadX, pref.y - roadY) <= 6.5) {
                const portal = buildBuildingPortal(pref, roadX, roadY, inset, network.obstacles, lateralShift);
                if (portal)
                    return portal;
            }
        }
        let best = null;
        let bestDist = 5.5;
        for (let i = 0; i < network.buildings.length; i++) {
            const b = network.buildings[i];
            const d = Math.hypot(b.x - roadX, b.y - roadY);
            if (d >= bestDist)
                continue;
            const portal = buildBuildingPortal(b, roadX, roadY, inset, network.obstacles, lateralShift);
            if (portal) {
                bestDist = d;
                best = portal;
            }
        }
        return best;
    }
    function portalBusyForVehicle(buildingId) {
        for (let i = 0; i < vehicles.length; i++) {
            const o = vehicles[i];
            if (o.portal && o.portal.buildingId === buildingId && o.phase !== 'travel')
                return true;
        }
        return false;
    }
    /** 行人拥有独立最外侧人行道；仅在过路口目标点已被车身实体占据时短暂止步，既零碰撞又绝不互锁。 */
    function pedBlockedByVehicleBody(px, py) {
        for (let i = 0; i < vehicles.length; i++) {
            const v = vehicles[i];
            if (v.alpha <= 0.02 || isVehicleHiddenInside(v))
                continue;
            if (Math.abs(px - v.x) > 0.75 || Math.abs(py - v.y) > 0.75)
                continue;
            if (pointHitsVehicle(px, py, v, 0.05))
                return true;
        }
        return false;
    }
    function updatePedPosition(p, smooth = false) {
        if (p.mode === 'road') {
            const edge = network.edges[p.edgeId];
            if (!edge)
                return false;
            const off = clamp(p.laneOffset, -edge.maxOffset, edge.maxOffset);
            const tx = edge.ax + (edge.bx - edge.ax) * p.t + edge.nx * off;
            const ty = edge.ay + (edge.by - edge.ay) * p.t + edge.ny * off;
            if (pointInObstacle(tx, ty, network.obstacles))
                return false;
            const dist = Math.hypot(tx - p.x, ty - p.y);
            const nx = smooth && dist > 0.14 && dist < 1.8 ? p.x + (tx - p.x) * 0.45 : tx;
            const ny = smooth && dist > 0.14 && dist < 1.8 ? p.y + (ty - p.y) * 0.45 : ty;
            if (pedBlockedByVehicleBody(nx, ny))
                return false;
            p.x = nx;
            p.y = ny;
            p.dx = edge.ux * p.dir;
            p.dy = edge.uy * p.dir;
            return true;
        }
        else {
            const pl = network.plazas[p.plazaIndex];
            if (!pl)
                return false;
            const tx = pl.cx + p.radius * Math.cos(p.angle);
            const ty = pl.cy + p.radius * Math.sin(p.angle);
            if (pointInObstacle(tx, ty, network.obstacles))
                return false;
            if (pedBlockedByVehicleBody(tx, ty))
                return false;
            p.x = tx;
            p.y = ty;
            p.dx = -Math.sin(p.angle) * p.angularDir;
            p.dy = Math.cos(p.angle) * p.angularDir;
            return true;
        }
    }
    function startFadeOut(p) {
        if (p.fadingOut)
            return;
        p.fadingOut = true;
        p.fadeOutElapsed = 0;
        p.fadeOutStartAlpha = Math.max(0.05, p.alpha);
    }
    function startVehicleFadeOut(v) {
        if (v.fadingOut)
            return;
        v.fadingOut = true;
        v.fadeOutElapsed = 0;
        v.fadeOutStartAlpha = Math.max(0.05, v.alpha);
    }
    function enterBuildingForPed(p, preferredId) {
        const portal = findNearbyBuildingPortal(p.x, p.y, 0.45, preferredId, 0.48);
        if (!portal) {
            startFadeOut(p);
            return;
        }
        p.phase = 'entering';
        p.portal = portal;
        p.portalT = 0;
        const dx = portal.inX - portal.roadX;
        const dy = portal.inY - portal.roadY;
        const dl = Math.hypot(dx, dy) || 1;
        p.dx = dx / dl;
        p.dy = dy / dl;
    }
    function enterBuildingForVehicle(v, preferredId) {
        const inset = Math.max(0.50, v.length * 0.72);
        const portal = findNearbyBuildingPortal(v.x, v.y, inset, preferredId, -0.34);
        if (!portal) {
            startVehicleFadeOut(v);
            return;
        }
        v.phase = 'entering';
        v.portal = portal;
        v.portalT = 0;
    }
    function spawnPedestrian(prewarm = false) {
        if (network.routes.length) {
            for (let attempt = 0; attempt < 10; attempt++) {
                const route = pickDependencyRoute();
                if (!route)
                    break;
                const stepIdx = prewarm ? Math.floor(rand() * route.steps.length) : 0;
                const st = route.steps[stepIdx];
                const edge = network.edges[st.edgeId];
                if (!edge)
                    continue;
                const t = prewarm ? st.startT + (st.endT - st.startT) * rand() : st.startT;
                const fromB = buildingById.get(route.from);
                const side = fromB
                    ? (((fromB.x - edge.ax) * edge.nx + (fromB.y - edge.ay) * edge.ny) >= 0 ? 1 : -1)
                    : (rand() < 0.5 ? 1 : -1);
                // 靠最外侧独立人行道行走，与机动车道和非机动车道彻底分离。
                const laneOffset = side * edge.maxOffset * (0.94 + rand() * 0.06);
                const roadX = edge.ax + (edge.bx - edge.ax) * t + edge.nx * laneOffset;
                const roadY = edge.ay + (edge.by - edge.ay) * t + edge.ny * laneOffset;
                const portal = !prewarm ? findNearbyBuildingPortal(roadX, roadY, 0.45, route.from, 0.48) : null;
                const speed = 0.72 + rand() * 0.45;
                const life = Math.max(14, (route.totalLen / speed) * 2.4 + 8);
                const age = prewarm ? 1.2 + rand() * 2.5 : 0;
                const ped = {
                    id: nextId++,
                    mode: 'road',
                    phase: portal ? 'exiting' : 'travel',
                    portal,
                    portalT: 0,
                    edgeId: edge.id,
                    dir: st.dir,
                    t,
                    laneOffset,
                    route,
                    routeStep: stepIdx,
                    fromId: route.from,
                    toId: route.to,
                    plazaIndex: -1,
                    angle: 0,
                    radius: 0,
                    angularDir: 1,
                    x: portal ? portal.inX : 0,
                    y: portal ? portal.inY : 0,
                    dx: portal ? (portal.roadX - portal.inX) / portal.len : edge.ux * st.dir,
                    dy: portal ? (portal.roadY - portal.inY) / portal.len : edge.uy * st.dir,
                    speed,
                    stride: rand() * Math.PI * 2,
                    age, life,
                    fadeInDur: 0.9, fadeOutDur: 1.0,
                    fadingOut: false, fadeOutElapsed: 0, fadeOutStartAlpha: 1,
                    pauseLeft: 0,
                    alpha: prewarm ? 1 : 0,
                    variant: Math.floor(rand() * 3),
                };
                if (portal) {
                    pedestrians.push(ped);
                    return ped;
                }
                if (updatePedPosition(ped, false)) {
                    pedestrians.push(ped);
                    return ped;
                }
            }
            return null;
        }
        const hasRoads = network.edges.length > 0;
        const hasPlazas = network.plazas.length > 0;
        if (!hasRoads && !hasPlazas)
            return null;
        const pickPlaza = hasPlazas && (!hasRoads || rand() < 0.24);
        if (pickPlaza) {
            for (let attempt = 0; attempt < 6; attempt++) {
                const plazaIndex = Math.floor(rand() * network.plazas.length);
                const pl = network.plazas[plazaIndex];
                const angle = pl.validAngles[Math.floor(rand() * pl.validAngles.length)];
                const radius = pl.radius * (0.94 + rand() * 0.12);
                const angularDir = rand() < 0.5 ? 1 : -1;
                const life = 14 + rand() * 14;
                const age = prewarm ? rand() * (life * 0.5) : 0;
                const ped = {
                    id: nextId++,
                    mode: 'plaza',
                    phase: 'travel',
                    portal: null,
                    portalT: 0,
                    edgeId: -1, dir: 1, t: 0, laneOffset: 0,
                    route: null, routeStep: 0,
                    plazaIndex, angle, radius, angularDir,
                    x: 0, y: 0, dx: 1, dy: 0,
                    speed: 0.45 + rand() * 0.35,
                    stride: rand() * Math.PI * 2,
                    age, life, fadeInDur: 1.0, fadeOutDur: 1.2,
                    fadingOut: false, fadeOutElapsed: 0, fadeOutStartAlpha: 1,
                    pauseLeft: 0, alpha: prewarm ? smoothstep(age / 1.0) : 0,
                    variant: Math.floor(rand() * 3),
                };
                if (updatePedPosition(ped, false)) {
                    pedestrians.push(ped);
                    return ped;
                }
            }
            return null;
        }
        for (let attempt = 0; attempt < 10; attempt++) {
            const edge = network.edges[Math.floor(rand() * network.edges.length)];
            const dir = rand() < 0.5 ? 1 : -1;
            const t = 0.08 + rand() * 0.84;
            const side = rand() < 0.5 ? 1 : -1;
            const laneOffset = side * edge.maxOffset * (0.94 + rand() * 0.06);
            const roadX = edge.ax + (edge.bx - edge.ax) * t + edge.nx * laneOffset;
            const roadY = edge.ay + (edge.by - edge.ay) * t + edge.ny * laneOffset;
            const portal = !prewarm ? findNearbyBuildingPortal(roadX, roadY, 0.45, undefined, 0.48) : null;
            const life = 14 + rand() * 14;
            const age = prewarm ? rand() * (life * 0.55) : 0;
            const ped = {
                id: nextId++,
                mode: 'road',
                phase: portal ? 'exiting' : 'travel',
                portal,
                portalT: 0,
                edgeId: edge.id, dir, t, laneOffset,
                route: null, routeStep: 0,
                plazaIndex: -1, angle: 0, radius: 0, angularDir: 1,
                x: portal ? portal.inX : 0,
                y: portal ? portal.inY : 0,
                dx: portal ? (portal.roadX - portal.inX) / portal.len : edge.ux * dir,
                dy: portal ? (portal.roadY - portal.inY) / portal.len : edge.uy * dir,
                speed: 0.65 + rand() * 0.45,
                stride: rand() * Math.PI * 2,
                age, life, fadeInDur: 1.0, fadeOutDur: 1.2,
                fadingOut: false, fadeOutElapsed: 0, fadeOutStartAlpha: 1,
                pauseLeft: 0, alpha: prewarm ? smoothstep(age / 1.0) : 0,
                variant: Math.floor(rand() * 3),
            };
            if (portal) {
                pedestrians.push(ped);
                return ped;
            }
            if (updatePedPosition(ped, false)) {
                pedestrians.push(ped);
                return ped;
            }
        }
        return null;
    }
    function advanceRoutedPedestrian(p, signedStep) {
        const route = p.route;
        let remaining = signedStep;
        let hops = 0;
        while (Math.abs(remaining) > 1e-5 && hops < 6) {
            hops++;
            const st = route.steps[p.routeStep];
            if (!st) {
                startFadeOut(p);
                return;
            }
            const edge = network.edges[st.edgeId];
            if (!edge) {
                startFadeOut(p);
                return;
            }
            const forward = remaining >= 0;
            const moveDir = forward ? st.dir : -st.dir;
            const targetT = forward ? st.endT : st.startT;
            const distToTarget = Math.abs(targetT - p.t) * edge.len;
            if (Math.abs(remaining) < distToTarget) {
                const prevT = p.t;
                p.t += (Math.abs(remaining) / edge.len) * moveDir;
                p.dir = st.dir;
                if (!updatePedPosition(p, true)) {
                    p.t = prevT;
                    return;
                }
                return;
            }
            const leftover = Math.abs(remaining) - distToTarget;
            const nextStepIdx = p.routeStep + (forward ? 1 : -1);
            if (nextStepIdx < 0 || nextStepIdx >= route.steps.length) {
                p.t = targetT;
                updatePedPosition(p, true);
                enterBuildingForPed(p, forward ? p.toId : p.fromId);
                return;
            }
            p.routeStep = nextStepIdx;
            const nextSt = route.steps[nextStepIdx];
            const nextEdge = network.edges[nextSt.edgeId];
            if (!nextEdge) {
                startFadeOut(p);
                return;
            }
            p.edgeId = nextSt.edgeId;
            p.dir = nextSt.dir;
            p.t = forward ? nextSt.startT : nextSt.endT;
            const sign = p.laneOffset >= 0 ? 1 : -1;
            p.laneOffset = sign * nextEdge.maxOffset * 0.96;
            if (!updatePedPosition(p, true)) {
                startFadeOut(p);
                return;
            }
            remaining = forward ? leftover : -leftover;
        }
    }
    function advanceRoadPedestrian(p, signedStep) {
        if (p.route)
            return advanceRoutedPedestrian(p, signedStep);
        let remaining = signedStep;
        let hops = 0;
        while (Math.abs(remaining) > 1e-5 && hops < 4) {
            hops++;
            const edge = network.edges[p.edgeId];
            if (!edge) {
                startFadeOut(p);
                return;
            }
            const moveDir = remaining >= 0 ? p.dir : -p.dir;
            const dt = (Math.abs(remaining) / edge.len) * moveDir;
            const nextT = p.t + dt;
            if (nextT >= 0 && nextT <= 1) {
                const prevT = p.t;
                p.t = nextT;
                if (!updatePedPosition(p, true)) {
                    p.t = prevT;
                    return;
                }
                return;
            }
            const hitEnd = nextT > 1;
            const overshoot = hitEnd ? (nextT - 1) * edge.len : -nextT * edge.len;
            const nodeId = hitEnd ? edge.b : edge.a;
            const node = network.nodes[nodeId];
            const candidates = (node?.edges ?? []).filter(eid => eid !== edge.id);
            if (!candidates.length) {
                p.t = hitEnd ? 1 : 0;
                updatePedPosition(p, true);
                enterBuildingForPed(p);
                return;
            }
            const curDx = edge.ux * moveDir, curDy = edge.uy * moveDir;
            let chosenId = candidates[0];
            let bestScore = -Infinity;
            for (const eid of candidates) {
                const e2 = network.edges[eid];
                const dir2 = e2.a === nodeId ? 1 : -1;
                const dot = (e2.ux * dir2) * curDx + (e2.uy * dir2) * curDy;
                const score = dot * 0.65 + rand() * 0.75;
                if (score > bestScore) {
                    bestScore = score;
                    chosenId = eid;
                }
            }
            const nextEdge = network.edges[chosenId];
            const nextDir = nextEdge.a === nodeId ? 1 : -1;
            p.edgeId = chosenId;
            p.dir = remaining >= 0 ? nextDir : -nextDir;
            p.t = nextDir === 1 ? 0 : 1;
            p.laneOffset = clamp(p.laneOffset, -nextEdge.maxOffset, nextEdge.maxOffset);
            remaining = remaining >= 0 ? overshoot : -overshoot;
            if (!updatePedPosition(p, true)) {
                startFadeOut(p);
                return;
            }
        }
    }
    function pickVehicleKind() {
        const weights = [
            ['sedan', 0.17],
            ['hatchback', 0.14],
            ['coupe', 0.11],
            ['suv', 0.14],
            ['truck', 0.10],
            ['cyclist', 0.12],
            ['moto', 0.10],
            ['delivery', 0.12],
        ];
        for (let tries = 0; tries < 4; tries++) {
            let r = rand();
            for (const [k, w] of weights) {
                r -= w;
                if (r <= 0) {
                    if (k !== lastVehicleKind || tries === 3) {
                        lastVehicleKind = k;
                        return k;
                    }
                    break;
                }
            }
        }
        lastVehicleKind = 'sedan';
        return 'sedan';
    }
    function vehiclePosOnEdge(edge, t, dir, kind) {
        // 严格物理分道：汽车走内侧机动车道（carLaneOffset），骑行者走独立非机动车道（riderLaneOffset）。
        const baseOff = isRider(kind) ? edge.riderLaneOffset : edge.carLaneOffset;
        const laneOffset = -dir * baseOff;
        return {
            x: edge.ax + (edge.bx - edge.ax) * t + edge.nx * laneOffset,
            y: edge.ay + (edge.by - edge.ay) * t + edge.ny * laneOffset,
            dx: edge.ux * dir,
            dy: edge.uy * dir,
            laneOffset,
        };
    }
    function countOnEdgeDir(edgeId, dir, riderClass) {
        let n = 0;
        for (let i = 0; i < vehicles.length; i++) {
            const o = vehicles[i];
            if (!o.fadingOut && o.edgeId === edgeId && o.dir === dir && isRider(o.kind) === riderClass)
                n++;
        }
        return n;
    }
    function vehicleClearAt(v, nx, ny, ndx, ndy, pedPad = 0.05, vehPad = 0.08, excludeBuildingId) {
        const hl = v.length * 0.5, hw = v.width * 0.5;
        if (pointInObstacle(nx, ny, network.obstacles, excludeBuildingId ? 0 : hw * 0.80, excludeBuildingId))
            return false;
        // 1. 行人硬防撞：仅拦截真正落入当前车道包络内的外部行人。
        const pedRange = hl + pedPad + 0.35;
        for (let i = 0; i < pedestrians.length; i++) {
            const p = pedestrians[i];
            if (p.alpha <= 0.02 || isPedHiddenInside(p))
                continue;
            const vx = p.x - nx, vy = p.y - ny;
            if (Math.abs(vx) > pedRange || Math.abs(vy) > pedRange)
                continue;
            const along = Math.abs(vx * ndx + vy * ndy);
            const lateral = Math.abs(vx * (-ndy) + vy * ndx);
            if (along < hl + pedPad && lateral < hw + pedPad)
                return false;
        }
        // 2. 车辆/骑行者防重叠：道路上忽略对向车道来车（物理分道已错开），但建筑出入口通道上严格防迎面重叠。
        const vehRange = hl + 0.55 + vehPad;
        for (let i = 0; i < vehicles.length; i++) {
            const o = vehicles[i];
            if (o.id === v.id || isVehicleHiddenInside(o))
                continue;
            const vx = o.x - nx, vy = o.y - ny;
            if (Math.abs(vx) > vehRange || Math.abs(vy) > vehRange)
                continue;
            const dot = ndx * o.dx + ndy * o.dy;
            if (dot < -0.5 && v.phase === 'travel' && o.phase === 'travel')
                continue;
            const along = Math.abs(vx * ndx + vy * ndy);
            const lateral = Math.abs(vx * (-ndy) + vy * ndx);
            if (along < hl + o.length * 0.5 + vehPad && lateral < hw + o.width * 0.5 + 0.06)
                return false;
        }
        return true;
    }
    /**
     * 顺滑防堵车速度规划：
     * - 礼让真正进入自身车道前方的横穿行人；
     * - 同向同车道追近慢车时平滑匹配前车速度（编队匀速跟车，不急刹停死）；
     * - 忽略对向车道来车与建筑室内车辆；
     * - 十字路口垂直来车按先入优先礼让（谁离交点更近谁先走）。
     */
    function desiredVehicleSpeed(v, baseMax, pedsOnly = false) {
        const hl = v.length * 0.5, hw = v.width * 0.5;
        let targetSpeed = baseMax;
        let yielding = false;
        // 1. 仅礼让真正进入本车道车头前方走廊的外部行人（车身侧面行人不停，防止与过街行人互锁）。
        const pedLook = hl + 1.05;
        for (let i = 0; i < pedestrians.length; i++) {
            const p = pedestrians[i];
            if (p.alpha <= 0.02 || isPedHiddenInside(p))
                continue;
            const vx = p.x - v.x, vy = p.y - v.y;
            if (Math.abs(vx) > pedLook || Math.abs(vy) > pedLook)
                continue;
            const along = vx * v.dx + vy * v.dy;
            const lateral = Math.abs(vx * (-v.dy) + vy * v.dx);
            if (lateral < hw + 0.10 && along > hl * 0.45 && along < hl + 0.92) {
                const gap = along - hl;
                if (gap <= 0.24)
                    return { targetSpeed: 0, yielding: true };
                targetSpeed = Math.min(targetSpeed, baseMax * clamp((gap - 0.24) / 0.68, 0, 1));
                yielding = true;
            }
        }
        if (pedsOnly)
            return { targetSpeed, yielding };
        const vRider = isRider(v.kind);
        const vehLook = hl + 1.85;
        for (let i = 0; i < vehicles.length; i++) {
            const o = vehicles[i];
            if (o.id === v.id || isVehicleHiddenInside(o))
                continue;
            const vx = o.x - v.x, vy = o.y - v.y;
            if (Math.abs(vx) > vehLook || Math.abs(vy) > vehLook)
                continue;
            const dot = v.dx * o.dx + v.dy * o.dy;
            // 忽略对向车道来车。
            if (dot < -0.5)
                continue;
            const along = vx * v.dx + vy * v.dy;
            const lateral = Math.abs(vx * (-v.dy) + vy * v.dx);
            if (dot > 0.55) {
                // 同向同车道顺滑跟车：非机动车道与机动车道物理隔离，不跨道互相堵死。
                if (isRider(o.kind) !== vRider && lateral >= hw + o.width * 0.5 + 0.04)
                    continue;
                if (lateral < hw + o.width * 0.5 + 0.08 && along > 0 && along < hl + o.length * 0.5 + 1.25) {
                    const gap = along - hl - o.length * 0.5;
                    if (gap <= 0.30)
                        return { targetSpeed: 0, yielding: true };
                    // 平滑匹配前车巡航速度，编队流畅前行而不是急刹停死。
                    const blend = clamp((gap - 0.30) / 0.95, 0, 1);
                    const matchSpd = o.speed * 0.95 + (baseMax - o.speed * 0.95) * blend;
                    targetSpeed = Math.min(targetSpeed, Math.max(0, matchSpd));
                    if (o.speed < 0.15 && gap < 0.55)
                        yielding = true;
                }
            }
            else {
                // 十字路口垂直来车：先入优先（离冲突点更远的一方在停止线前礼让）。
                if (along > 0 && along < hl + 0.95 && lateral < hw + o.length * 0.5 + 0.20) {
                    const oAlong = (v.x - o.x) * o.dx + (v.y - o.y) * o.dy;
                    const otherCloser = oAlong > -o.length * 0.3 && (oAlong < along - 0.08 || (Math.abs(oAlong - along) <= 0.08 && o.id < v.id));
                    if (otherCloser) {
                        const gap = along - hl;
                        if (gap <= 0.36)
                            return { targetSpeed: 0, yielding: true };
                        targetSpeed = Math.min(targetSpeed, baseMax * clamp((gap - 0.36) / 0.59, 0, 1));
                        yielding = true;
                    }
                }
            }
        }
        return { targetSpeed, yielding };
    }
    function spawnVehicle(forcedKind, prewarm = false) {
        const kind = forcedKind ?? pickVehicleKind();
        const roadEdges = roadEdgesForKind(kind);
        if (!roadEdges.length)
            return null;
        const rider = isRider(kind);
        const spec = {
            sedan: { length: 0.70, width: 0.24, speed: [1.80, 2.45] },
            hatchback: { length: 0.55, width: 0.23, speed: [1.70, 2.30] },
            coupe: { length: 0.72, width: 0.25, speed: [2.15, 2.85] },
            suv: { length: 0.78, width: 0.27, speed: [1.65, 2.25] },
            truck: { length: 0.86, width: 0.27, speed: [1.40, 1.90] },
            cyclist: { length: 0.42, width: 0.13, speed: [1.15, 1.55] },
            moto: { length: 0.50, width: 0.16, speed: [1.95, 2.65] },
            delivery: { length: 0.54, width: 0.17, speed: [1.85, 2.45] },
        };
        const cfg = spec[kind];
        if (network.routes.length) {
            const eligibleRoutes = network.routes.filter(r => {
                const first = network.edges[r.steps[0]?.edgeId];
                return first && first.isRoad && (rider ? first.riderAllowed : first.carAllowed);
            });
            const pool = eligibleRoutes.length ? eligibleRoutes : network.routes;
            for (let attempt = 0; attempt < 16; attempt++) {
                const route = pickDependencyRoute(pool);
                if (!route)
                    break;
                let stepIdx = prewarm ? Math.floor(rand() * route.steps.length) : 0;
                if (!prewarm) {
                    const okIdx = route.steps.findIndex(s => {
                        const e = network.edges[s.edgeId];
                        return e && e.isRoad && (rider ? e.riderAllowed : e.carAllowed);
                    });
                    if (okIdx < 0)
                        continue;
                    stepIdx = okIdx;
                }
                const st = route.steps[stepIdx];
                const edge = network.edges[st.edgeId];
                if (!edge || !edge.isRoad || !(rider ? edge.riderAllowed : edge.carAllowed))
                    continue;
                // 源头限流：单条路段同向同类型车道最多 2 辆，防止热门起点扎堆。
                if (countOnEdgeDir(edge.id, st.dir, rider) >= MAX_VEHICLES_PER_EDGE_DIR)
                    continue;
                const t = prewarm ? st.startT + (st.endT - st.startT) * rand() : st.startT;
                const pos = vehiclePosOnEdge(edge, t, st.dir, kind);
                const inset = Math.max(0.50, cfg.length * 0.72);
                const portal = !prewarm ? findNearbyBuildingPortal(pos.x, pos.y, inset, route.from, 0.34) : null;
                if (portal && portalBusyForVehicle(portal.buildingId))
                    continue;
                const maxSpeed = cfg.speed[0] + rand() * (cfg.speed[1] - cfg.speed[0]);
                const life = Math.max(14, (route.totalLen / maxSpeed) * 2.6 + 10);
                const age = prewarm ? 1.0 + rand() * 2.0 : 0;
                const veh = {
                    id: nextId++,
                    kind,
                    phase: portal ? 'exiting' : 'travel',
                    portal,
                    portalT: 0,
                    edgeId: edge.id,
                    dir: st.dir,
                    t,
                    laneOffset: pos.laneOffset,
                    route,
                    routeStep: stepIdx,
                    fromId: route.from,
                    toId: route.to,
                    x: portal ? portal.inX : pos.x,
                    y: portal ? portal.inY : pos.y,
                    dx: portal ? portal.outX : pos.dx,
                    dy: portal ? portal.outY : pos.dy,
                    length: cfg.length, width: cfg.width,
                    maxSpeed, speed: maxSpeed, pedalPhase: rand() * Math.PI * 2,
                    age, life, fadeInDur: 0.85, fadeOutDur: 0.95,
                    fadingOut: false, fadeOutElapsed: 0, fadeOutStartAlpha: 1,
                    yieldTime: 0, alpha: prewarm ? 1 : 0,
                    variant: Math.floor(rand() * 3),
                };
                // 出生点道路接入位前方/周边留足 0.85 单位净空。
                if (vehicleClearAt(veh, pos.x, pos.y, pos.dx, pos.dy, 0.20, 0.85)) {
                    vehicles.push(veh);
                    return veh;
                }
            }
            return null;
        }
        for (let attempt = 0; attempt < 14; attempt++) {
            const edge = roadEdges[Math.floor(rand() * roadEdges.length)];
            const dir = rand() < 0.5 ? 1 : -1;
            if (countOnEdgeDir(edge.id, dir, rider) >= MAX_VEHICLES_PER_EDGE_DIR)
                continue;
            const t = 0.12 + rand() * 0.76;
            const pos = vehiclePosOnEdge(edge, t, dir, kind);
            const inset = Math.max(0.50, cfg.length * 0.72);
            const portal = !prewarm ? findNearbyBuildingPortal(pos.x, pos.y, inset, undefined, 0.34) : null;
            if (portal && portalBusyForVehicle(portal.buildingId))
                continue;
            const life = 16 + rand() * 16;
            const age = prewarm ? rand() * (life * 0.5) : 0;
            const maxSpeed = cfg.speed[0] + rand() * (cfg.speed[1] - cfg.speed[0]);
            const veh = {
                id: nextId++,
                kind,
                phase: portal ? 'exiting' : 'travel',
                portal,
                portalT: 0,
                edgeId: edge.id, dir, t, laneOffset: pos.laneOffset,
                route: null, routeStep: 0,
                x: portal ? portal.inX : pos.x,
                y: portal ? portal.inY : pos.y,
                dx: portal ? portal.outX : pos.dx,
                dy: portal ? portal.outY : pos.dy,
                length: cfg.length, width: cfg.width,
                maxSpeed, speed: maxSpeed, pedalPhase: rand() * Math.PI * 2,
                age, life, fadeInDur: 0.85, fadeOutDur: 1.0,
                fadingOut: false, fadeOutElapsed: 0, fadeOutStartAlpha: 1,
                yieldTime: 0, alpha: prewarm ? smoothstep(age / 0.85) : 0,
                variant: Math.floor(rand() * 3),
            };
            if (vehicleClearAt(veh, pos.x, pos.y, pos.dx, pos.dy, 0.20, 0.85)) {
                vehicles.push(veh);
                return veh;
            }
        }
        return null;
    }
    function applyVehiclePose(v, pos, smooth) {
        const dist = Math.hypot(pos.x - v.x, pos.y - v.y);
        const dirDot = v.dx * pos.dx + v.dy * pos.dy;
        if (smooth && (dist > 0.20 || dirDot < 0.95) && dist < 1.6) {
            // 仅在路口转弯或跨边切换时做圆角平滑插值，直行路段精准贴合车道坐标。
            const bx = v.x + (pos.x - v.x) * 0.50;
            const by = v.y + (pos.y - v.y) * 0.50;
            if (!pointInObstacle(bx, by, network.obstacles, v.width * 0.4)) {
                v.x = bx;
                v.y = by;
            }
            else {
                v.x = pos.x;
                v.y = pos.y;
            }
            const ndx = v.dx + (pos.dx - v.dx) * 0.50;
            const ndy = v.dy + (pos.dy - v.dy) * 0.50;
            const dl = Math.hypot(ndx, ndy);
            if (dl > 0.1) {
                v.dx = ndx / dl;
                v.dy = ndy / dl;
            }
            else {
                v.dx = pos.dx;
                v.dy = pos.dy;
            }
        }
        else {
            v.x = pos.x;
            v.y = pos.y;
            v.dx = pos.dx;
            v.dy = pos.dy;
        }
        v.laneOffset = pos.laneOffset;
    }
    function advanceRoutedVehicle(v, signedStep) {
        const route = v.route;
        const rider = isRider(v.kind);
        let remaining = signedStep;
        let hops = 0;
        while (Math.abs(remaining) > 1e-5 && hops < 6) {
            hops++;
            const st = route.steps[v.routeStep];
            if (!st) {
                startVehicleFadeOut(v);
                return;
            }
            const edge = network.edges[st.edgeId];
            if (!edge || !edge.isRoad || !(rider ? edge.riderAllowed : edge.carAllowed)) {
                startVehicleFadeOut(v);
                return;
            }
            const forward = remaining >= 0;
            const moveDir = forward ? st.dir : -st.dir;
            const targetT = forward ? st.endT : st.startT;
            const distToTarget = Math.abs(targetT - v.t) * edge.len;
            if (Math.abs(remaining) < distToTarget) {
                const nextT = v.t + (Math.abs(remaining) / edge.len) * moveDir;
                const pos = vehiclePosOnEdge(edge, nextT, st.dir, v.kind);
                if (!vehicleClearAt(v, pos.x, pos.y, pos.dx, pos.dy)) {
                    v.speed = 0;
                    return;
                }
                v.t = nextT;
                v.dir = st.dir;
                applyVehiclePose(v, pos, true);
                return;
            }
            const leftover = Math.abs(remaining) - distToTarget;
            const nextStepIdx = v.routeStep + (forward ? 1 : -1);
            if (nextStepIdx < 0 || nextStepIdx >= route.steps.length) {
                const pos = vehiclePosOnEdge(edge, targetT, st.dir, v.kind);
                if (vehicleClearAt(v, pos.x, pos.y, pos.dx, pos.dy)) {
                    v.t = targetT;
                    applyVehiclePose(v, pos, true);
                }
                enterBuildingForVehicle(v, forward ? v.toId : v.fromId);
                return;
            }
            const nextSt = route.steps[nextStepIdx];
            const nextEdge = network.edges[nextSt.edgeId];
            if (!nextEdge || !nextEdge.isRoad || !(rider ? nextEdge.riderAllowed : nextEdge.carAllowed)) {
                startVehicleFadeOut(v);
                return;
            }
            const entryT = forward ? nextSt.startT : nextSt.endT;
            const pos = vehiclePosOnEdge(nextEdge, entryT, nextSt.dir, v.kind);
            if (!vehicleClearAt(v, pos.x, pos.y, pos.dx, pos.dy)) {
                v.speed = 0;
                return;
            }
            v.routeStep = nextStepIdx;
            v.edgeId = nextSt.edgeId;
            v.dir = nextSt.dir;
            v.t = entryT;
            applyVehiclePose(v, pos, true);
            remaining = forward ? leftover : -leftover;
        }
    }
    function advanceVehicle(v, signedStep) {
        if (v.route)
            return advanceRoutedVehicle(v, signedStep);
        const rider = isRider(v.kind);
        let remaining = signedStep;
        let hops = 0;
        while (Math.abs(remaining) > 1e-5 && hops < 4) {
            hops++;
            const edge = network.edges[v.edgeId];
            if (!edge || !edge.isRoad || !(rider ? edge.riderAllowed : edge.carAllowed)) {
                startVehicleFadeOut(v);
                return;
            }
            const moveDir = remaining >= 0 ? v.dir : -v.dir;
            const dt = (Math.abs(remaining) / edge.len) * moveDir;
            const nextT = v.t + dt;
            if (nextT >= 0 && nextT <= 1) {
                const pos = vehiclePosOnEdge(edge, nextT, v.dir, v.kind);
                if (!vehicleClearAt(v, pos.x, pos.y, pos.dx, pos.dy)) {
                    v.speed = 0;
                    return;
                }
                v.t = nextT;
                applyVehiclePose(v, pos, true);
                return;
            }
            const hitEnd = nextT > 1;
            const overshoot = hitEnd ? (nextT - 1) * edge.len : -nextT * edge.len;
            const nodeId = hitEnd ? edge.b : edge.a;
            const node = network.nodes[nodeId];
            const candidates = (node?.edges ?? []).filter(eid => {
                const e = network.edges[eid];
                return eid !== edge.id && e?.isRoad && (rider ? e.riderAllowed : e.carAllowed);
            });
            if (!candidates.length) {
                v.t = hitEnd ? 1 : 0;
                const pos = vehiclePosOnEdge(edge, v.t, v.dir, v.kind);
                if (vehicleClearAt(v, pos.x, pos.y, pos.dx, pos.dy))
                    applyVehiclePose(v, pos, true);
                enterBuildingForVehicle(v);
                return;
            }
            const curDx = edge.ux * moveDir, curDy = edge.uy * moveDir;
            let chosenId = candidates[0];
            let bestScore = -Infinity;
            for (const eid of candidates) {
                const e2 = network.edges[eid];
                const dir2 = e2.a === nodeId ? 1 : -1;
                const dot = (e2.ux * dir2) * curDx + (e2.uy * dir2) * curDy;
                const score = dot * 0.78 + rand() * 0.55;
                if (score > bestScore) {
                    bestScore = score;
                    chosenId = eid;
                }
            }
            const nextEdge = network.edges[chosenId];
            const nextDir = nextEdge.a === nodeId ? 1 : -1;
            const finalDir = (remaining >= 0 ? nextDir : -nextDir);
            const entryT = nextDir === 1 ? 0 : 1;
            const pos = vehiclePosOnEdge(nextEdge, entryT, finalDir, v.kind);
            if (!vehicleClearAt(v, pos.x, pos.y, pos.dx, pos.dy)) {
                v.speed = 0;
                return;
            }
            v.edgeId = chosenId;
            v.dir = finalDir;
            v.t = entryT;
            applyVehiclePose(v, pos, true);
            remaining = remaining >= 0 ? overshoot : -overshoot;
        }
    }
    function pickAircraftKind() {
        const weights = [
            ['glider', 0.36],
            ['prop', 0.26],
            ['jet', 0.22],
            ['airship', 0.16],
        ];
        for (let tries = 0; tries < 4; tries++) {
            let r = rand();
            for (const [k, w] of weights) {
                r -= w;
                if (r <= 0) {
                    if (k !== lastAircraftKind || tries === 3) {
                        lastAircraftKind = k;
                        return k;
                    }
                    break;
                }
            }
        }
        lastAircraftKind = 'glider';
        return 'glider';
    }
    function spawnAircraft(forcedKind) {
        const kind = forcedKind ?? pickAircraftKind();
        const { minX, maxX, minY, maxY } = network.bounds;
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        const span = Math.max(26, Math.hypot(maxX - minX, maxY - minY));
        const halfPath = span * 0.82;
        const heading = rand() * Math.PI * 2;
        const dx = Math.cos(heading), dy = Math.sin(heading);
        const nx = -dy, ny = dx;
        const lateral = (rand() - 0.5) * span * 0.38;
        const startX = cx + nx * lateral - dx * halfPath;
        const startY = cy + ny * lateral - dy * halfPath;
        const endX = cx + nx * lateral + dx * halfPath;
        const endY = cy + ny * lateral + dy * halfPath;
        const totalDist = Math.hypot(endX - startX, endY - startY);
        const spec = {
            glider: { speed: [5.0, 6.4], alt: [8.5, 12.5], scale: [1.55, 1.95] },
            prop: { speed: [5.8, 7.2], alt: [9.5, 13.5], scale: [1.75, 2.15] },
            jet: { speed: [8.2, 10.2], alt: [12.0, 17.0], scale: [2.05, 2.45] },
            airship: { speed: [2.8, 3.8], alt: [7.5, 10.5], scale: [2.45, 2.95] },
        };
        const cfg = spec[kind];
        const speed = cfg.speed[0] + rand() * (cfg.speed[1] - cfg.speed[0]);
        const z = network.maxHeight + cfg.alt[0] + rand() * (cfg.alt[1] - cfg.alt[0]);
        const scale = cfg.scale[0] + rand() * (cfg.scale[1] - cfg.scale[0]);
        const craft = {
            id: nextId++,
            kind,
            startX, startY, endX, endY,
            dx, dy,
            x: startX, y: startY, z, targetZ: z,
            totalDist,
            traveled: 0,
            speed,
            scale,
            age: 0,
            alpha: 0,
            trail: [],
            trailRight: kind === 'jet' ? [] : undefined,
        };
        aircraft.push(craft);
        return craft;
    }
    function syncCity(plan, buildings, links = []) {
        network = buildWalkNetwork(plan, buildings, links);
        buildingById = new Map();
        for (const b of network.buildings) {
            if (b.id)
                buildingById.set(b.id, b);
        }
        const routeByKey = new Map(network.routes.map(r => [r.from + '->' + r.to, r]));
        for (const p of pedestrians) {
            if (p.fadingOut)
                continue;
            const excludeId = p.portal && p.phase !== 'travel' ? p.portal.buildingId : undefined;
            if (p.portal && p.phase !== 'travel') {
                if (!buildingById.has(p.portal.buildingId) || pointInObstacle(p.x, p.y, network.obstacles, 0, excludeId)) {
                    startFadeOut(p);
                }
                continue;
            }
            if (pointInObstacle(p.x, p.y, network.obstacles)) {
                startFadeOut(p);
                continue;
            }
            if (p.route && p.fromId && p.toId) {
                const updated = routeByKey.get(p.fromId + '->' + p.toId);
                if (!updated) {
                    startFadeOut(p);
                    continue;
                }
                let bestStep = -1, bestDist = 1.0, bestT = p.t;
                for (let si = 0; si < updated.steps.length; si++) {
                    const e = network.edges[updated.steps[si].edgeId];
                    if (!e)
                        continue;
                    const proj = clamp(((p.x - e.ax) * e.ux + (p.y - e.ay) * e.uy) / e.len, 0, 1);
                    const d = Math.hypot(p.x - (e.ax + e.ux * e.len * proj), p.y - (e.ay + e.uy * e.len * proj));
                    if (d < bestDist) {
                        bestDist = d;
                        bestStep = si;
                        bestT = proj;
                    }
                }
                if (bestStep < 0)
                    startFadeOut(p);
                else {
                    p.route = updated;
                    p.routeStep = bestStep;
                    p.edgeId = updated.steps[bestStep].edgeId;
                    p.dir = updated.steps[bestStep].dir;
                    p.t = bestT;
                }
                continue;
            }
            if (p.mode === 'road') {
                let bestId = -1, bestDist = 1.0, bestT = p.t;
                for (const e of network.edges) {
                    const proj = clamp(((p.x - e.ax) * e.ux + (p.y - e.ay) * e.uy) / e.len, 0, 1);
                    const d = Math.hypot(p.x - (e.ax + e.ux * e.len * proj), p.y - (e.ay + e.uy * e.len * proj));
                    if (d < bestDist) {
                        bestDist = d;
                        bestId = e.id;
                        bestT = proj;
                    }
                }
                if (bestId < 0)
                    startFadeOut(p);
                else {
                    p.edgeId = bestId;
                    p.t = bestT;
                    const e = network.edges[bestId];
                    p.laneOffset = clamp(p.laneOffset, -e.maxOffset, e.maxOffset);
                }
            }
            else {
                let bestIdx = -1, bestDiff = 1.2;
                for (let i = 0; i < network.plazas.length; i++) {
                    const pl = network.plazas[i];
                    const d = Math.abs(Math.hypot(p.x - pl.cx, p.y - pl.cy) - pl.radius);
                    if (d < bestDiff) {
                        bestDiff = d;
                        bestIdx = i;
                    }
                }
                if (bestIdx < 0)
                    startFadeOut(p);
                else
                    p.plazaIndex = bestIdx;
            }
        }
        for (const v of vehicles) {
            if (v.fadingOut)
                continue;
            const rider = isRider(v.kind);
            const excludeId = v.portal && v.phase !== 'travel' ? v.portal.buildingId : undefined;
            if (v.portal && v.phase !== 'travel') {
                if (!buildingById.has(v.portal.buildingId) || pointInObstacle(v.x, v.y, network.obstacles, v.width * 0.45, excludeId)) {
                    startVehicleFadeOut(v);
                }
                continue;
            }
            if (pointInObstacle(v.x, v.y, network.obstacles, v.width * 0.45)) {
                startVehicleFadeOut(v);
                continue;
            }
            if (v.route && v.fromId && v.toId) {
                const updated = routeByKey.get(v.fromId + '->' + v.toId);
                if (!updated) {
                    startVehicleFadeOut(v);
                    continue;
                }
                let bestStep = -1, bestDist = 0.9, bestT = v.t;
                for (let si = 0; si < updated.steps.length; si++) {
                    const e = network.edges[updated.steps[si].edgeId];
                    if (!e || !e.isRoad || !(rider ? e.riderAllowed : e.carAllowed))
                        continue;
                    const proj = clamp(((v.x - e.ax) * e.ux + (v.y - e.ay) * e.uy) / e.len, 0, 1);
                    const d = Math.hypot(v.x - (e.ax + e.ux * e.len * proj), v.y - (e.ay + e.uy * e.len * proj));
                    if (d < bestDist) {
                        bestDist = d;
                        bestStep = si;
                        bestT = proj;
                    }
                }
                if (bestStep < 0)
                    startVehicleFadeOut(v);
                else {
                    v.route = updated;
                    v.routeStep = bestStep;
                    v.edgeId = updated.steps[bestStep].edgeId;
                    v.dir = updated.steps[bestStep].dir;
                    v.t = bestT;
                }
                continue;
            }
            let bestId = -1, bestDist = 0.9, bestT = v.t;
            for (const e of network.edges) {
                if (!e.isRoad || !(rider ? e.riderAllowed : e.carAllowed))
                    continue;
                const proj = clamp(((v.x - e.ax) * e.ux + (v.y - e.ay) * e.uy) / e.len, 0, 1);
                const d = Math.hypot(v.x - (e.ax + e.ux * e.len * proj), v.y - (e.ay + e.uy * e.len * proj));
                if (d < bestDist) {
                    bestDist = d;
                    bestId = e.id;
                    bestT = proj;
                }
            }
            if (bestId < 0)
                startVehicleFadeOut(v);
            else {
                v.edgeId = bestId;
                v.t = bestT;
            }
        }
        if (!pedestrians.length && scrubSuppressTimer <= 0) {
            const initial = Math.min(targetPedCount(), Math.max(6, Math.floor(targetPedCount() * 0.55)));
            for (let i = 0; i < initial; i++)
                spawnPedestrian(true);
        }
        if (!vehicles.length && scrubSuppressTimer <= 0) {
            const initialV = Math.min(targetVehicleCount(), Math.max(4, Math.floor(targetVehicleCount() * 0.55)));
            for (let i = 0; i < initialV; i++)
                spawnVehicle(undefined, true);
        }
        for (const c of aircraft) {
            const safeMin = network.maxHeight + 7.5;
            if (c.targetZ < safeMin)
                c.targetZ = safeMin + 1.5;
        }
    }
    function setTimelinePlaying(playing) {
        timelinePlaying = !!playing;
    }
    function onTimelineScrub(deltaFrames) {
        if (!deltaFrames)
            return;
        const clamped = clamp(deltaFrames, -8, 8);
        scrubImpulse = clamp(scrubImpulse + clamped * 0.42, -3.6, 3.6);
        scrubSuppressTimer = 0.28;
    }
    function step(rawDtSec) {
        const dt = clamp(rawDtSec, 0, 0.12);
        if (dt <= 0)
            return;
        const desiredScale = timelinePlaying ? 2.6 : 1.0;
        speedScale += (desiredScale - speedScale) * Math.min(1, dt * 6);
        if (scrubSuppressTimer > 0)
            scrubSuppressTimer = Math.max(0, scrubSuppressTimer - dt);
        let scrubStep = 0;
        if (Math.abs(scrubImpulse) > 1e-4) {
            const take = scrubImpulse * Math.min(1, dt * 9.5);
            scrubImpulse -= take;
            scrubStep = take;
        }
        // 1. 更新行人（走出建筑 -> 独立最外侧人行道通行 -> 走进目标建筑消失）。
        for (let i = pedestrians.length - 1; i >= 0; i--) {
            const p = pedestrians[i];
            p.age += dt;
            if (p.fadingOut) {
                p.fadeOutElapsed += dt;
                const k = clamp(p.fadeOutElapsed / 0.30, 0, 1);
                p.alpha = p.fadeOutStartAlpha * (1 - smoothstep(k));
                if (k >= 1)
                    pedestrians.splice(i, 1);
                continue;
            }
            if (p.phase === 'exiting' && p.portal) {
                const portal = p.portal;
                const stepDist = Math.max(0, p.speed * speedScale * dt + Math.max(0, scrubStep) * 0.85);
                const nextPT = clamp(p.portalT + stepDist / Math.max(0.25, portal.len), 0, 1);
                const nx = portal.inX + (portal.roadX - portal.inX) * nextPT;
                const ny = portal.inY + (portal.roadY - portal.inY) * nextPT;
                const outDist = portalOutDist(nx, ny, portal);
                if (outDist <= -0.02 || !pedBlockedByVehicleBody(nx, ny)) {
                    p.portalT = nextPT;
                    p.x = nx;
                    p.y = ny;
                    p.dx = (portal.roadX - portal.inX) / portal.len;
                    p.dy = (portal.roadY - portal.inY) / portal.len;
                    p.stride += stepDist * 7.5;
                }
                p.alpha = smoothstep((portalOutDist(p.x, p.y, portal) + 0.05) / 0.22);
                if (p.portalT >= 1) {
                    p.phase = 'travel';
                    p.portal = null;
                    p.alpha = 1;
                    const edge = network.edges[p.edgeId];
                    if (edge) {
                        p.dx = edge.ux * p.dir;
                        p.dy = edge.uy * p.dir;
                    }
                }
                continue;
            }
            if (p.phase === 'entering' && p.portal) {
                const portal = p.portal;
                const stepDist = Math.max(0.01, p.speed * speedScale * dt + Math.abs(scrubStep) * 0.85);
                const nextPT = clamp(p.portalT + stepDist / Math.max(0.25, portal.len), 0, 1);
                const nx = portal.roadX + (portal.inX - portal.roadX) * nextPT;
                const ny = portal.roadY + (portal.inY - portal.roadY) * nextPT;
                const outDist = portalOutDist(nx, ny, portal);
                if (outDist <= 0.02 || !pedBlockedByVehicleBody(nx, ny)) {
                    p.portalT = nextPT;
                    p.x = nx;
                    p.y = ny;
                    p.dx = (portal.inX - portal.roadX) / portal.len;
                    p.dy = (portal.inY - portal.roadY) / portal.len;
                    p.stride += stepDist * 7.5;
                }
                p.alpha = smoothstep((portalOutDist(p.x, p.y, portal) + 0.05) / 0.20);
                if (p.portalT >= 1) {
                    pedestrians.splice(i, 1);
                }
                continue;
            }
            if (!p.route && p.mode === 'road' && p.age >= p.life - 1.4) {
                enterBuildingForPed(p);
                continue;
            }
            if (p.age >= p.life) {
                pedestrians.splice(i, 1);
                continue;
            }
            const inAlpha = smoothstep(p.age / p.fadeInDur);
            const outAlpha = smoothstep((p.life - p.age) / p.fadeOutDur);
            p.alpha = Math.min(inAlpha, outAlpha);
            if (p.pauseLeft > 0 && Math.abs(scrubStep) < 1e-3 && !timelinePlaying) {
                p.pauseLeft = Math.max(0, p.pauseLeft - dt);
                continue;
            }
            const signedMove = p.speed * speedScale * dt + scrubStep * (0.85 + (p.id % 3) * 0.15);
            if (p.mode === 'road') {
                advanceRoadPedestrian(p, signedMove);
                p.stride += Math.abs(signedMove) * 7.5;
            }
            else {
                const pl = network.plazas[p.plazaIndex];
                if (!pl) {
                    startFadeOut(p);
                    continue;
                }
                const dAng = (signedMove / Math.max(0.5, p.radius)) * p.angularDir;
                const prevAng = p.angle;
                p.angle = (p.angle + dAng + Math.PI * 2) % (Math.PI * 2);
                if (!updatePedPosition(p, false)) {
                    p.angle = prevAng;
                    p.angularDir = (-p.angularDir);
                }
                else {
                    p.stride += Math.abs(signedMove) * 7.2;
                    if (!timelinePlaying && Math.abs(scrubStep) < 1e-3 && rand() < dt * 0.08) {
                        p.pauseLeft = 0.9 + rand() * 1.6;
                    }
                }
            }
        }
        if (scrubSuppressTimer <= 0) {
            pedSpawnTimer -= dt;
            const goal = targetPedCount();
            if (pedSpawnTimer <= 0 && pedestrians.length < goal) {
                spawnPedestrian(false);
                pedSpawnTimer = PED_SPAWN_MIN + rand() * (PED_SPAWN_MAX - PED_SPAWN_MIN);
            }
        }
        // 2. 更新 5 种汽车 + 3 种骑行者（驶出建筑 -> 三层物理分道防堵车通行 -> 驶入目标建筑消失）。
        for (let i = vehicles.length - 1; i >= 0; i--) {
            const v = vehicles[i];
            v.age += dt;
            if (v.fadingOut) {
                v.fadeOutElapsed += dt;
                const k = clamp(v.fadeOutElapsed / 0.30, 0, 1);
                v.alpha = v.fadeOutStartAlpha * (1 - smoothstep(k));
                if (k >= 1)
                    vehicles.splice(i, 1);
                continue;
            }
            const baseMax = v.maxSpeed * speedScale;
            if (v.phase === 'exiting' && v.portal) {
                const portal = v.portal;
                const outDist = portalOutDist(v.x, v.y, portal);
                const emergeThresh = -v.length * 0.45;
                const { targetSpeed, yielding } = outDist >= -0.06
                    ? desiredVehicleSpeed(v, baseMax * 0.92)
                    : { targetSpeed: baseMax * 0.88, yielding: false };
                const accel = targetSpeed < v.speed ? 10.5 : 5.0;
                v.speed += (targetSpeed - v.speed) * Math.min(1, dt * accel);
                const stepDist = Math.max(0, v.speed * dt + (!yielding ? Math.max(0, scrubStep) * 1.2 : 0));
                if (stepDist > 1e-4) {
                    const nextPT = clamp(v.portalT + stepDist / Math.max(0.35, portal.len), 0, 1);
                    const nx = portal.inX + (portal.roadX - portal.inX) * nextPT;
                    const ny = portal.inY + (portal.roadY - portal.inY) * nextPT;
                    const rawDx = (portal.roadX - portal.inX) / portal.len;
                    const rawDy = (portal.roadY - portal.inY) / portal.len;
                    const edge = network.edges[v.edgeId];
                    let ndx = rawDx, ndy = rawDy;
                    if (edge && nextPT > 0.72) {
                        const turnK = smoothstep((nextPT - 0.72) / 0.28);
                        const bx = rawDx + (edge.ux * v.dir - rawDx) * turnK;
                        const by = rawDy + (edge.uy * v.dir - rawDy) * turnK;
                        const bl = Math.hypot(bx, by);
                        if (bl > 0.1) {
                            ndx = bx / bl;
                            ndy = by / bl;
                        }
                    }
                    const nextOut = portalOutDist(nx, ny, portal);
                    if (nextOut < emergeThresh || vehicleClearAt(v, nx, ny, ndx, ndy, 0.05, 0.08, portal.buildingId)) {
                        v.portalT = nextPT;
                        v.x = nx;
                        v.y = ny;
                        v.dx = ndx;
                        v.dy = ndy;
                        if (v.kind === 'cyclist')
                            v.pedalPhase += stepDist * 10;
                    }
                    else {
                        v.speed = 0;
                    }
                }
                v.alpha = smoothstep(v.portalT / 0.14);
                if (v.speed < 0.18) {
                    v.yieldTime += dt;
                    if (v.yieldTime > MAX_YIELD_SECONDS)
                        startVehicleFadeOut(v);
                }
                else {
                    v.yieldTime = Math.max(0, v.yieldTime - dt * 2);
                }
                if (v.portalT >= 1) {
                    v.phase = 'travel';
                    v.portal = null;
                    v.alpha = 1;
                    const edge = network.edges[v.edgeId];
                    if (edge) {
                        v.dx = edge.ux * v.dir;
                        v.dy = edge.uy * v.dir;
                    }
                }
                continue;
            }
            if (v.phase === 'entering' && v.portal) {
                const portal = v.portal;
                const outDist = portalOutDist(v.x, v.y, portal);
                const enterThresh = -v.length * 0.45;
                const { targetSpeed, yielding } = outDist > 0.08
                    ? desiredVehicleSpeed(v, baseMax * 0.92, true)
                    : { targetSpeed: baseMax * 0.92, yielding: false };
                const accel = targetSpeed < v.speed ? 10.5 : 5.0;
                v.speed += (targetSpeed - v.speed) * Math.min(1, dt * accel);
                const stepDist = Math.max(0, v.speed * dt + (!yielding ? Math.abs(scrubStep) * 1.2 : 0));
                if (stepDist > 1e-4) {
                    const nextPT = clamp(v.portalT + stepDist / Math.max(0.35, portal.len), 0, 1);
                    const nx = portal.roadX + (portal.inX - portal.roadX) * nextPT;
                    const ny = portal.roadY + (portal.inY - portal.roadY) * nextPT;
                    const rawDx = (portal.inX - portal.roadX) / portal.len;
                    const rawDy = (portal.inY - portal.roadY) / portal.len;
                    const turnK = smoothstep(Math.min(1, nextPT / 0.28));
                    const bx = v.dx + (rawDx - v.dx) * turnK;
                    const by = v.dy + (rawDy - v.dy) * turnK;
                    const bl = Math.hypot(bx, by);
                    const ndx = bl > 0.1 ? bx / bl : rawDx;
                    const ndy = bl > 0.1 ? by / bl : rawDy;
                    const nextOut = portalOutDist(nx, ny, portal);
                    if (nextOut < enterThresh || vehicleClearAt(v, nx, ny, ndx, ndy, 0.05, 0.06, portal.buildingId)) {
                        v.portalT = nextPT;
                        v.x = nx;
                        v.y = ny;
                        v.dx = ndx;
                        v.dy = ndy;
                        if (v.kind === 'cyclist')
                            v.pedalPhase += stepDist * 10;
                    }
                    else {
                        v.speed = 0;
                    }
                }
                v.alpha = v.portalT > 0.86 ? 1 - smoothstep((v.portalT - 0.86) / 0.14) : 1;
                if (v.speed < 0.18) {
                    v.yieldTime += dt;
                    if (v.yieldTime > MAX_YIELD_SECONDS)
                        startVehicleFadeOut(v);
                }
                else {
                    v.yieldTime = Math.max(0, v.yieldTime - dt * 2);
                }
                if (v.portalT >= 1) {
                    vehicles.splice(i, 1);
                }
                continue;
            }
            if (!v.route && v.age >= v.life - 1.8) {
                enterBuildingForVehicle(v);
                continue;
            }
            if (v.age >= v.life) {
                vehicles.splice(i, 1);
                continue;
            }
            const inA = smoothstep(v.age / v.fadeInDur);
            const outA = smoothstep((v.life - v.age) / v.fadeOutDur);
            v.alpha = Math.min(inA, outA);
            const { targetSpeed, yielding } = desiredVehicleSpeed(v, baseMax);
            const accel = targetSpeed < v.speed ? 10.5 : 5.0;
            v.speed += (targetSpeed - v.speed) * Math.min(1, dt * accel);
            const signedMove = v.speed * dt + (!yielding ? scrubStep * 1.35 : 0);
            if (Math.abs(signedMove) > 1e-4) {
                advanceVehicle(v, signedMove);
                if (v.kind === 'cyclist')
                    v.pedalPhase += Math.abs(signedMove) * 10;
            }
            if (v.speed < 0.18) {
                v.yieldTime += dt;
                if (v.yieldTime > MAX_YIELD_SECONDS)
                    startVehicleFadeOut(v);
            }
            else {
                v.yieldTime = Math.max(0, v.yieldTime - dt * 2);
            }
        }
        if (scrubSuppressTimer <= 0) {
            vehSpawnTimer -= dt;
            const vGoal = targetVehicleCount();
            if (vehSpawnTimer <= 0 && vehicles.length < vGoal) {
                spawnVehicle(undefined, false);
                vehSpawnTimer = VEH_SPAWN_MIN + rand() * (VEH_SPAWN_MAX - VEH_SPAWN_MIN);
            }
        }
        // 3. 更新高空飞行器。
        const craftScale = timelinePlaying ? 2.0 : 1.0;
        for (let i = aircraft.length - 1; i >= 0; i--) {
            const c = aircraft[i];
            c.age += dt;
            c.traveled += c.speed * craftScale * dt;
            c.z += (c.targetZ - c.z) * Math.min(1, dt * 4);
            const u = clamp(c.traveled / Math.max(1, c.totalDist), 0, 1);
            c.x = c.startX + (c.endX - c.startX) * u;
            c.y = c.startY + (c.endY - c.startY) * u;
            const fadeZone = 0.16;
            const inA = smoothstep(u / fadeZone);
            const outA = smoothstep((1 - u) / fadeZone);
            c.alpha = Math.min(inA, outA);
            if (c.kind !== 'airship') {
                const last = c.trail[c.trail.length - 1];
                const rx = -c.dy, ry = c.dx;
                if (c.kind === 'jet' && c.trailRight) {
                    const leftPt = [c.x - c.dx * 0.32 * c.scale - rx * 0.46 * c.scale, c.y - c.dy * 0.32 * c.scale - ry * 0.46 * c.scale, c.z - 0.05 * c.scale];
                    const rightPt = [c.x - c.dx * 0.32 * c.scale + rx * 0.46 * c.scale, c.y - c.dy * 0.32 * c.scale + ry * 0.46 * c.scale, c.z - 0.05 * c.scale];
                    if (!last || Math.hypot(leftPt[0] - last[0], leftPt[1] - last[1]) >= 0.65) {
                        c.trail.push(leftPt);
                        c.trailRight.push(rightPt);
                        if (c.trail.length > 26) {
                            c.trail.shift();
                            c.trailRight.shift();
                        }
                    }
                }
                else {
                    const tailPt = [c.x - c.dx * 0.72 * c.scale, c.y - c.dy * 0.72 * c.scale, c.z];
                    if (!last || Math.hypot(tailPt[0] - last[0], tailPt[1] - last[1]) >= 0.75) {
                        c.trail.push(tailPt);
                        if (c.trail.length > 18)
                            c.trail.shift();
                    }
                }
            }
            if (u >= 1)
                aircraft.splice(i, 1);
        }
        if (network.obstacles.length || network.edges.length) {
            aircraftSpawnTimer -= dt;
            if (aircraftSpawnTimer <= 0) {
                if (aircraft.length < maxAircraft)
                    spawnAircraft();
                aircraftSpawnTimer = AIRCRAFT_MIN_INTERVAL + rand() * (AIRCRAFT_MAX_INTERVAL - AIRCRAFT_MIN_INTERVAL);
            }
        }
    }
    return {
        syncCity,
        step,
        setTimelinePlaying,
        onTimelineScrub,
        spawnAircraft,
        spawnVehicle,
        spawnPedestrian,
        get pedestrians() { return pedestrians; },
        get vehicles() { return vehicles; },
        get aircraft() { return aircraft; },
        get network() { return network; },
        reset() {
            pedestrians.length = 0;
            vehicles.length = 0;
            aircraft.length = 0;
            scrubImpulse = 0;
            scrubSuppressTimer = 0;
            aircraftSpawnTimer = firstAircraftDelay;
        },
    };
}
