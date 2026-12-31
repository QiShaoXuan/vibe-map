// 动态生态世界共享状态对象与通用出入口/依赖路径辅助函数。
import { clamp, } from "./ambient-types.js";
import { buildBuildingPortal, pointHitsVehicle, portalOutDist } from "./ambient-spatial.js";
export function isVehicleHiddenInside(v) {
    return !!v.portal && v.phase !== 'travel' && portalOutDist(v.x, v.y, v.portal) < -v.length * 0.45;
}
export function isPedHiddenInside(p) {
    return !!p.portal && p.phase !== 'travel' && portalOutDist(p.x, p.y, p.portal) < -0.04;
}
export function pickDependencyRoute(st, list = st.network.routes) {
    if (!list.length)
        return null;
    let totalW = 0;
    for (const r of list)
        totalW += Math.sqrt(r.weight);
    let pick = st.rand() * totalW;
    for (const r of list) {
        pick -= Math.sqrt(r.weight);
        if (pick <= 0)
            return r;
    }
    return list[0];
}
export function findNearbyBuildingPortal(st, roadX, roadY, inset, preferredId, lateralShift = 0) {
    if (preferredId) {
        const pref = st.buildingById.get(preferredId);
        if (pref && Math.hypot(pref.x - roadX, pref.y - roadY) <= 6.5) {
            const portal = buildBuildingPortal(pref, roadX, roadY, inset, st.network.obstacles, lateralShift);
            if (portal)
                return portal;
        }
    }
    let best = null, bestDist = 5.5;
    for (const b of st.network.buildings) {
        const d = Math.hypot(b.x - roadX, b.y - roadY);
        if (d >= bestDist)
            continue;
        const portal = buildBuildingPortal(b, roadX, roadY, inset, st.network.obstacles, lateralShift);
        if (portal) {
            bestDist = d;
            best = portal;
        }
    }
    return best;
}
export function pedBlockedByVehicleBody(st, px, py) {
    for (let i = 0; i < st.vehicles.length; i++) {
        const v = st.vehicles[i];
        if (v.alpha <= 0.02 || isVehicleHiddenInside(v))
            continue;
        if (Math.abs(px - v.x) > 0.75 || Math.abs(py - v.y) > 0.75)
            continue;
        if (pointHitsVehicle(px, py, v, 0.05))
            return true;
    }
    return false;
}
export function targetPedCount(st) {
    const { routes, edges, plazas } = st.network;
    if (routes.length)
        return clamp(Math.round(routes.length * 0.9 + edges.length * 0.45), 10, st.maxPedestrians);
    if (!edges.length && !plazas.length)
        return 0;
    return clamp(Math.round(edges.length * 0.84 + plazas.length * 4), Math.min(10, edges.length * 2 + plazas.length * 2), st.maxPedestrians);
}
export function targetVehicleCount(st) {
    const roadCount = st.network.edges.filter(e => e.isRoad && (e.carAllowed || e.riderAllowed) && e.len >= 0.8).length;
    if (!roadCount)
        return 0;
    if (st.network.routes.length)
        return clamp(Math.round(st.network.routes.length * 0.65 + roadCount * 0.25), Math.min(6, roadCount * 2), st.maxVehicles);
    return clamp(Math.round(roadCount * 0.48), Math.min(4, roadCount), st.maxVehicles);
}
