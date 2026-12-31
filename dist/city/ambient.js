export const BUILDING_CLEARANCE = 0.28;
export const AIRCRAFT_KINDS = ['glider', 'prop', 'jet', 'airship'];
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
export function pointInObstacle(x, y, obstacles, pad = 0) {
    for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
        if (x >= o.minX - pad && x <= o.maxX + pad && y >= o.minY - pad && y <= o.maxY + pad)
            return true;
    }
    return false;
}
export function segmentHitsObstacle(ax, ay, bx, by, obstacles, pad = 0) {
    const dx = bx - ax, dy = by - ay;
    for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
        const minX = o.minX - pad, maxX = o.maxX + pad;
        const minY = o.minY - pad, maxY = o.maxY + pad;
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
        if (clip(-dx, ax - minX) && clip(dx, maxX - ax) && clip(-dy, ay - minY) && clip(dy, maxY - ay)) {
            if (t0 <= t1)
                return true;
        }
    }
    return false;
}
/** 从城市道路、广场与建筑布局中构建零穿楼可行走路网。 */
export function buildWalkNetwork(plan, buildings) {
    const obstacles = [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxHeight = 6;
    for (const b of buildings) {
        const hw = b.w / 2, hd = b.d / 2, h = b.h ?? 4;
        obstacles.push({
            id: b.id,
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
        x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2, major: !!r.major,
    }));
    for (const r of rawRoads) {
        minX = Math.min(minX, r.x1 - 1, r.x2 - 1);
        maxX = Math.max(maxX, r.x1 + 1, r.x2 + 1);
        minY = Math.min(minY, r.y1 - 1, r.y2 - 1);
        maxY = Math.max(maxY, r.y1 + 1, r.y2 + 1);
    }
    // 若是极小仓库尚无道路，围绕每栋建筑外侧安全步道生成环形通道。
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
                rawRoads.push({ x1, y1, x2, y2, major: false });
            }
        }
    }
    if (!Number.isFinite(minX)) {
        minX = -10;
        maxX = 10;
        minY = -10;
        maxY = 10;
    }
    // 求道路两两交点，将长道路切分为路口相连的路网边。
    const splits = rawRoads.map(() => [0, 1]);
    for (let i = 0; i < rawRoads.length; i++) {
        const a = rawRoads[i];
        const dax = a.x2 - a.x1, day = a.y2 - a.y1;
        const lenA = Math.hypot(dax, day);
        if (lenA < 0.2)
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
    const nodeMap = new Map();
    const edges = [];
    const edgeKeys = new Set();
    const getNode = (x, y) => {
        const key = Math.round(x * 4) + ':' + Math.round(y * 4);
        const existing = nodeMap.get(key);
        if (existing !== undefined)
            return existing;
        const id = nodes.length;
        nodes.push({ id, x, y, edges: [] });
        nodeMap.set(key, id);
        return id;
    };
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
            if (len < 0.45)
                continue;
            // 跳过与建筑物禁行盒相交的路段。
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
            // 探测道路两侧可用的人行道偏置宽度，确保即使靠边行走也不触碰建筑。
            const preferredOffset = r.major ? 0.30 : 0.18;
            let maxOffset = 0;
            for (const candidate of [preferredOffset, 0.12, 0.05]) {
                const leftOk = !segmentHitsObstacle(ax + nx * candidate, ay + ny * candidate, bx + nx * candidate, by + ny * candidate, obstacles, 0.02);
                const rightOk = !segmentHitsObstacle(ax - nx * candidate, ay - ny * candidate, bx - nx * candidate, by - ny * candidate, obstacles, 0.02);
                if (leftOk && rightOk) {
                    maxOffset = candidate;
                    break;
                }
            }
            const id = edges.length;
            edges.push({ id, a, b, ax, ay, bx, by, ux, uy, nx, ny, len, major: r.major, maxOffset });
            nodes[a].edges.push(id);
            nodes[b].edges.push(id);
        }
    }
    // 构建喷泉广场外缘的闭合散步环。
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
    return { nodes, edges, plazas, obstacles, bounds: { minX, maxX, minY, maxY }, maxHeight };
}
/** 生成 4 种建筑制图风 3D 飞行器的局部->世界几何与地面投影。 */
export function aircraftGeometry(craft) {
    const { x, y, z, dx, dy, scale, kind, age } = craft;
    // 局部坐标系：lx 沿航向向前，ly 沿机翼向右，lz 垂直向上。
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
    // 柔和日光偏移（随高度略微拉远但限幅，保证影子落在城市上空下方附近）。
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
        // 1. 折纸滑翔机：三角双翼折面 + 下折龙骨中脊。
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
        // 2. 螺旋桨测绘机：修长机身 + 平直矩形主翼 + 十字尾翼 + 机头旋转桨盘。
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
        // 3. 后掠翼喷气机：流线机身 + 32° 后掠双翼 + 双引擎短舱 + 高耸尾翼。
        const nose = pt(1.18, 0, 0);
        const tail = pt(-1.05, 0, 0.04);
        const body = [nose, pt(0.55, 0.13, 0.02), tail, pt(0.55, -0.13, 0.02)];
        const wingL = [pt(0.32, -0.12, 0.01), pt(-0.46, -1.24, 0.05), pt(-0.68, -1.18, 0.05), pt(-0.18, -0.12, 0.01)];
        const wingR = [pt(0.32, 0.12, 0.01), pt(-0.46, 1.24, 0.05), pt(-0.68, 1.18, 0.05), pt(-0.18, 0.12, 0.01)];
        const hTail = [pt(-0.74, -0.06, 0.05), pt(-1.04, -0.46, 0.07), pt(-1.12, -0.42, 0.07), pt(-0.96, 0, 0.05), pt(-1.12, 0.42, 0.07), pt(-1.04, 0.46, 0.07), pt(-0.74, 0.06, 0.05)];
        const vFin = [pt(-0.66, 0, 0.05), pt(-1.06, 0, 0.44), pt(-1.14, 0, 0.42), pt(-1.02, 0, 0.05)];
        fills.push({ points: wingL, shade: 'top' }, { points: wingR, shade: 'top' }, { points: hTail, shade: 'top' }, { points: body, shade: 'side' }, { points: vFin, shade: 'accent' });
        strokes.push({ points: wingL, width: 0.9, closed: true }, { points: wingR, width: 0.9, closed: true }, { points: body, width: 0.95, closed: true }, { points: hTail, width: 0.72, closed: true }, { points: vFin, width: 0.8, closed: true, accent: true }, 
        // 双引擎短舱线条
        { points: [pt(0.06, -0.46, -0.06), pt(-0.24, -0.46, -0.06)], width: 1.35, accent: true }, { points: [pt(0.06, 0.46, -0.06), pt(-0.24, 0.46, -0.06)], width: 1.35, accent: true });
        shadow = [
            shadowPt(1.18, 0), shadowPt(0.32, -0.14), shadowPt(-0.46, -1.24), shadowPt(-0.68, -1.16),
            shadowPt(-1.05, -0.44), shadowPt(-1.05, 0.44), shadowPt(-0.68, 1.16), shadowPt(-0.46, 1.24), shadowPt(0.32, 0.14),
        ];
    }
    else {
        // 4. 经纬线飞艇（Airship）：多段椭圆气囊骨架 + 经纬线肋条 + 下悬吊舱 + 尾舵。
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
        strokes.push({ points: topOutline, width: 0.9, closed: true }, { points: sideProfile, width: 0.78, closed: true }, { points: finTop, width: 0.75, closed: true, accent: true }, { points: finL, width: 0.68, closed: true }, { points: finR, width: 0.68, closed: true }, { points: gondola, width: 0.78, closed: true, accent: true }, 
        // 吊舱拉索
        { points: [pt(0.18, 0, -0.24), pt(0.18, 0, -0.34)], width: 0.55 }, { points: [pt(-0.22, 0, -0.24), pt(-0.22, 0, -0.34)], width: 0.55 });
        // 三道纬线肋条，突出建筑制图骨架感。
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
/** 创建城市动态生态世界（行人 + 飞行器）。 */
export function createAmbientWorld(options = {}) {
    const rand = createRng(options.seed ?? 0x51a7c3);
    const maxPedestrians = options.maxPedestrians ?? 26;
    const maxAircraft = options.maxAircraft ?? 2;
    const firstAircraftDelay = options.firstAircraftDelay ?? 3.5;
    let network = {
        nodes: [], edges: [], plazas: [], obstacles: [],
        bounds: { minX: -10, maxX: 10, minY: -10, maxY: 10 },
        maxHeight: 6,
    };
    const pedestrians = [];
    const aircraft = [];
    let nextId = 1;
    let timelinePlaying = false;
    let speedScale = 1;
    let scrubImpulse = 0;
    let scrubSuppressTimer = 0;
    let pedSpawnTimer = 0.25;
    let aircraftSpawnTimer = firstAircraftDelay;
    let lastAircraftKind = null;
    function targetPedCount() {
        const capacity = Math.round(network.edges.length * 0.42 + network.plazas.length * 2.5);
        if (!network.edges.length && !network.plazas.length)
            return 0;
        return clamp(capacity, Math.min(6, network.edges.length + network.plazas.length * 2), maxPedestrians);
    }
    function updatePedPosition(p) {
        if (p.mode === 'road') {
            const edge = network.edges[p.edgeId];
            if (!edge)
                return false;
            const off = clamp(p.laneOffset, -edge.maxOffset, edge.maxOffset);
            const nx = edge.ax + (edge.bx - edge.ax) * p.t + edge.nx * off;
            const ny = edge.ay + (edge.by - edge.ay) * p.t + edge.ny * off;
            if (pointInObstacle(nx, ny, network.obstacles))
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
            const nx = pl.cx + p.radius * Math.cos(p.angle);
            const ny = pl.cy + p.radius * Math.sin(p.angle);
            if (pointInObstacle(nx, ny, network.obstacles))
                return false;
            p.x = nx;
            p.y = ny;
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
    function spawnPedestrian(prewarm = false) {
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
                    edgeId: -1,
                    dir: 1,
                    t: 0,
                    laneOffset: 0,
                    plazaIndex,
                    angle,
                    radius,
                    angularDir,
                    x: 0,
                    y: 0,
                    dx: 1,
                    dy: 0,
                    speed: 0.45 + rand() * 0.35,
                    stride: rand() * Math.PI * 2,
                    age,
                    life,
                    fadeInDur: 1.2,
                    fadeOutDur: 1.5,
                    fadingOut: false,
                    fadeOutElapsed: 0,
                    fadeOutStartAlpha: 1,
                    pauseLeft: 0,
                    alpha: prewarm ? smoothstep(age / 1.2) : 0,
                    variant: Math.floor(rand() * 3),
                };
                if (updatePedPosition(ped)) {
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
            const laneOffset = side * edge.maxOffset * (0.65 + rand() * 0.35);
            const life = 14 + rand() * 14;
            const age = prewarm ? rand() * (life * 0.55) : 0;
            const ped = {
                id: nextId++,
                mode: 'road',
                edgeId: edge.id,
                dir,
                t,
                laneOffset,
                plazaIndex: -1,
                angle: 0,
                radius: 0,
                angularDir: 1,
                x: 0,
                y: 0,
                dx: edge.ux * dir,
                dy: edge.uy * dir,
                speed: 0.62 + rand() * 0.46,
                stride: rand() * Math.PI * 2,
                age,
                life,
                fadeInDur: 1.2,
                fadeOutDur: 1.5,
                fadingOut: false,
                fadeOutElapsed: 0,
                fadeOutStartAlpha: 1,
                pauseLeft: 0,
                alpha: prewarm ? smoothstep(age / 1.2) : 0,
                variant: Math.floor(rand() * 3),
            };
            if (updatePedPosition(ped)) {
                pedestrians.push(ped);
                return ped;
            }
        }
        return null;
    }
    function advanceRoadPedestrian(p, signedStep) {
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
                if (!updatePedPosition(p)) {
                    p.t = prevT;
                    startFadeOut(p);
                }
                return;
            }
            // 抵达路段端点，尝试在路口平滑转向连接的其他道路。
            const hitEnd = nextT > 1;
            const overshoot = hitEnd ? (nextT - 1) * edge.len : -nextT * edge.len;
            const nodeId = hitEnd ? edge.b : edge.a;
            const node = network.nodes[nodeId];
            const candidates = (node?.edges ?? []).filter(eid => eid !== edge.id);
            if (!candidates.length) {
                // 走到尽头：自然触发柔和淡出，避免硬生生原地折返。
                p.t = hitEnd ? 1 : 0;
                updatePedPosition(p);
                startFadeOut(p);
                return;
            }
            // 优先选择与当前前进方向最顺直的路口出边，其次随机转弯。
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
            if (!updatePedPosition(p)) {
                startFadeOut(p);
                return;
            }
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
    /** 当城市布局或 Git 快照变更时同步路网，立刻让不再合法的行人快速淡出，并抬升飞行器安全高度。 */
    function syncCity(plan, buildings) {
        network = buildWalkNetwork(plan, buildings);
        // 校验所有存活行人是否仍处于合法的无碰撞道路/广场位置。
        for (const p of pedestrians) {
            if (p.fadingOut)
                continue;
            if (pointInObstacle(p.x, p.y, network.obstacles)) {
                startFadeOut(p);
                continue;
            }
            if (p.mode === 'road') {
                // 重新绑定到距离最近的合法道路边，保留连续行走体验。
                let bestId = -1, bestDist = 0.85, bestT = p.t;
                for (const e of network.edges) {
                    const vx = p.x - e.ax, vy = p.y - e.ay;
                    const proj = clamp((vx * e.ux + vy * e.uy) / e.len, 0, 1);
                    const px = e.ax + e.ux * e.len * proj;
                    const py = e.ay + e.uy * e.len * proj;
                    const d = Math.hypot(p.x - px, p.y - py);
                    if (d < bestDist) {
                        bestDist = d;
                        bestId = e.id;
                        bestT = proj;
                    }
                }
                if (bestId < 0) {
                    startFadeOut(p);
                }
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
        // 首次加载城市时预填充一批自然漫步的行人，避免空城等待。
        if (!pedestrians.length && scrubSuppressTimer <= 0) {
            const initial = Math.min(targetPedCount(), Math.max(4, Math.floor(targetPedCount() * 0.65)));
            for (let i = 0; i < initial; i++)
                spawnPedestrian(true);
        }
        // 抬升现有飞行器的最低安全巡航高度，确保新长高的大楼绝不会被穿模。
        for (const c of aircraft) {
            const safeMin = network.maxHeight + 7.5;
            if (c.targetZ < safeMin)
                c.targetZ = safeMin + 1.5;
        }
    }
    function setTimelinePlaying(playing) {
        timelinePlaying = !!playing;
    }
    /** 进度条拖拽反馈：施加短促的顺/逆向快步位移脉冲，并短暂暂停高频切帧期的新生成。 */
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
        // 将拖拽脉冲平滑释放为行人的快步顺/逆向推进。
        let scrubStep = 0;
        if (Math.abs(scrubImpulse) > 1e-4) {
            const take = scrubImpulse * Math.min(1, dt * 9.5);
            scrubImpulse -= take;
            scrubStep = take;
        }
        // 更新行人位置与渐变生命周期。
        for (let i = pedestrians.length - 1; i >= 0; i--) {
            const p = pedestrians[i];
            p.age += dt;
            if (p.fadingOut) {
                p.fadeOutElapsed += dt;
                const k = clamp(p.fadeOutElapsed / 0.26, 0, 1);
                p.alpha = p.fadeOutStartAlpha * (1 - smoothstep(k));
                if (k >= 1)
                    pedestrians.splice(i, 1);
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
                if (!updatePedPosition(p)) {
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
        // 平滑维持行人密度（拖拽高频切帧时暂停补人）。
        if (scrubSuppressTimer <= 0) {
            pedSpawnTimer -= dt;
            const goal = targetPedCount();
            if (pedSpawnTimer <= 0 && pedestrians.length < goal) {
                spawnPedestrian(false);
                pedSpawnTimer = 0.35 + rand() * 0.75;
            }
        }
        // 更新高空飞行器。
        const craftScale = timelinePlaying ? 2.0 : 1.0;
        for (let i = aircraft.length - 1; i >= 0; i--) {
            const c = aircraft[i];
            c.age += dt;
            c.traveled += c.speed * craftScale * dt;
            c.z += (c.targetZ - c.z) * Math.min(1, dt * 4);
            const u = clamp(c.traveled / Math.max(1, c.totalDist), 0, 1);
            c.x = c.startX + (c.endX - c.startX) * u;
            c.y = c.startY + (c.endY - c.startY) * u;
            // 进出边界各占 16% 航程的 smoothstep 渐变显隐。
            const fadeZone = 0.16;
            const inA = smoothstep(u / fadeZone);
            const outA = smoothstep((1 - u) / fadeZone);
            c.alpha = Math.min(inA, outA);
            // 记录尾迹点（喷气机双凝结尾迹、滑翔机/测绘机单虚线航迹、飞艇无尾迹）。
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
        // 每隔 10~22 秒定时生成一架飞行器（首次在约 3.5 秒时出现）。
        if (network.obstacles.length || network.edges.length) {
            aircraftSpawnTimer -= dt;
            if (aircraftSpawnTimer <= 0) {
                if (aircraft.length < maxAircraft)
                    spawnAircraft();
                aircraftSpawnTimer = 10 + rand() * 12;
            }
        }
    }
    return {
        syncCity,
        step,
        setTimelinePlaying,
        onTimelineScrub,
        spawnAircraft,
        spawnPedestrian,
        get pedestrians() { return pedestrians; },
        get aircraft() { return aircraft; },
        get network() { return network; },
        reset() {
            pedestrians.length = 0;
            aircraft.length = 0;
            scrubImpulse = 0;
            scrubSuppressTimer = 0;
            aircraftSpawnTimer = firstAircraftDelay;
        },
    };
}
