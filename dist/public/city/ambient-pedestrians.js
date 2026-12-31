// 城市动态行人仿真：
// - porter（送货的人）：沿模块依赖链路从起点建筑搬货走出 -> 道路通行 -> 进入目标建筑消失；
// - wanderer（闲散人等）：脱离模块依赖链路，在全城道路、广场与街区步行道间自由漫步并自然淡入淡出。
import { PED_SPAWN_MAX, PED_SPAWN_MIN, clamp, smoothstep, } from "./ambient-types.js";
import { pointInObstacle, portalOutDist } from "./ambient-spatial.js";
import { findNearbyBuildingPortal, pedBlockedByVehicleBody, pickDependencyRoute, targetPedCount, } from "./ambient-state.js";
export function startPedFadeOut(p) {
    if (p.fadingOut)
        return;
    p.fadingOut = true;
    p.fadeOutElapsed = 0;
    p.fadeOutStartAlpha = Math.max(0.05, p.alpha);
}
function enterBuildingForPorter(st, p, preferredId) {
    const portal = findNearbyBuildingPortal(st, p.x, p.y, 0.45, preferredId, 0.48);
    if (!portal) {
        startPedFadeOut(p);
        return;
    }
    p.phase = 'entering';
    p.portal = portal;
    p.portalT = 0;
    const dx = portal.inX - portal.roadX, dy = portal.inY - portal.roadY, dl = Math.hypot(dx, dy) || 1;
    p.dx = dx / dl;
    p.dy = dy / dl;
}
function updatePedPosition(st, p, smooth = false) {
    if (p.mode === 'road') {
        const edge = st.network.edges[p.edgeId];
        if (!edge)
            return false;
        const off = clamp(p.laneOffset, -edge.maxOffset, edge.maxOffset);
        const tx = edge.ax + (edge.bx - edge.ax) * p.t + edge.nx * off;
        const ty = edge.ay + (edge.by - edge.ay) * p.t + edge.ny * off;
        if (pointInObstacle(tx, ty, st.network.obstacles))
            return false;
        const dist = Math.hypot(tx - p.x, ty - p.y), blend = smooth && dist > 0.14 && dist < 1.8;
        const nx = blend ? p.x + (tx - p.x) * 0.45 : tx, ny = blend ? p.y + (ty - p.y) * 0.45 : ty;
        if (pedBlockedByVehicleBody(st, nx, ny))
            return false;
        p.x = nx;
        p.y = ny;
        p.dx = edge.ux * p.dir;
        p.dy = edge.uy * p.dir;
        return true;
    }
    const pl = st.network.plazas[p.plazaIndex];
    if (!pl)
        return false;
    const tx = pl.cx + p.radius * Math.cos(p.angle), ty = pl.cy + p.radius * Math.sin(p.angle);
    if (pointInObstacle(tx, ty, st.network.obstacles) || pedBlockedByVehicleBody(st, tx, ty))
        return false;
    p.x = tx;
    p.y = ty;
    p.dx = -Math.sin(p.angle) * p.angularDir;
    p.dy = Math.cos(p.angle) * p.angularDir;
    return true;
}
function buildPorterOnRoute(st, route, prewarm) {
    const stepIdx = prewarm ? Math.floor(st.rand() * route.steps.length) : 0;
    const s = route.steps[stepIdx], edge = st.network.edges[s.edgeId];
    if (!edge)
        return null;
    const t = prewarm ? s.startT + (s.endT - s.startT) * st.rand() : s.startT;
    const fromB = st.buildingById.get(route.from);
    const side = fromB ? (((fromB.x - edge.ax) * edge.nx + (fromB.y - edge.ay) * edge.ny) >= 0 ? 1 : -1) : (st.rand() < 0.5 ? 1 : -1);
    const laneOffset = side * edge.maxOffset * (0.94 + st.rand() * 0.06);
    const roadX = edge.ax + (edge.bx - edge.ax) * t + edge.nx * laneOffset;
    const roadY = edge.ay + (edge.by - edge.ay) * t + edge.ny * laneOffset;
    const portal = !prewarm ? findNearbyBuildingPortal(st, roadX, roadY, 0.45, route.from, 0.48) : null;
    const speed = 0.66 + st.rand() * 0.36;
    const ped = {
        id: st.nextId++, role: 'porter', mode: 'road', phase: portal ? 'exiting' : 'travel', portal, portalT: 0,
        edgeId: edge.id, dir: s.dir, t, laneOffset, route, routeStep: stepIdx,
        fromId: route.from, toId: route.to, plazaIndex: -1, angle: 0, radius: 0, angularDir: 1,
        x: portal ? portal.inX : 0, y: portal ? portal.inY : 0,
        dx: portal ? (portal.roadX - portal.inX) / portal.len : edge.ux * s.dir,
        dy: portal ? (portal.roadY - portal.inY) / portal.len : edge.uy * s.dir,
        speed, stride: st.rand() * Math.PI * 2,
        age: prewarm ? 1.2 + st.rand() * 2.5 : 0, life: Math.max(14, (route.totalLen / speed) * 2.4 + 8),
        fadeInDur: 0.9, fadeOutDur: 1.0, fadingOut: false, fadeOutElapsed: 0, fadeOutStartAlpha: 1,
        pauseLeft: 0, alpha: prewarm ? 1 : 0, variant: Math.floor(st.rand() * 3),
    };
    return portal || updatePedPosition(st, ped, false) ? ped : null;
}
function spawnPorter(st, prewarm) {
    for (let attempt = 0; attempt < 10; attempt++) {
        const route = pickDependencyRoute(st);
        if (!route)
            break;
        const ped = buildPorterOnRoute(st, route, prewarm);
        if (ped) {
            st.pedestrians.push(ped);
            return ped;
        }
    }
    return null;
}
function spawnPlazaWanderer(st, prewarm) {
    for (let attempt = 0; attempt < 6; attempt++) {
        const plazaIndex = Math.floor(st.rand() * st.network.plazas.length), pl = st.network.plazas[plazaIndex];
        const angle = pl.validAngles[Math.floor(st.rand() * pl.validAngles.length)];
        const life = 16 + st.rand() * 16, age = prewarm ? st.rand() * (life * 0.5) : 0;
        const ped = {
            id: st.nextId++, role: 'wanderer', mode: 'plaza', phase: 'travel', portal: null, portalT: 0,
            edgeId: -1, dir: 1, t: 0, laneOffset: 0, route: null, routeStep: 0,
            plazaIndex, angle, radius: pl.radius * (0.94 + st.rand() * 0.12), angularDir: st.rand() < 0.5 ? 1 : -1,
            x: 0, y: 0, dx: 1, dy: 0, speed: 0.45 + st.rand() * 0.35, stride: st.rand() * Math.PI * 2,
            age, life, fadeInDur: 1.0, fadeOutDur: 1.2, fadingOut: false, fadeOutElapsed: 0, fadeOutStartAlpha: 1,
            pauseLeft: 0, alpha: prewarm ? smoothstep(age / 1.0) : 0, variant: Math.floor(st.rand() * 3),
        };
        if (updatePedPosition(st, ped, false)) {
            st.pedestrians.push(ped);
            return ped;
        }
    }
    return null;
}
function spawnWanderer(st, prewarm) {
    const hasRoads = st.network.edges.length > 0, hasPlazas = st.network.plazas.length > 0;
    if (!hasRoads && !hasPlazas)
        return null;
    if (hasPlazas && (!hasRoads || st.rand() < 0.28))
        return spawnPlazaWanderer(st, prewarm);
    for (let attempt = 0; attempt < 10; attempt++) {
        const edge = st.network.edges[Math.floor(st.rand() * st.network.edges.length)], dir = st.rand() < 0.5 ? 1 : -1;
        const t = 0.08 + st.rand() * 0.84, laneOffset = (st.rand() < 0.5 ? 1 : -1) * edge.maxOffset * (0.92 + st.rand() * 0.08);
        const life = 16 + st.rand() * 18, age = prewarm ? st.rand() * (life * 0.55) : 0;
        const ped = {
            id: st.nextId++, role: 'wanderer', mode: 'road', phase: 'travel', portal: null, portalT: 0,
            edgeId: edge.id, dir, t, laneOffset, route: null, routeStep: 0, plazaIndex: -1, angle: 0, radius: 0, angularDir: 1,
            x: 0, y: 0, dx: edge.ux * dir, dy: edge.uy * dir, speed: 0.58 + st.rand() * 0.42, stride: st.rand() * Math.PI * 2,
            age, life, fadeInDur: 1.0, fadeOutDur: 1.2, fadingOut: false, fadeOutElapsed: 0, fadeOutStartAlpha: 1,
            pauseLeft: 0, alpha: prewarm ? smoothstep(age / 1.0) : 0, variant: Math.floor(st.rand() * 3),
        };
        if (updatePedPosition(st, ped, false)) {
            st.pedestrians.push(ped);
            return ped;
        }
    }
    return null;
}
export function spawnPedestrian(st, prewarm = false, forcedRole) {
    if (forcedRole === 'porter')
        return st.network.routes.length ? spawnPorter(st, prewarm) : null;
    if (forcedRole === 'wanderer')
        return spawnWanderer(st, prewarm);
    if (!st.network.routes.length)
        return spawnWanderer(st, prewarm);
    let porters = 0, wanderers = 0;
    for (const p of st.pedestrians)
        if (p.role === 'porter')
            porters++;
        else
            wanderers++;
    const wantPorter = porters === 0 || (porters / Math.max(1, porters + wanderers) < 0.58);
    return wantPorter ? (spawnPorter(st, prewarm) ?? spawnWanderer(st, prewarm)) : (spawnWanderer(st, prewarm) ?? spawnPorter(st, prewarm));
}
function stepPorterHop(st, p, remaining) {
    const route = p.route, s = route.steps[p.routeStep], edge = s ? st.network.edges[s.edgeId] : undefined;
    if (!s || !edge) {
        startPedFadeOut(p);
        return 0;
    }
    const forward = remaining >= 0, moveDir = forward ? s.dir : -s.dir;
    const targetT = forward ? s.endT : s.startT, distToTarget = Math.abs(targetT - p.t) * edge.len;
    if (Math.abs(remaining) < distToTarget) {
        const prevT = p.t;
        p.t += (Math.abs(remaining) / edge.len) * moveDir;
        p.dir = s.dir;
        if (!updatePedPosition(st, p, true))
            p.t = prevT;
        return 0;
    }
    const leftover = Math.abs(remaining) - distToTarget, nextStepIdx = p.routeStep + (forward ? 1 : -1);
    if (nextStepIdx < 0 || nextStepIdx >= route.steps.length) {
        p.t = targetT;
        updatePedPosition(st, p, true);
        enterBuildingForPorter(st, p, forward ? p.toId : p.fromId);
        return 0;
    }
    const nextS = route.steps[nextStepIdx], nextEdge = st.network.edges[nextS.edgeId];
    if (!nextEdge) {
        startPedFadeOut(p);
        return 0;
    }
    p.routeStep = nextStepIdx;
    p.edgeId = nextS.edgeId;
    p.dir = nextS.dir;
    p.t = forward ? nextS.startT : nextS.endT;
    p.laneOffset = (p.laneOffset >= 0 ? 1 : -1) * nextEdge.maxOffset * 0.96;
    if (!updatePedPosition(st, p, true)) {
        startPedFadeOut(p);
        return 0;
    }
    return forward ? leftover : -leftover;
}
function pickNextWanderEdge(st, edge, nodeId, moveDir) {
    const candidates = (st.network.nodes[nodeId]?.edges ?? []).filter(eid => eid !== edge.id);
    if (!candidates.length)
        return -1;
    const curDx = edge.ux * moveDir, curDy = edge.uy * moveDir;
    let chosenId = candidates[0], bestScore = -Infinity;
    for (const eid of candidates) {
        const e2 = st.network.edges[eid], dir2 = e2.a === nodeId ? 1 : -1;
        const score = ((e2.ux * dir2) * curDx + (e2.uy * dir2) * curDy) * 0.45 + st.rand() * 0.95;
        if (score > bestScore) {
            bestScore = score;
            chosenId = eid;
        }
    }
    return chosenId;
}
function stepWandererHop(st, p, remaining) {
    const edge = st.network.edges[p.edgeId];
    if (!edge) {
        startPedFadeOut(p);
        return 0;
    }
    const moveDir = remaining >= 0 ? p.dir : -p.dir, nextT = p.t + (Math.abs(remaining) / edge.len) * moveDir;
    if (nextT >= 0 && nextT <= 1) {
        const prevT = p.t;
        p.t = nextT;
        if (!updatePedPosition(st, p, true))
            p.t = prevT;
        return 0;
    }
    const hitEnd = nextT > 1, overshoot = hitEnd ? (nextT - 1) * edge.len : -nextT * edge.len, nodeId = hitEnd ? edge.b : edge.a;
    const chosenId = pickNextWanderEdge(st, edge, nodeId, moveDir);
    if (chosenId < 0) {
        p.t = hitEnd ? 1 : 0;
        p.dir = (-p.dir);
        p.laneOffset = -p.laneOffset;
        updatePedPosition(st, p, true);
        return 0;
    }
    const nextEdge = st.network.edges[chosenId], nextDir = nextEdge.a === nodeId ? 1 : -1;
    p.edgeId = chosenId;
    p.dir = remaining >= 0 ? nextDir : -nextDir;
    p.t = nextDir === 1 ? 0 : 1;
    p.laneOffset = (p.laneOffset >= 0 ? 1 : -1) * nextEdge.maxOffset * 0.96;
    if (!updatePedPosition(st, p, true)) {
        startPedFadeOut(p);
        return 0;
    }
    return remaining >= 0 ? overshoot : -overshoot;
}
function stepPedPortal(st, p, dt, scrubStep) {
    const portal = p.portal, exiting = p.phase === 'exiting';
    const stepDist = exiting
        ? Math.max(0, p.speed * st.speedScale * dt + Math.max(0, scrubStep) * 0.85)
        : Math.max(0.01, p.speed * st.speedScale * dt + Math.abs(scrubStep) * 0.85);
    const nextPT = clamp(p.portalT + stepDist / Math.max(0.25, portal.len), 0, 1);
    const ax = exiting ? portal.inX : portal.roadX, ay = exiting ? portal.inY : portal.roadY;
    const bx = exiting ? portal.roadX : portal.inX, by = exiting ? portal.roadY : portal.inY;
    const nx = ax + (bx - ax) * nextPT, ny = ay + (by - ay) * nextPT;
    if (portalOutDist(nx, ny, portal) <= (exiting ? -0.02 : 0.02) || !pedBlockedByVehicleBody(st, nx, ny)) {
        p.portalT = nextPT;
        p.x = nx;
        p.y = ny;
        p.dx = (bx - ax) / portal.len;
        p.dy = (by - ay) / portal.len;
        p.stride += stepDist * 7.5;
    }
    p.alpha = smoothstep((portalOutDist(p.x, p.y, portal) + 0.05) / (exiting ? 0.22 : 0.20));
    if (exiting && p.portalT >= 1) {
        p.phase = 'travel';
        p.portal = null;
        p.alpha = 1;
        const edge = st.network.edges[p.edgeId];
        if (edge) {
            p.dx = edge.ux * p.dir;
            p.dy = edge.uy * p.dir;
        }
        return false;
    }
    return !exiting && p.portalT >= 1;
}
function stepPedPlaza(st, p, dt, signedMove, scrubStep) {
    const pl = st.network.plazas[p.plazaIndex];
    if (!pl) {
        startPedFadeOut(p);
        return;
    }
    const prevAng = p.angle;
    p.angle = (p.angle + (signedMove / Math.max(0.5, p.radius)) * p.angularDir + Math.PI * 2) % (Math.PI * 2);
    if (!updatePedPosition(st, p, false)) {
        p.angle = prevAng;
        p.angularDir = (-p.angularDir);
        return;
    }
    p.stride += Math.abs(signedMove) * 7.2;
    if (!st.timelinePlaying && Math.abs(scrubStep) < 1e-3 && st.rand() < dt * 0.08)
        p.pauseLeft = 0.9 + st.rand() * 1.6;
}
function stepSinglePedestrian(st, p, dt, scrubStep) {
    p.age += dt;
    if (p.fadingOut) {
        p.fadeOutElapsed += dt;
        const k = clamp(p.fadeOutElapsed / 0.30, 0, 1);
        p.alpha = p.fadeOutStartAlpha * (1 - smoothstep(k));
        return k >= 1;
    }
    if (p.portal && p.phase !== 'travel')
        return stepPedPortal(st, p, dt, scrubStep);
    if (p.age >= p.life)
        return true;
    p.alpha = Math.min(smoothstep(p.age / p.fadeInDur), smoothstep((p.life - p.age) / p.fadeOutDur));
    if (p.pauseLeft > 0 && Math.abs(scrubStep) < 1e-3 && !st.timelinePlaying) {
        p.pauseLeft = Math.max(0, p.pauseLeft - dt);
        return false;
    }
    const signedMove = p.speed * st.speedScale * dt + scrubStep * (0.85 + (p.id % 3) * 0.15);
    if (p.mode !== 'road') {
        stepPedPlaza(st, p, dt, signedMove, scrubStep);
        return false;
    }
    let rem = signedMove, hops = 0;
    const routed = p.role === 'porter' && !!p.route;
    while (Math.abs(rem) > 1e-5 && hops++ < (routed ? 6 : 4))
        rem = routed ? stepPorterHop(st, p, rem) : stepWandererHop(st, p, rem);
    if (!routed && !st.timelinePlaying && Math.abs(scrubStep) < 1e-3 && st.rand() < dt * 0.06)
        p.pauseLeft = 0.8 + st.rand() * 1.5;
    p.stride += Math.abs(signedMove) * 7.5;
    return false;
}
export function stepPedestrians(st, dt, scrubStep) {
    for (let i = st.pedestrians.length - 1; i >= 0; i--) {
        if (stepSinglePedestrian(st, st.pedestrians[i], dt, scrubStep))
            st.pedestrians.splice(i, 1);
    }
    if (st.scrubSuppressTimer > 0)
        return;
    st.pedSpawnTimer -= dt;
    if (st.pedSpawnTimer <= 0 && st.pedestrians.length < targetPedCount(st)) {
        spawnPedestrian(st, false);
        st.pedSpawnTimer = PED_SPAWN_MIN + st.rand() * (PED_SPAWN_MAX - PED_SPAWN_MIN);
    }
}
function closestPedEdge(x, y, edges, ids) {
    let bestIdx = -1, bestDist = 1.0, bestT = 0.5, pos = 0;
    for (const eid of ids) {
        const e = edges[eid];
        if (e) {
            const proj = clamp(((x - e.ax) * e.ux + (y - e.ay) * e.uy) / e.len, 0, 1);
            const d = Math.hypot(x - (e.ax + e.ux * e.len * proj), y - (e.ay + e.uy * e.len * proj));
            if (d < bestDist) {
                bestDist = d;
                bestIdx = pos;
                bestT = proj;
            }
        }
        pos++;
    }
    return { bestIdx, bestT };
}
function resyncOnePed(st, p, routeByKey) {
    if (p.portal && p.phase !== 'travel') {
        if (!st.buildingById.has(p.portal.buildingId) || pointInObstacle(p.x, p.y, st.network.obstacles, 0, p.portal.buildingId))
            startPedFadeOut(p);
        return;
    }
    if (pointInObstacle(p.x, p.y, st.network.obstacles)) {
        startPedFadeOut(p);
        return;
    }
    if (p.role === 'porter' && p.route && p.fromId && p.toId) {
        const updated = routeByKey.get(p.fromId + '->' + p.toId);
        if (!updated) {
            startPedFadeOut(p);
            return;
        }
        const { bestIdx, bestT } = closestPedEdge(p.x, p.y, st.network.edges, updated.steps.map(s => s.edgeId));
        if (bestIdx < 0)
            startPedFadeOut(p);
        else {
            p.route = updated;
            p.routeStep = bestIdx;
            p.edgeId = updated.steps[bestIdx].edgeId;
            p.dir = updated.steps[bestIdx].dir;
            p.t = bestT;
        }
        return;
    }
    if (p.mode === 'road') {
        const { bestIdx, bestT } = closestPedEdge(p.x, p.y, st.network.edges, st.network.edges.map(e => e.id));
        if (bestIdx < 0)
            startPedFadeOut(p);
        else {
            const e = st.network.edges[bestIdx];
            p.edgeId = e.id;
            p.t = bestT;
            p.laneOffset = clamp(p.laneOffset, -e.maxOffset, e.maxOffset);
        }
        return;
    }
    let bestIdx = -1, bestDiff = 1.2;
    for (let i = 0; i < st.network.plazas.length; i++) {
        const d = Math.abs(Math.hypot(p.x - st.network.plazas[i].cx, p.y - st.network.plazas[i].cy) - st.network.plazas[i].radius);
        if (d < bestDiff) {
            bestDiff = d;
            bestIdx = i;
        }
    }
    if (bestIdx < 0)
        startPedFadeOut(p);
    else
        p.plazaIndex = bestIdx;
}
export function syncPedestriansToNetwork(st, routeByKey) {
    for (const p of st.pedestrians)
        if (!p.fadingOut)
            resyncOnePed(st, p, routeByKey);
}
