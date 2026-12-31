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
    const dx = portal.inX - portal.roadX, dy = portal.inY - portal.roadY;
    const dl = Math.hypot(dx, dy) || 1;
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
        const dist = Math.hypot(tx - p.x, ty - p.y);
        const nx = smooth && dist > 0.14 && dist < 1.8 ? p.x + (tx - p.x) * 0.45 : tx;
        const ny = smooth && dist > 0.14 && dist < 1.8 ? p.y + (ty - p.y) * 0.45 : ty;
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
function spawnPorter(st, prewarm) {
    for (let attempt = 0; attempt < 10; attempt++) {
        const route = pickDependencyRoute(st);
        if (!route)
            break;
        const stepIdx = prewarm ? Math.floor(st.rand() * route.steps.length) : 0;
        const s = route.steps[stepIdx], edge = st.network.edges[s.edgeId];
        if (!edge)
            continue;
        const t = prewarm ? s.startT + (s.endT - s.startT) * st.rand() : s.startT;
        const fromB = st.buildingById.get(route.from);
        const side = fromB
            ? (((fromB.x - edge.ax) * edge.nx + (fromB.y - edge.ay) * edge.ny) >= 0 ? 1 : -1)
            : (st.rand() < 0.5 ? 1 : -1);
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
        if (portal || updatePedPosition(st, ped, false)) {
            st.pedestrians.push(ped);
            return ped;
        }
    }
    return null;
}
function spawnPlazaWanderer(st, prewarm) {
    for (let attempt = 0; attempt < 6; attempt++) {
        const plazaIndex = Math.floor(st.rand() * st.network.plazas.length);
        const pl = st.network.plazas[plazaIndex];
        const angle = pl.validAngles[Math.floor(st.rand() * pl.validAngles.length)];
        const life = 16 + st.rand() * 16, age = prewarm ? st.rand() * (life * 0.5) : 0;
        const ped = {
            id: st.nextId++, role: 'wanderer', mode: 'plaza', phase: 'travel', portal: null, portalT: 0,
            edgeId: -1, dir: 1, t: 0, laneOffset: 0, route: null, routeStep: 0,
            plazaIndex, angle, radius: pl.radius * (0.94 + st.rand() * 0.12),
            angularDir: st.rand() < 0.5 ? 1 : -1,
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
        const edge = st.network.edges[Math.floor(st.rand() * st.network.edges.length)];
        const dir = st.rand() < 0.5 ? 1 : -1;
        const t = 0.08 + st.rand() * 0.84;
        const laneOffset = (st.rand() < 0.5 ? 1 : -1) * edge.maxOffset * (0.92 + st.rand() * 0.08);
        const life = 16 + st.rand() * 18, age = prewarm ? st.rand() * (life * 0.55) : 0;
        const ped = {
            id: st.nextId++, role: 'wanderer', mode: 'road', phase: 'travel', portal: null, portalT: 0,
            edgeId: edge.id, dir, t, laneOffset, route: null, routeStep: 0,
            plazaIndex: -1, angle: 0, radius: 0, angularDir: 1,
            x: 0, y: 0, dx: edge.ux * dir, dy: edge.uy * dir,
            speed: 0.58 + st.rand() * 0.42, stride: st.rand() * Math.PI * 2,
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
    if (st.network.routes.length) {
        let porters = 0, wanderers = 0;
        for (const p of st.pedestrians)
            if (p.role === 'porter')
                porters++;
            else
                wanderers++;
        // 动态均衡：约 58% 为沿依赖链路搬货的送货员，约 42% 为全城自由漫步的闲散人等。
        const wantPorter = porters === 0 || (porters / Math.max(1, porters + wanderers) < 0.58);
        if (wantPorter)
            return spawnPorter(st, prewarm) ?? spawnWanderer(st, prewarm);
        return spawnWanderer(st, prewarm) ?? spawnPorter(st, prewarm);
    }
    return spawnWanderer(st, prewarm);
}
function advancePorterRoute(st, p, signedStep) {
    const route = p.route;
    let remaining = signedStep, hops = 0;
    while (Math.abs(remaining) > 1e-5 && hops++ < 6) {
        const s = route.steps[p.routeStep], edge = s ? st.network.edges[s.edgeId] : undefined;
        if (!s || !edge) {
            startPedFadeOut(p);
            return;
        }
        const forward = remaining >= 0, moveDir = forward ? s.dir : -s.dir;
        const targetT = forward ? s.endT : s.startT;
        const distToTarget = Math.abs(targetT - p.t) * edge.len;
        if (Math.abs(remaining) < distToTarget) {
            const prevT = p.t;
            p.t += (Math.abs(remaining) / edge.len) * moveDir;
            p.dir = s.dir;
            if (!updatePedPosition(st, p, true))
                p.t = prevT;
            return;
        }
        const leftover = Math.abs(remaining) - distToTarget;
        const nextStepIdx = p.routeStep + (forward ? 1 : -1);
        if (nextStepIdx < 0 || nextStepIdx >= route.steps.length) {
            p.t = targetT;
            updatePedPosition(st, p, true);
            enterBuildingForPorter(st, p, forward ? p.toId : p.fromId);
            return;
        }
        const nextS = route.steps[nextStepIdx], nextEdge = st.network.edges[nextS.edgeId];
        if (!nextEdge) {
            startPedFadeOut(p);
            return;
        }
        p.routeStep = nextStepIdx;
        p.edgeId = nextS.edgeId;
        p.dir = nextS.dir;
        p.t = forward ? nextS.startT : nextS.endT;
        p.laneOffset = (p.laneOffset >= 0 ? 1 : -1) * nextEdge.maxOffset * 0.96;
        if (!updatePedPosition(st, p, true)) {
            startPedFadeOut(p);
            return;
        }
        remaining = forward ? leftover : -leftover;
    }
}
function advanceWandererRoad(st, p, signedStep) {
    let remaining = signedStep, hops = 0;
    while (Math.abs(remaining) > 1e-5 && hops++ < 4) {
        const edge = st.network.edges[p.edgeId];
        if (!edge) {
            startPedFadeOut(p);
            return;
        }
        const moveDir = remaining >= 0 ? p.dir : -p.dir;
        const nextT = p.t + (Math.abs(remaining) / edge.len) * moveDir;
        if (nextT >= 0 && nextT <= 1) {
            const prevT = p.t;
            p.t = nextT;
            if (!updatePedPosition(st, p, true))
                p.t = prevT;
            return;
        }
        const hitEnd = nextT > 1, overshoot = hitEnd ? (nextT - 1) * edge.len : -nextT * edge.len;
        const nodeId = hitEnd ? edge.b : edge.a;
        const candidates = (st.network.nodes[nodeId]?.edges ?? []).filter(eid => eid !== edge.id);
        if (!candidates.length) {
            // 闲散人等遇到道路尽头直接掉头自由折返，继续在城中漫步。
            p.t = hitEnd ? 1 : 0;
            p.dir = (-p.dir);
            p.laneOffset = -p.laneOffset;
            updatePedPosition(st, p, true);
            return;
        }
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
        const nextEdge = st.network.edges[chosenId], nextDir = nextEdge.a === nodeId ? 1 : -1;
        p.edgeId = chosenId;
        p.dir = remaining >= 0 ? nextDir : -nextDir;
        p.t = nextDir === 1 ? 0 : 1;
        p.laneOffset = clamp(p.laneOffset, -nextEdge.maxOffset, nextEdge.maxOffset);
        remaining = remaining >= 0 ? overshoot : -overshoot;
        if (!updatePedPosition(st, p, true)) {
            startPedFadeOut(p);
            return;
        }
    }
}
function stepPedPortal(st, p, dt, scrubStep) {
    const portal = p.portal;
    if (p.phase === 'exiting') {
        const stepDist = Math.max(0, p.speed * st.speedScale * dt + Math.max(0, scrubStep) * 0.85);
        const nextPT = clamp(p.portalT + stepDist / Math.max(0.25, portal.len), 0, 1);
        const nx = portal.inX + (portal.roadX - portal.inX) * nextPT;
        const ny = portal.inY + (portal.roadY - portal.inY) * nextPT;
        if (portalOutDist(nx, ny, portal) <= -0.02 || !pedBlockedByVehicleBody(st, nx, ny)) {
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
            const edge = st.network.edges[p.edgeId];
            if (edge) {
                p.dx = edge.ux * p.dir;
                p.dy = edge.uy * p.dir;
            }
        }
        return false;
    }
    const stepDist = Math.max(0.01, p.speed * st.speedScale * dt + Math.abs(scrubStep) * 0.85);
    const nextPT = clamp(p.portalT + stepDist / Math.max(0.25, portal.len), 0, 1);
    const nx = portal.roadX + (portal.inX - portal.roadX) * nextPT;
    const ny = portal.roadY + (portal.inY - portal.roadY) * nextPT;
    if (portalOutDist(nx, ny, portal) <= 0.02 || !pedBlockedByVehicleBody(st, nx, ny)) {
        p.portalT = nextPT;
        p.x = nx;
        p.y = ny;
        p.dx = (portal.inX - portal.roadX) / portal.len;
        p.dy = (portal.inY - portal.roadY) / portal.len;
        p.stride += stepDist * 7.5;
    }
    p.alpha = smoothstep((portalOutDist(p.x, p.y, portal) + 0.05) / 0.20);
    return p.portalT >= 1;
}
export function stepPedestrians(st, dt, scrubStep) {
    for (let i = st.pedestrians.length - 1; i >= 0; i--) {
        const p = st.pedestrians[i];
        p.age += dt;
        if (p.fadingOut) {
            p.fadeOutElapsed += dt;
            const k = clamp(p.fadeOutElapsed / 0.30, 0, 1);
            p.alpha = p.fadeOutStartAlpha * (1 - smoothstep(k));
            if (k >= 1)
                st.pedestrians.splice(i, 1);
            continue;
        }
        if (p.portal && p.phase !== 'travel') {
            if (stepPedPortal(st, p, dt, scrubStep))
                st.pedestrians.splice(i, 1);
            continue;
        }
        if (p.age >= p.life) {
            st.pedestrians.splice(i, 1);
            continue;
        }
        p.alpha = Math.min(smoothstep(p.age / p.fadeInDur), smoothstep((p.life - p.age) / p.fadeOutDur));
        if (p.pauseLeft > 0 && Math.abs(scrubStep) < 1e-3 && !st.timelinePlaying) {
            p.pauseLeft = Math.max(0, p.pauseLeft - dt);
            continue;
        }
        const signedMove = p.speed * st.speedScale * dt + scrubStep * (0.85 + (p.id % 3) * 0.15);
        if (p.mode === 'road') {
            if (p.role === 'porter' && p.route)
                advancePorterRoute(st, p, signedMove);
            else {
                advanceWandererRoad(st, p, signedMove);
                if (!st.timelinePlaying && Math.abs(scrubStep) < 1e-3 && st.rand() < dt * 0.06)
                    p.pauseLeft = 0.8 + st.rand() * 1.5;
            }
            p.stride += Math.abs(signedMove) * 7.5;
        }
        else {
            const pl = st.network.plazas[p.plazaIndex];
            if (!pl) {
                startPedFadeOut(p);
                continue;
            }
            const prevAng = p.angle;
            p.angle = (p.angle + (signedMove / Math.max(0.5, p.radius)) * p.angularDir + Math.PI * 2) % (Math.PI * 2);
            if (!updatePedPosition(st, p, false)) {
                p.angle = prevAng;
                p.angularDir = (-p.angularDir);
            }
            else {
                p.stride += Math.abs(signedMove) * 7.2;
                if (!st.timelinePlaying && Math.abs(scrubStep) < 1e-3 && st.rand() < dt * 0.08)
                    p.pauseLeft = 0.9 + st.rand() * 1.6;
            }
        }
    }
    if (st.scrubSuppressTimer <= 0) {
        st.pedSpawnTimer -= dt;
        if (st.pedSpawnTimer <= 0 && st.pedestrians.length < targetPedCount(st)) {
            spawnPedestrian(st, false);
            st.pedSpawnTimer = PED_SPAWN_MIN + st.rand() * (PED_SPAWN_MAX - PED_SPAWN_MIN);
        }
    }
}
export function syncPedestriansToNetwork(st, routeByKey) {
    for (const p of st.pedestrians) {
        if (p.fadingOut)
            continue;
        if (p.portal && p.phase !== 'travel') {
            if (!st.buildingById.has(p.portal.buildingId) || pointInObstacle(p.x, p.y, st.network.obstacles, 0, p.portal.buildingId)) {
                startPedFadeOut(p);
            }
            continue;
        }
        if (pointInObstacle(p.x, p.y, st.network.obstacles)) {
            startPedFadeOut(p);
            continue;
        }
        if (p.role === 'porter' && p.route && p.fromId && p.toId) {
            const updated = routeByKey.get(p.fromId + '->' + p.toId);
            if (!updated) {
                startPedFadeOut(p);
                continue;
            }
            let bestStep = -1, bestDist = 1.0, bestT = p.t;
            for (let si = 0; si < updated.steps.length; si++) {
                const e = st.network.edges[updated.steps[si].edgeId];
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
                startPedFadeOut(p);
            else {
                p.route = updated;
                p.routeStep = bestStep;
                p.edgeId = updated.steps[bestStep].edgeId;
                p.dir = updated.steps[bestStep].dir;
                p.t = bestT;
            }
        }
        else if (p.mode === 'road') {
            let bestId = -1, bestDist = 1.0, bestT = p.t;
            for (const e of st.network.edges) {
                const proj = clamp(((p.x - e.ax) * e.ux + (p.y - e.ay) * e.uy) / e.len, 0, 1);
                const d = Math.hypot(p.x - (e.ax + e.ux * e.len * proj), p.y - (e.ay + e.uy * e.len * proj));
                if (d < bestDist) {
                    bestDist = d;
                    bestId = e.id;
                    bestT = proj;
                }
            }
            if (bestId < 0)
                startPedFadeOut(p);
            else {
                p.edgeId = bestId;
                p.t = bestT;
                p.laneOffset = clamp(p.laneOffset, -st.network.edges[bestId].maxOffset, st.network.edges[bestId].maxOffset);
            }
        }
        else {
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
    }
}
