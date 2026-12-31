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
const edgeAllows = (edge, rider) => !!edge?.isRoad && (rider ? edge.riderAllowed : edge.carAllowed);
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
                ;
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
    for (const o of st.vehicles)
        if (!o.fadingOut && o.edgeId === edgeId && o.dir === dir && isRiderKind(o.kind) === riderClass)
            n++;
    return n;
}
function clearOfPedestrians(st, nx, ny, ndx, ndy, hl, hw, pedPad) {
    const range = hl + pedPad + 0.35;
    for (const p of st.pedestrians) {
        if (p.alpha <= 0.02 || isPedHiddenInside(p))
            continue;
        const vx = p.x - nx, vy = p.y - ny;
        if (Math.abs(vx) > range || Math.abs(vy) > range)
            continue;
        if (Math.abs(vx * ndx + vy * ndy) < hl + pedPad && Math.abs(vx * (-ndy) + vy * ndx) < hw + pedPad)
            return false;
    }
    return true;
}
function clearOfOtherVehicles(st, v, nx, ny, ndx, ndy, hl, hw, vehPad) {
    const range = hl + 0.55 + vehPad;
    for (const o of st.vehicles) {
        if (o.id === v.id || isVehicleHiddenInside(o))
            continue;
        const vx = o.x - nx, vy = o.y - ny;
        if (Math.abs(vx) > range || Math.abs(vy) > range)
            continue;
        if (ndx * o.dx + ndy * o.dy < -0.5 && v.phase === 'travel' && o.phase === 'travel')
            continue;
        if (Math.abs(vx * ndx + vy * ndy) < hl + o.length * 0.5 + vehPad && Math.abs(vx * (-ndy) + vy * ndx) < hw + o.width * 0.5 + 0.06)
            return false;
    }
    return true;
}
function vehicleClearAt(st, v, nx, ny, ndx, ndy, pedPad = 0.05, vehPad = 0.08, excludeBuildingId) {
    const hl = v.length * 0.5, hw = v.width * 0.5;
    if (pointInObstacle(nx, ny, st.network.obstacles, excludeBuildingId ? 0 : hw * 0.80, excludeBuildingId))
        return false;
    return clearOfPedestrians(st, nx, ny, ndx, ndy, hl, hw, pedPad) && clearOfOtherVehicles(st, v, nx, ny, ndx, ndy, hl, hw, vehPad);
}
function pedYieldSpeed(st, v, baseMax) {
    const hl = v.length * 0.5, hw = v.width * 0.5, pedLook = hl + 1.05;
    let targetSpeed = baseMax, yielding = false;
    for (const p of st.pedestrians) {
        if (p.alpha <= 0.02 || isPedHiddenInside(p))
            continue;
        const vx = p.x - v.x, vy = p.y - v.y;
        if (Math.abs(vx) > pedLook || Math.abs(vy) > pedLook)
            continue;
        const along = vx * v.dx + vy * v.dy, lateral = Math.abs(vx * (-v.dy) + vy * v.dx);
        if (lateral >= hw + 0.10 || along <= hl * 0.45 || along >= hl + 0.92)
            continue;
        const gap = along - hl;
        if (gap <= 0.24)
            return { targetSpeed: 0, yielding: true };
        targetSpeed = Math.min(targetSpeed, baseMax * clamp((gap - 0.24) / 0.68, 0, 1));
        yielding = true;
    }
    return { targetSpeed, yielding };
}
function pairYieldConstraint(v, o, baseMax, vx, vy, dot) {
    const hl = v.length * 0.5, hw = v.width * 0.5;
    const along = vx * v.dx + vy * v.dy, lateral = Math.abs(vx * (-v.dy) + vy * v.dx);
    if (dot > 0.55) {
        if (isRiderKind(o.kind) !== isRiderKind(v.kind) && lateral >= hw + o.width * 0.5 + 0.04)
            return null;
        if (lateral >= hw + o.width * 0.5 + 0.08 || along <= 0 || along >= hl + o.length * 0.5 + 1.25)
            return null;
        const gap = along - hl - o.length * 0.5;
        if (gap <= 0.30)
            return { speed: 0, yielding: true, stop: true };
        const blend = clamp((gap - 0.30) / 0.95, 0, 1);
        return { speed: Math.max(0, o.speed * 0.95 + (baseMax - o.speed * 0.95) * blend), yielding: o.speed < 0.15 && gap < 0.55, stop: false };
    }
    if (along <= 0 || along >= hl + 0.95 || lateral >= hw + o.length * 0.5 + 0.20)
        return null;
    const oAlong = (v.x - o.x) * o.dx + (v.y - o.y) * o.dy;
    if (oAlong <= -o.length * 0.3 || !(oAlong < along - 0.08 || (Math.abs(oAlong - along) <= 0.08 && o.id < v.id)))
        return null;
    const gap = along - hl;
    return gap <= 0.36 ? { speed: 0, yielding: true, stop: true } : { speed: baseMax * clamp((gap - 0.36) / 0.59, 0, 1), yielding: true, stop: false };
}
function desiredVehicleSpeed(st, v, baseMax, pedsOnly = false) {
    const pedRes = pedYieldSpeed(st, v, baseMax);
    if (pedsOnly || pedRes.targetSpeed === 0)
        return pedRes;
    let targetSpeed = pedRes.targetSpeed, yielding = pedRes.yielding;
    const vehLook = v.length * 0.5 + 1.85;
    for (const o of st.vehicles) {
        if (o.id === v.id || isVehicleHiddenInside(o))
            continue;
        const vx = o.x - v.x, vy = o.y - v.y;
        if (Math.abs(vx) > vehLook || Math.abs(vy) > vehLook)
            continue;
        const dot = v.dx * o.dx + v.dy * o.dy;
        if (dot < -0.5)
            continue;
        const c = pairYieldConstraint(v, o, baseMax, vx, vy, dot);
        if (!c)
            continue;
        if (c.stop)
            return { targetSpeed: 0, yielding: true };
        targetSpeed = Math.min(targetSpeed, c.speed);
        if (c.yielding)
            yielding = true;
    }
    return { targetSpeed, yielding };
}
function makeVehicle(st, kind, edge, dir, t, route, routeStep, prewarm) {
    const cfg = VEHICLE_SPEC[kind], pos = vehiclePosOnEdge(edge, t, dir, kind);
    const portal = !prewarm ? findNearbyBuildingPortal(st, pos.x, pos.y, Math.max(0.50, cfg.length * 0.72), route?.from, 0.34) : null;
    if (portal && st.vehicles.some(o => o.portal?.buildingId === portal.buildingId && o.phase !== 'travel'))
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
function spawnRoutedVehicle(st, kind, rider, prewarm) {
    const eligible = st.network.routes.filter(r => edgeAllows(st.network.edges[r.steps[0]?.edgeId], rider));
    const pool = eligible.length ? eligible : st.network.routes;
    for (let attempt = 0; attempt < 16; attempt++) {
        const route = pickDependencyRoute(st, pool);
        if (!route)
            break;
        const stepIdx = prewarm ? Math.floor(st.rand() * route.steps.length) : route.steps.findIndex(s => edgeAllows(st.network.edges[s.edgeId], rider));
        if (stepIdx < 0)
            continue;
        const s = route.steps[stepIdx], edge = st.network.edges[s.edgeId];
        if (!edgeAllows(edge, rider) || countOnEdgeDir(st, edge.id, s.dir, rider) >= MAX_VEHICLES_PER_EDGE_DIR)
            continue;
        const t = prewarm ? s.startT + (s.endT - s.startT) * st.rand() : s.startT;
        const v = makeVehicle(st, kind, edge, s.dir, t, route, stepIdx, prewarm);
        if (v)
            return v;
    }
    return null;
}
export function spawnVehicle(st, forcedKind, prewarm = false) {
    const kind = forcedKind ?? pickVehicleKind(st), rider = isRiderKind(kind);
    const roadEdges = st.network.edges.filter(e => e.len >= 0.8 && edgeAllows(e, rider));
    if (!roadEdges.length)
        return null;
    if (st.network.routes.length)
        return spawnRoutedVehicle(st, kind, rider, prewarm);
    for (let attempt = 0; attempt < 14; attempt++) {
        const edge = roadEdges[Math.floor(st.rand() * roadEdges.length)], dir = st.rand() < 0.5 ? 1 : -1;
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
        const clear = !pointInObstacle(bx, by, st.network.obstacles, v.width * 0.4);
        v.x = clear ? bx : pos.x;
        v.y = clear ? by : pos.y;
        const ndx = v.dx + (pos.dx - v.dx) * 0.50, ndy = v.dy + (pos.dy - v.dy) * 0.50, dl = Math.hypot(ndx, ndy);
        v.dx = dl > 0.1 ? ndx / dl : pos.dx;
        v.dy = dl > 0.1 ? ndy / dl : pos.dy;
    }
    else {
        v.x = pos.x;
        v.y = pos.y;
        v.dx = pos.dx;
        v.dy = pos.dy;
    }
    v.laneOffset = pos.laneOffset;
}
function stepRoutedVehicleHop(st, v, remaining) {
    const route = v.route, rider = isRiderKind(v.kind);
    const s = route.steps[v.routeStep], edge = s ? st.network.edges[s.edgeId] : undefined;
    if (!s || !edgeAllows(edge, rider)) {
        startVehicleFadeOut(v);
        return 0;
    }
    const forward = remaining >= 0, moveDir = forward ? s.dir : -s.dir;
    const targetT = forward ? s.endT : s.startT, distToTarget = Math.abs(targetT - v.t) * edge.len;
    if (Math.abs(remaining) < distToTarget) {
        const nextT = v.t + (Math.abs(remaining) / edge.len) * moveDir, pos = vehiclePosOnEdge(edge, nextT, s.dir, v.kind);
        if (!vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy)) {
            v.speed = 0;
            return 0;
        }
        v.t = nextT;
        v.dir = s.dir;
        applyVehiclePose(st, v, pos, true);
        return 0;
    }
    const leftover = Math.abs(remaining) - distToTarget, nextStepIdx = v.routeStep + (forward ? 1 : -1);
    if (nextStepIdx < 0 || nextStepIdx >= route.steps.length) {
        const pos = vehiclePosOnEdge(edge, targetT, s.dir, v.kind);
        if (vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy)) {
            v.t = targetT;
            applyVehiclePose(st, v, pos, true);
        }
        enterBuildingForVehicle(st, v, forward ? v.toId : v.fromId);
        return 0;
    }
    const nextS = route.steps[nextStepIdx], nextEdge = st.network.edges[nextS.edgeId];
    if (!edgeAllows(nextEdge, rider)) {
        startVehicleFadeOut(v);
        return 0;
    }
    const entryT = forward ? nextS.startT : nextS.endT, pos = vehiclePosOnEdge(nextEdge, entryT, nextS.dir, v.kind);
    if (!vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy)) {
        v.speed = 0;
        return 0;
    }
    v.routeStep = nextStepIdx;
    v.edgeId = nextS.edgeId;
    v.dir = nextS.dir;
    v.t = entryT;
    applyVehiclePose(st, v, pos, true);
    return forward ? leftover : -leftover;
}
function pickNextFreeEdge(st, edge, nodeId, moveDir, rider) {
    const candidates = (st.network.nodes[nodeId]?.edges ?? []).filter(eid => eid !== edge.id && edgeAllows(st.network.edges[eid], rider));
    if (!candidates.length)
        return -1;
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
    return chosenId;
}
function stepFreeVehicleHop(st, v, remaining) {
    const rider = isRiderKind(v.kind), edge = st.network.edges[v.edgeId];
    if (!edgeAllows(edge, rider)) {
        startVehicleFadeOut(v);
        return 0;
    }
    const moveDir = remaining >= 0 ? v.dir : -v.dir, nextT = v.t + (Math.abs(remaining) / edge.len) * moveDir;
    if (nextT >= 0 && nextT <= 1) {
        const pos = vehiclePosOnEdge(edge, nextT, v.dir, v.kind);
        if (!vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy)) {
            v.speed = 0;
            return 0;
        }
        v.t = nextT;
        applyVehiclePose(st, v, pos, true);
        return 0;
    }
    const hitEnd = nextT > 1, overshoot = hitEnd ? (nextT - 1) * edge.len : -nextT * edge.len, nodeId = hitEnd ? edge.b : edge.a;
    const chosenId = pickNextFreeEdge(st, edge, nodeId, moveDir, rider);
    if (chosenId < 0) {
        v.t = hitEnd ? 1 : 0;
        const pos = vehiclePosOnEdge(edge, v.t, v.dir, v.kind);
        if (vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy))
            applyVehiclePose(st, v, pos, true);
        enterBuildingForVehicle(st, v);
        return 0;
    }
    const nextEdge = st.network.edges[chosenId], nextDir = nextEdge.a === nodeId ? 1 : -1;
    const finalDir = (remaining >= 0 ? nextDir : -nextDir), entryT = nextDir === 1 ? 0 : 1;
    const pos = vehiclePosOnEdge(nextEdge, entryT, finalDir, v.kind);
    if (!vehicleClearAt(st, v, pos.x, pos.y, pos.dx, pos.dy)) {
        v.speed = 0;
        return 0;
    }
    v.edgeId = chosenId;
    v.dir = finalDir;
    v.t = entryT;
    applyVehiclePose(st, v, pos, true);
    return remaining >= 0 ? overshoot : -overshoot;
}
function advanceVehicle(st, v, signedStep) {
    let remaining = signedStep, hops = 0;
    const limit = v.route ? 6 : 4;
    while (Math.abs(remaining) > 1e-5 && hops++ < limit) {
        remaining = v.route ? stepRoutedVehicleHop(st, v, remaining) : stepFreeVehicleHop(st, v, remaining);
    }
}
function updateYieldTimer(v, dt) {
    if (v.speed < 0.18) {
        v.yieldTime += dt;
        if (v.yieldTime > MAX_YIELD_SECONDS)
            startVehicleFadeOut(v);
    }
    else
        v.yieldTime = Math.max(0, v.yieldTime - dt * 2);
}
function blendHeading(ax, ay, bx, by, k) {
    const x = ax + (bx - ax) * k, y = ay + (by - ay) * k, l = Math.hypot(x, y);
    return l > 0.1 ? [x / l, y / l] : [bx, by];
}
function stepVehicleExiting(st, v, dt, scrubStep, baseMax) {
    const portal = v.portal, thresh = -v.length * 0.45;
    const { targetSpeed, yielding } = portalOutDist(v.x, v.y, portal) >= -0.06
        ? desiredVehicleSpeed(st, v, baseMax * 0.92) : { targetSpeed: baseMax * 0.88, yielding: false };
    v.speed += (targetSpeed - v.speed) * Math.min(1, dt * (targetSpeed < v.speed ? 10.5 : 5.0));
    const stepDist = Math.max(0, v.speed * dt + (!yielding ? Math.max(0, scrubStep) * 1.2 : 0));
    if (stepDist > 1e-4) {
        const nextPT = clamp(v.portalT + stepDist / Math.max(0.35, portal.len), 0, 1);
        const nx = portal.inX + (portal.roadX - portal.inX) * nextPT, ny = portal.inY + (portal.roadY - portal.inY) * nextPT;
        const rawDx = (portal.roadX - portal.inX) / portal.len, rawDy = (portal.roadY - portal.inY) / portal.len;
        const edge = st.network.edges[v.edgeId];
        const [ndx, ndy] = edge && nextPT > 0.72 ? blendHeading(rawDx, rawDy, edge.ux * v.dir, edge.uy * v.dir, smoothstep((nextPT - 0.72) / 0.28)) : [rawDx, rawDy];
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
function stepVehicleEntering(st, v, dt, scrubStep, baseMax) {
    const portal = v.portal, thresh = -v.length * 0.45;
    const { targetSpeed, yielding } = portalOutDist(v.x, v.y, portal) > 0.08
        ? desiredVehicleSpeed(st, v, baseMax * 0.92, true) : { targetSpeed: baseMax * 0.92, yielding: false };
    v.speed += (targetSpeed - v.speed) * Math.min(1, dt * (targetSpeed < v.speed ? 10.5 : 5.0));
    const stepDist = Math.max(0, v.speed * dt + (!yielding ? Math.abs(scrubStep) * 1.2 : 0));
    if (stepDist > 1e-4) {
        const nextPT = clamp(v.portalT + stepDist / Math.max(0.35, portal.len), 0, 1);
        const nx = portal.roadX + (portal.inX - portal.roadX) * nextPT, ny = portal.roadY + (portal.inY - portal.roadY) * nextPT;
        const rawDx = (portal.inX - portal.roadX) / portal.len, rawDy = (portal.inY - portal.roadY) / portal.len;
        const [ndx, ndy] = blendHeading(v.dx, v.dy, rawDx, rawDy, smoothstep(Math.min(1, nextPT / 0.28)));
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
function stepSingleVehicle(st, v, dt, scrubStep) {
    v.age += dt;
    if (v.fadingOut) {
        v.fadeOutElapsed += dt;
        const k = clamp(v.fadeOutElapsed / 0.30, 0, 1);
        v.alpha = v.fadeOutStartAlpha * (1 - smoothstep(k));
        return k >= 1;
    }
    const baseMax = v.maxSpeed * st.speedScale;
    if (v.portal && v.phase !== 'travel') {
        return v.phase === 'exiting' ? stepVehicleExiting(st, v, dt, scrubStep, baseMax) : stepVehicleEntering(st, v, dt, scrubStep, baseMax);
    }
    if (!v.route && v.age >= v.life - 1.8) {
        enterBuildingForVehicle(st, v);
        return false;
    }
    if (v.age >= v.life)
        return true;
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
    return false;
}
export function stepVehicles(st, dt, scrubStep) {
    for (let i = st.vehicles.length - 1; i >= 0; i--) {
        if (stepSingleVehicle(st, st.vehicles[i], dt, scrubStep))
            st.vehicles.splice(i, 1);
    }
    if (st.scrubSuppressTimer > 0)
        return;
    st.vehSpawnTimer -= dt;
    if (st.vehSpawnTimer <= 0 && st.vehicles.length < targetVehicleCount(st)) {
        spawnVehicle(st, undefined, false);
        st.vehSpawnTimer = VEH_SPAWN_MIN + st.rand() * (VEH_SPAWN_MAX - VEH_SPAWN_MIN);
    }
}
function projectToClosestEdge(x, y, edges, ids, rider) {
    let bestIdx = -1, bestDist = 0.9, bestT = 0.5, pos = 0;
    for (const eid of ids) {
        const e = edges[eid];
        if (edgeAllows(e, rider)) {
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
function resyncOneVehicle(st, v, routeByKey) {
    const rider = isRiderKind(v.kind);
    if (v.portal && v.phase !== 'travel') {
        if (!st.buildingById.has(v.portal.buildingId) || pointInObstacle(v.x, v.y, st.network.obstacles, v.width * 0.45, v.portal.buildingId))
            startVehicleFadeOut(v);
        return;
    }
    if (pointInObstacle(v.x, v.y, st.network.obstacles, v.width * 0.45)) {
        startVehicleFadeOut(v);
        return;
    }
    if (v.route && v.fromId && v.toId) {
        const updated = routeByKey.get(v.fromId + '->' + v.toId);
        if (!updated) {
            startVehicleFadeOut(v);
            return;
        }
        const { bestIdx, bestT } = projectToClosestEdge(v.x, v.y, st.network.edges, updated.steps.map(s => s.edgeId), rider);
        if (bestIdx < 0)
            startVehicleFadeOut(v);
        else {
            v.route = updated;
            v.routeStep = bestIdx;
            v.edgeId = updated.steps[bestIdx].edgeId;
            v.dir = updated.steps[bestIdx].dir;
            v.t = bestT;
        }
        return;
    }
    const { bestIdx, bestT } = projectToClosestEdge(v.x, v.y, st.network.edges, st.network.edges.map(e => e.id), rider);
    if (bestIdx < 0)
        startVehicleFadeOut(v);
    else {
        v.edgeId = st.network.edges[bestIdx].id;
        v.t = bestT;
    }
}
export function syncVehiclesToNetwork(st, routeByKey) {
    for (const v of st.vehicles)
        if (!v.fadingOut)
            resyncOneVehicle(st, v, routeByKey);
}
