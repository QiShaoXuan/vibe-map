// 5 种汽车 + 3 种骑行者仿真：建筑驶出 -> 三层物理分道防堵车通行 -> 驶入目标建筑消失。
import { MAX_VEHICLES_PER_EDGE_DIR, MAX_YIELD_SECONDS, VEH_SPAWN_MAX, VEH_SPAWN_MIN, clamp, isRiderKind, smoothstep, } from "./ambient-types.js";
import { pointInObstacle, portalOutDist } from "./ambient-spatial.js";
import { findNearbyBuildingPortal, isPedHiddenInside, isVehicleHiddenInside, pickDependencyRoute, targetVehicleCount, } from "./ambient-state.js";
const VEHICLE_WEIGHTS = [
    ['sedan', 0.17], ['hatchback', 0.14], ['coupe', 0.11], ['suv', 0.14],
    ['truck', 0.10], ['cyclist', 0.12], ['moto', 0.10], ['delivery', 0.12],
];
const VEHICLE_SPEC = {
    sedan: { length: 0.70, width: 0.24, speed: [1.80, 2.45] },
    hatchback: { length: 0.55, width: 0.23, speed: [1.70, 2.30] },
    coupe: { length: 0.72, width: 0.25, speed: [2.15, 2.85] },
    suv: { length: 0.78, width: 0.27, speed: [1.65, 2.25] },
    truck: { length: 0.86, width: 0.27, speed: [1.40, 1.90] },
    cyclist: { length: 0.42, width: 0.13, speed: [1.15, 1.55] },
    moto: { length: 0.50, width: 0.16, speed: [1.95, 2.65] },
    delivery: { length: 0.54, width: 0.17, speed: [1.85, 2.45] },
};
export function startVehicleFadeOut(v) {
    if (v.fadingOut)
        return;
    v.fadingOut = true;
    v.fadeOutElapsed = 0;
    v.fadeOutStartAlpha = Math.max(0.05, v.alpha);
}
function enterBuildingForVehicle(st, v, preferredId) {
    const portal = findNearbyBuildingPortal(st, v.x, v.y, Math.max(0.50, v.length * 0.72), preferredId, -0.34);
    if (!portal) {
        startVehicleFadeOut(v);
        return;
    }
    v.phase = 'entering';
    v.portal = portal;
    v.portalT = 0;
}
function portalBusyForVehicle(st, buildingId) {
    return st.vehicles.some(o => o.portal?.buildingId === buildingId && o.phase !== 'travel');
}
function pickVehicleKind(st) {
    for (let tries = 0; tries < 4; tries++) {
        let r = st.rand();
        for (const [k, w] of VEHICLE_WEIGHTS) {
            r -= w;
            if (r <= 0) {
                if (k !== st.lastVehicleKind || tries === 3) {
                    st.lastVehicleKind = k;
                    return k;
                }
                break;
            }
        }
    }
    st.lastVehicleKind = 'sedan';
    return 'sedan';
}
function vehiclePosOnEdge(edge, t, dir, kind) {
    const laneOffset = -dir * (isRiderKind(kind) ? edge.riderLaneOffset : edge.carLaneOffset);
    return {
        x: edge.ax + (edge.bx - edge.ax) * t + edge.nx * laneOffset,
        y: edge.ay + (edge.by - edge.ay) * t + edge.ny * laneOffset,
        dx: edge.ux * dir, dy: edge.uy * dir, laneOffset,
    };
}
function countOnEdgeDir(st, edgeId, dir, riderClass) {
    let n = 0;
    for (const o of st.vehicles) {
        if (!o.fadingOut && o.edgeId === edgeId && o.dir === dir && isRiderKind(o.kind) === riderClass)
            n++;
    }
    return n;
}
function vehicleClearAt(st, v, nx, ny, ndx, ndy, pedPad = 0.05, vehPad = 0.08, excludeBuildingId) {
    const hl = v.length * 0.5, hw = v.width * 0.5;
    if (pointInObstacle(nx, ny, st.network.obstacles, excludeBuildingId ? 0 : hw * 0.80, excludeBuildingId))
        return false;
    const pedRange = hl + pedPad + 0.35;
    for (const p of st.pedestrians) {
        if (p.alpha <= 0.02 || isPedHiddenInside(p))
            continue;
        const vx = p.x - nx, vy = p.y - ny;
        if (Math.abs(vx) > pedRange || Math.abs(vy) > pedRange)
            continue;
        if (Math.abs(vx * ndx + vy * ndy) < hl + pedPad && Math.abs(vx * (-ndy) + vy * ndx) < hw + pedPad)
            return false;
    }
    const vehRange = hl + 0.55 + vehPad;
    for (const o of st.vehicles) {
        if (o.id === v.id || isVehicleHiddenInside(o))
            continue;
        const vx = o.x - nx, vy = o.y - ny;
        if (Math.abs(vx) > vehRange || Math.abs(vy) > vehRange)
            continue;
        if (ndx * o.dx + ndy * o.dy < -0.5 && v.phase === 'travel' && o.phase === 'travel')
            continue;
        if (Math.abs(vx * ndx + vy * ndy) < hl + o.length * 0.5 + vehPad && Math.abs(vx * (-ndy) + vy * ndx) < hw + o.width * 0.5 + 0.06) {
            return false;
        }
    }
    return true;
}
function desiredVehicleSpeed(st, v, baseMax, pedsOnly = false) {
    const hl = v.length * 0.5, hw = v.width * 0.5;
    let targetSpeed = baseMax, yielding = false;
    const pedLook = hl + 1.05;
    for (const p of st.pedestrians) {
        if (p.alpha <= 0.02 || isPedHiddenInside(p))
            continue;
        const vx = p.x - v.x, vy = p.y - v.y;
        if (Math.abs(vx) > pedLook || Math.abs(vy) > pedLook)
            continue;
        const along = vx * v.dx + vy * v.dy, lateral = Math.abs(vx * (-v.dy) + vy * v.dx);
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
    const vRider = isRiderKind(v.kind), vehLook = hl + 1.85;
    for (const o of st.vehicles) {
        if (o.id === v.id || isVehicleHiddenInside(o))
            continue;
        const vx = o.x - v.x, vy = o.y - v.y;
        if (Math.abs(vx) > vehLook || Math.abs(vy) > vehLook)
            continue;
        const dot = v.dx * o.dx + v.dy * o.dy;
        if (dot < -0.5)
            continue;
        const along = vx * v.dx + vy * v.dy, lateral = Math.abs(vx * (-v.dy) + vy * v.dx);
        if (dot > 0.55) {
            if (isRiderKind(o.kind) !== vRider && lateral >= hw + o.width * 0.5 + 0.04)
                continue;
            if (lateral < hw + o.width * 0.5 + 0.08 && along > 0 && along < hl + o.length * 0.5 + 1.25) {
                const gap = along - hl - o.length * 0.5;
                if (gap <= 0.30)
                    return { targetSpeed: 0, yielding: true };
                const blend = clamp((gap - 0.30) / 0.95, 0, 1);
                targetSpeed = Math.min(targetSpeed, Math.max(0, o.speed * 0.95 + (baseMax - o.speed * 0.95) * blend));
                if (o.speed < 0.15 && gap < 0.55)
                    yielding = true;
            }
        }
        else if (along > 0 && along < hl + 0.95 && lateral < hw + o.length * 0.5 + 0.20) {
            const oAlong = (v.x - o.x) * o.dx + (v.y - o.y) * o.dy;
            if (oAlong > -o.length * 0.3 && (oAlong < along - 0.08 || (Math.abs(oAlong - along) <= 0.08 && o.id < v.id))) {
                const gap = along - hl;
                if (gap <= 0.36)
                    return { targetSpeed: 0, yielding: true };
                targetSpeed = Math.min(targetSpeed, baseMax * clamp((gap - 0.36) / 0.59, 0, 1));
                yielding = true;
            }
        }
    }
    return { targetSpeed, yielding };
}
function makeVehicle(st, kind, edge, dir, t, route, routeStep, prewarm) {
    const cfg = VEHICLE_SPEC[kind];
    const pos = vehiclePosOnEdge(edge, t, dir, kind);
    const portal = !prewarm ? findNearbyBuildingPortal(st, pos.x, pos.y, Math.max(0.50, cfg.length * 0.72), route?.from, 0.34) : null;
    if (portal && portalBusyForVehicle(st, portal.buildingId))
        return null;
    const maxSpeed = cfg.speed[0] + st.rand() * (cfg.speed[1] - cfg.speed[0]);
    const life = route ? Math.max(14, (route.totalLen / maxSpeed) * 2.6 + 10) : 16 + st.rand() * 16;
    const age = prewarm ? (route ? 1.0 + st.rand() * 2.0 : st.rand() * (life * 0.5)) : 0;
    const veh = {
        id: st.nextId++, kind, phase: portal ? 'exiting' : 'travel', portal, portalT: 0,
        edgeId: edge.id, dir, t, laneOffset: pos.laneOffset, route, routeStep,
        fromId: route?.from, toId: route?.to,
        x: portal ? portal.inX : pos.x, y: portal ? portal.inY : pos.y,
        dx: portal ? portal.outX : pos.dx, dy: portal ? portal.outY : pos.dy,
        length: cfg.length, width: cfg.width, maxSpeed, speed: maxSpeed, pedalPhase: st.rand() * Math.PI * 2,
        age, life, fadeInDur: 0.85, fadeOutDur: route ? 0.95 : 1.0,
        fadingOut: false, fadeOutElapsed: 0, fadeOutStartAlpha: 1, yieldTime: 0,
        alpha: prewarm ? (route ? 1 : smoothstep(age / 0.85)) : 0,
        variant: Math.floor(st.rand() * 3),
    };
    if (!vehicleClearAt(st, veh, pos.x, pos.y, pos.dx, pos.dy, 0.20, 0.85))
        return null;
    st.vehicles.push(veh);
    return veh;
}
export function spawnVehicle(st, forcedKind, prewarm = false) {
    const kind = forcedKind ?? pickVehicleKind(st);
    const rider = isRiderKind(kind);
    const roadEdges = st.network.edges.filter(e => e.isRoad && e.len >= 0.8 && (rider ? e.riderAllowed : e.carAllowed));
    if (!roadEdges.length)
        return null;
    if (st.network.routes.length) {
        const eligible = st.network.routes.filter(r => {
            const first = st.network.edges[r.steps[0]?.edgeId];
            return first?.isRoad && (rider ? first.riderAllowed : first.carAllowed);
        });
        const pool = eligible.length ? eligible : st.network.routes;
        for (let attempt = 0; attempt < 16; attempt++) {
            const route = pickDependencyRoute(st, pool);
            if (!route)
                break;
            const stepIdx = prewarm
                ? Math.floor(st.rand() * route.steps.length)
                : route.steps.findIndex(s => {
                    const e = st.network.edges[s.edgeId];
                    return e?.isRoad && (rider ? e.riderAllowed : e.carAllowed);
                });
            if (stepIdx < 0)
                continue;
            const s = route.steps[stepIdx], edge = st.network.edges[s.edgeId];
            if (!edge?.isRoad || !(rider ? edge.riderAllowed : edge.carAllowed))
                continue;
            if (countOnEdgeDir(st, edge.id, s.dir, rider) >= MAX_VEHICLES_PER_EDGE_DIR)
                continue;
            const t = prewarm ? s.startT + (s.endT - s.startT) * st.rand() : s.startT;
            const v = makeVehicle(st, kind, edge, s.dir, t, route, stepIdx, prewarm);
            if (v)
                return v;
        }
        return null;
    }
    for (let attempt = 0; attempt < 14; attempt++) {
        const edge = roadEdges[Math.floor(st.rand() * roadEdges.length)];
        const dir = st.rand() < 0.5 ? 1 : -1;
        if (countOnEdgeDir(st, edge.id, dir, rider) >= MAX_VEHICLES_PER_EDGE_DIR)
            continue;
        const v = makeVehicle(st, kind, edge, dir, 0.12 + st.rand() * 0.76, null, 0, prewarm);
        if (v)
            return v;
    }
    return null;
}
function applyVehiclePose(st, v, pos, smooth) {
    const dist = Math.hypot(pos.x - v.x, pos.y - v.y), dirDot = v.dx * pos.dx + v.dy * pos.dy;
    if (smooth && (dist > 0.20 || dirDot < 0.95) && dist < 1.6) {
        const bx = v.x + (pos.x - v.x) * 0.50, by = v.y + (pos.y - v.y) * 0.50;
        if (!pointInObstacle(bx, by, st.network.obstacles, v.width * 0.4)) {
            v.x = bx;
            v.y = by;
        }
        else {
            v.x = pos.x;
            v.y = pos.y;
        }
        const ndx = v.dx + (pos.dx - v.dx) * 0.50, ndy = v.dy + (pos.dy - v.dy) * 0.50;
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
function advanceRoutedVehicle(st, v, signedStep) {
    const route = v.route, rider = isRiderKind(v.kind);
    let remaining = signedStep, hops = 0;
    while (Math.abs(remaining) > 1e-5 && hops++ < 6) {
        const s = route.steps[v.routeStep], edge = s ? st.network.edges[s.edgeId] : undefined;
        if (!s || !edge?.isRoad || !(rider ? edge.riderAllowed : edge.carAllowed)) {
            startVehicleFadeOut(v);
            return;
        }
        const forward = remaining >= 0, moveDir = forward ? s.dir : -s.dir;
        const targetT = forward ? s.endT : s.startT, distToTarget = Math.abs(targetT - v.t) * edge.len;
        if (Math.abs(remaining) < distToTarget) {
            const nextT = v.t + (Math.abs(remaining) / edge.len) * moveDir;
            const pos = vehiclePosOnEdge(edge, nextT, s.dir, v.kind);
            if (!vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy)) {
                v.speed = 0;
                return;
            }
            v.t = nextT;
            v.dir = s.dir;
            applyVehiclePose(st, v, pos, true);
            return;
        }
        const leftover = Math.abs(remaining) - distToTarget, nextStepIdx = v.routeStep + (forward ? 1 : -1);
        if (nextStepIdx < 0 || nextStepIdx >= route.steps.length) {
            const pos = vehiclePosOnEdge(edge, targetT, s.dir, v.kind);
            if (vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy)) {
                v.t = targetT;
                applyVehiclePose(st, v, pos, true);
            }
            enterBuildingForVehicle(st, v, forward ? v.toId : v.fromId);
            return;
        }
        const nextS = route.steps[nextStepIdx], nextEdge = st.network.edges[nextS.edgeId];
        if (!nextEdge?.isRoad || !(rider ? nextEdge.riderAllowed : nextEdge.carAllowed)) {
            startVehicleFadeOut(v);
            return;
        }
        const entryT = forward ? nextS.startT : nextS.endT;
        const pos = vehiclePosOnEdge(nextEdge, entryT, nextS.dir, v.kind);
        if (!vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy)) {
            v.speed = 0;
            return;
        }
        v.routeStep = nextStepIdx;
        v.edgeId = nextS.edgeId;
        v.dir = nextS.dir;
        v.t = entryT;
        applyVehiclePose(st, v, pos, true);
        remaining = forward ? leftover : -leftover;
    }
}
function advanceVehicle(st, v, signedStep) {
    if (v.route)
        return advanceRoutedVehicle(st, v, signedStep);
    const rider = isRiderKind(v.kind);
    let remaining = signedStep, hops = 0;
    while (Math.abs(remaining) > 1e-5 && hops++ < 4) {
        const edge = st.network.edges[v.edgeId];
        if (!edge?.isRoad || !(rider ? edge.riderAllowed : edge.carAllowed)) {
            startVehicleFadeOut(v);
            return;
        }
        const moveDir = remaining >= 0 ? v.dir : -v.dir;
        const nextT = v.t + (Math.abs(remaining) / edge.len) * moveDir;
        if (nextT >= 0 && nextT <= 1) {
            const pos = vehiclePosOnEdge(edge, nextT, v.dir, v.kind);
            if (!vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy)) {
                v.speed = 0;
                return;
            }
            v.t = nextT;
            applyVehiclePose(st, v, pos, true);
            return;
        }
        const hitEnd = nextT > 1, overshoot = hitEnd ? (nextT - 1) * edge.len : -nextT * edge.len;
        const nodeId = hitEnd ? edge.b : edge.a;
        const candidates = (st.network.nodes[nodeId]?.edges ?? []).filter(eid => {
            const e = st.network.edges[eid];
            return eid !== edge.id && e?.isRoad && (rider ? e.riderAllowed : e.carAllowed);
        });
        if (!candidates.length) {
            v.t = hitEnd ? 1 : 0;
            const pos = vehiclePosOnEdge(edge, v.t, v.dir, v.kind);
            if (vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy))
                applyVehiclePose(st, v, pos, true);
            enterBuildingForVehicle(st, v);
            return;
        }
        const curDx = edge.ux * moveDir, curDy = edge.uy * moveDir;
        let chosenId = candidates[0], bestScore = -Infinity;
        for (const eid of candidates) {
            const e2 = st.network.edges[eid], dir2 = e2.a === nodeId ? 1 : -1;
            const score = ((e2.ux * dir2) * curDx + (e2.uy * dir2) * curDy) * 0.78 + st.rand() * 0.55;
            if (score > bestScore) {
                bestScore = score;
                chosenId = eid;
            }
        }
        const nextEdge = st.network.edges[chosenId], nextDir = nextEdge.a === nodeId ? 1 : -1;
        const finalDir = (remaining >= 0 ? nextDir : -nextDir);
        const entryT = nextDir === 1 ? 0 : 1;
        const pos = vehiclePosOnEdge(nextEdge, entryT, finalDir, v.kind);
        if (!vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy)) {
            v.speed = 0;
            return;
        }
        v.edgeId = chosenId;
        v.dir = finalDir;
        v.t = entryT;
        applyVehiclePose(st, v, pos, true);
        remaining = remaining >= 0 ? overshoot : -overshoot;
    }
}
function updateYieldTimer(v, dt) {
    if (v.speed < 0.18) {
        v.yieldTime += dt;
        if (v.yieldTime > MAX_YIELD_SECONDS)
            startVehicleFadeOut(v);
    }
    else {
        v.yieldTime = Math.max(0, v.yieldTime - dt * 2);
    }
}
function stepVehiclePortal(st, v, dt, scrubStep, baseMax) {
    const portal = v.portal, thresh = -v.length * 0.45;
    const outDist = portalOutDist(v.x, v.y, portal);
    if (v.phase === 'exiting') {
        const { targetSpeed, yielding } = outDist >= -0.06
            ? desiredVehicleSpeed(st, v, baseMax * 0.92)
            : { targetSpeed: baseMax * 0.88, yielding: false };
        v.speed += (targetSpeed - v.speed) * Math.min(1, dt * (targetSpeed < v.speed ? 10.5 : 5.0));
        const stepDist = Math.max(0, v.speed * dt + (!yielding ? Math.max(0, scrubStep) * 1.2 : 0));
        if (stepDist > 1e-4) {
            const nextPT = clamp(v.portalT + stepDist / Math.max(0.35, portal.len), 0, 1);
            const nx = portal.inX + (portal.roadX - portal.inX) * nextPT, ny = portal.inY + (portal.roadY - portal.inY) * nextPT;
            const rawDx = (portal.roadX - portal.inX) / portal.len, rawDy = (portal.roadY - portal.inY) / portal.len;
            const edge = st.network.edges[v.edgeId];
            let ndx = rawDx, ndy = rawDy;
            if (edge && nextPT > 0.72) {
                const k = smoothstep((nextPT - 0.72) / 0.28), bx = rawDx + (edge.ux * v.dir - rawDx) * k, by = rawDy + (edge.uy * v.dir - rawDy) * k;
                const bl = Math.hypot(bx, by);
                if (bl > 0.1) {
                    ndx = bx / bl;
                    ndy = by / bl;
                }
            }
            if (portalOutDist(nx, ny, portal) < thresh || vehicleClearAt(st, v, nx, ny, ndx, ndy, 0.05, 0.08, portal.buildingId)) {
                v.portalT = nextPT;
                v.x = nx;
                v.y = ny;
                v.dx = ndx;
                v.dy = ndy;
                if (v.kind === 'cyclist')
                    v.pedalPhase += stepDist * 10;
            }
            else
                v.speed = 0;
        }
        v.alpha = smoothstep(v.portalT / 0.14);
        updateYieldTimer(v, dt);
        if (v.portalT >= 1) {
            v.phase = 'travel';
            v.portal = null;
            v.alpha = 1;
            const edge = st.network.edges[v.edgeId];
            if (edge) {
                v.dx = edge.ux * v.dir;
                v.dy = edge.uy * v.dir;
            }
        }
        return false;
    }
    const { targetSpeed, yielding } = outDist > 0.08
        ? desiredVehicleSpeed(st, v, baseMax * 0.92, true)
        : { targetSpeed: baseMax * 0.92, yielding: false };
    v.speed += (targetSpeed - v.speed) * Math.min(1, dt * (targetSpeed < v.speed ? 10.5 : 5.0));
    const stepDist = Math.max(0, v.speed * dt + (!yielding ? Math.abs(scrubStep) * 1.2 : 0));
    if (stepDist > 1e-4) {
        const nextPT = clamp(v.portalT + stepDist / Math.max(0.35, portal.len), 0, 1);
        const nx = portal.roadX + (portal.inX - portal.roadX) * nextPT, ny = portal.roadY + (portal.inY - portal.roadY) * nextPT;
        const rawDx = (portal.inX - portal.roadX) / portal.len, rawDy = (portal.inY - portal.roadY) / portal.len;
        const k = smoothstep(Math.min(1, nextPT / 0.28)), bx = v.dx + (rawDx - v.dx) * k, by = v.dy + (rawDy - v.dy) * k;
        const bl = Math.hypot(bx, by), ndx = bl > 0.1 ? bx / bl : rawDx, ndy = bl > 0.1 ? by / bl : rawDy;
        if (portalOutDist(nx, ny, portal) < thresh || vehicleClearAt(st, v, nx, ny, ndx, ndy, 0.05, 0.06, portal.buildingId)) {
            v.portalT = nextPT;
            v.x = nx;
            v.y = ny;
            v.dx = ndx;
            v.dy = ndy;
            if (v.kind === 'cyclist')
                v.pedalPhase += stepDist * 10;
        }
        else
            v.speed = 0;
    }
    v.alpha = v.portalT > 0.86 ? 1 - smoothstep((v.portalT - 0.86) / 0.14) : 1;
    updateYieldTimer(v, dt);
    return v.portalT >= 1;
}
export function stepVehicles(st, dt, scrubStep) {
    for (let i = st.vehicles.length - 1; i >= 0; i--) {
        const v = st.vehicles[i];
        v.age += dt;
        if (v.fadingOut) {
            v.fadeOutElapsed += dt;
            const k = clamp(v.fadeOutElapsed / 0.30, 0, 1);
            v.alpha = v.fadeOutStartAlpha * (1 - smoothstep(k));
            if (k >= 1)
                st.vehicles.splice(i, 1);
            continue;
        }
        const baseMax = v.maxSpeed * st.speedScale;
        if (v.portal && v.phase !== 'travel') {
            if (stepVehiclePortal(st, v, dt, scrubStep, baseMax))
                st.vehicles.splice(i, 1);
            continue;
        }
        if (!v.route && v.age >= v.life - 1.8) {
            enterBuildingForVehicle(st, v);
            continue;
        }
        if (v.age >= v.life) {
            st.vehicles.splice(i, 1);
            continue;
        }
        v.alpha = Math.min(smoothstep(v.age / v.fadeInDur), smoothstep((v.life - v.age) / v.fadeOutDur));
        const { targetSpeed, yielding } = desiredVehicleSpeed(st, v, baseMax);
        v.speed += (targetSpeed - v.speed) * Math.min(1, dt * (targetSpeed < v.speed ? 10.5 : 5.0));
        const signedMove = v.speed * dt + (!yielding ? scrubStep * 1.35 : 0);
        if (Math.abs(signedMove) > 1e-4) {
            advanceVehicle(st, v, signedMove);
            if (v.kind === 'cyclist')
                v.pedalPhase += Math.abs(signedMove) * 10;
        }
        updateYieldTimer(v, dt);
    }
    if (st.scrubSuppressTimer <= 0) {
        st.vehSpawnTimer -= dt;
        if (st.vehSpawnTimer <= 0 && st.vehicles.length < targetVehicleCount(st)) {
            spawnVehicle(st, undefined, false);
            st.vehSpawnTimer = VEH_SPAWN_MIN + st.rand() * (VEH_SPAWN_MAX - VEH_SPAWN_MIN);
        }
    }
}
export function syncVehiclesToNetwork(st, routeByKey) {
    for (const v of st.vehicles) {
        if (v.fadingOut)
            continue;
        const rider = isRiderKind(v.kind);
        if (v.portal && v.phase !== 'travel') {
            if (!st.buildingById.has(v.portal.buildingId) || pointInObstacle(v.x, v.y, st.network.obstacles, v.width * 0.45, v.portal.buildingId)) {
                startVehicleFadeOut(v);
            }
            continue;
        }
        if (pointInObstacle(v.x, v.y, st.network.obstacles, v.width * 0.45)) {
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
                const e = st.network.edges[updated.steps[si].edgeId];
                if (!e?.isRoad || !(rider ? e.riderAllowed : e.carAllowed))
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
        }
        else {
            let bestId = -1, bestDist = 0.9, bestT = v.t;
            for (const e of st.network.edges) {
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
    }
}
