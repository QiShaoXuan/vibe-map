import { AIRCRAFT_MAX_INTERVAL, AIRCRAFT_MIN_INTERVAL, clamp, createRng, smoothstep, } from "./ambient-types.js";
import { buildWalkNetwork } from "./ambient-network.js";
import { targetPedCount, targetVehicleCount } from "./ambient-state.js";
import { spawnPedestrian, stepPedestrians, syncPedestriansToNetwork } from "./ambient-pedestrians.js";
import { spawnVehicle, stepVehicles, syncVehiclesToNetwork } from "./ambient-vehicles.js";
export * from "./ambient-types.js";
export { pointInObstacle, segmentHitsObstacle, buildBuildingPortal, pointHitsVehicle } from "./ambient-spatial.js";
export { buildDependencyRoutes, buildWalkNetwork } from "./ambient-network.js";
export { aircraftGeometry, vehicleGeometry } from "./ambient-geometry.js";
const AIRCRAFT_WEIGHTS = [
    ['glider', 0.36], ['prop', 0.26], ['jet', 0.22], ['airship', 0.16],
];
const AIRCRAFT_SPEC = {
    glider: { speed: [5.0, 6.4], alt: [8.5, 12.5], scale: [1.55, 1.95] },
    prop: { speed: [5.8, 7.2], alt: [9.5, 13.5], scale: [1.75, 2.15] },
    jet: { speed: [8.2, 10.2], alt: [12.0, 17.0], scale: [2.05, 2.45] },
    airship: { speed: [2.8, 3.8], alt: [7.5, 10.5], scale: [2.45, 2.95] },
};
function pickAircraftKind(st) {
    for (let tries = 0; tries < 4; tries++) {
        let r = st.rand();
        for (const [k, w] of AIRCRAFT_WEIGHTS) {
            r -= w;
            if (r <= 0) {
                if (k !== st.lastAircraftKind || tries === 3) {
                    st.lastAircraftKind = k;
                    return k;
                }
                break;
            }
        }
    }
    st.lastAircraftKind = 'glider';
    return 'glider';
}
function spawnAircraftOn(st, forcedKind) {
    const kind = forcedKind ?? pickAircraftKind(st);
    const { minX, maxX, minY, maxY } = st.network.bounds;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const span = Math.max(26, Math.hypot(maxX - minX, maxY - minY)), halfPath = span * 0.82;
    const heading = st.rand() * Math.PI * 2;
    const dx = Math.cos(heading), dy = Math.sin(heading), lateral = (st.rand() - 0.5) * span * 0.38;
    const startX = cx - dy * lateral - dx * halfPath, startY = cy + dx * lateral - dy * halfPath;
    const endX = cx - dy * lateral + dx * halfPath, endY = cy + dx * lateral + dy * halfPath;
    const cfg = AIRCRAFT_SPEC[kind];
    const z = st.network.maxHeight + cfg.alt[0] + st.rand() * (cfg.alt[1] - cfg.alt[0]);
    const craft = {
        id: st.nextId++, kind, startX, startY, endX, endY, dx, dy,
        x: startX, y: startY, z, targetZ: z, totalDist: Math.hypot(endX - startX, endY - startY),
        traveled: 0, speed: cfg.speed[0] + st.rand() * (cfg.speed[1] - cfg.speed[0]),
        scale: cfg.scale[0] + st.rand() * (cfg.scale[1] - cfg.scale[0]),
        age: 0, alpha: 0, trail: [], trailRight: kind === 'jet' ? [] : undefined,
    };
    st.aircraft.push(craft);
    return craft;
}
function stepAircraft(st, dt) {
    const craftScale = st.timelinePlaying ? 2.0 : 1.0;
    for (let i = st.aircraft.length - 1; i >= 0; i--) {
        const c = st.aircraft[i];
        c.age += dt;
        c.traveled += c.speed * craftScale * dt;
        c.z += (c.targetZ - c.z) * Math.min(1, dt * 4);
        const u = clamp(c.traveled / Math.max(1, c.totalDist), 0, 1);
        c.x = c.startX + (c.endX - c.startX) * u;
        c.y = c.startY + (c.endY - c.startY) * u;
        c.alpha = Math.min(smoothstep(u / 0.16), smoothstep((1 - u) / 0.16));
        if (c.kind !== 'airship') {
            const last = c.trail[c.trail.length - 1], rx = -c.dy, ry = c.dx;
            if (c.kind === 'jet' && c.trailRight) {
                const lPt = [c.x - c.dx * 0.32 * c.scale - rx * 0.46 * c.scale, c.y - c.dy * 0.32 * c.scale - ry * 0.46 * c.scale, c.z - 0.05 * c.scale];
                const rPt = [c.x - c.dx * 0.32 * c.scale + rx * 0.46 * c.scale, c.y - c.dy * 0.32 * c.scale + ry * 0.46 * c.scale, c.z - 0.05 * c.scale];
                if (!last || Math.hypot(lPt[0] - last[0], lPt[1] - last[1]) >= 0.65) {
                    c.trail.push(lPt);
                    c.trailRight.push(rPt);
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
            st.aircraft.splice(i, 1);
    }
    if (st.network.obstacles.length || st.network.edges.length) {
        st.aircraftSpawnTimer -= dt;
        if (st.aircraftSpawnTimer <= 0) {
            if (st.aircraft.length < st.maxAircraft)
                spawnAircraftOn(st);
            st.aircraftSpawnTimer = AIRCRAFT_MIN_INTERVAL + st.rand() * (AIRCRAFT_MAX_INTERVAL - AIRCRAFT_MIN_INTERVAL);
        }
    }
}
/** 创建城市动态生态世界（全连通正交路网 + 三层分道防堵车 + 建筑进出 + 飞行器巡航）。 */
export function createAmbientWorld(options = {}) {
    const st = {
        rand: createRng(options.seed ?? 0x51a7c3),
        maxPedestrians: options.maxPedestrians ?? 52,
        maxVehicles: options.maxVehicles ?? 34,
        maxAircraft: options.maxAircraft ?? 2,
        firstAircraftDelay: options.firstAircraftDelay ?? 5.0,
        network: {
            nodes: [], edges: [], plazas: [], obstacles: [], buildings: [], connectors: [], routes: [],
            bounds: { minX: -10, maxX: 10, minY: -10, maxY: 10 }, maxHeight: 6,
        },
        buildingById: new Map(),
        pedestrians: [], vehicles: [], aircraft: [],
        nextId: 1, timelinePlaying: false, speedScale: 1,
        scrubImpulse: 0, scrubSuppressTimer: 0,
        pedSpawnTimer: 0.12, vehSpawnTimer: 0.18,
        aircraftSpawnTimer: options.firstAircraftDelay ?? 5.0,
        lastAircraftKind: null, lastVehicleKind: null,
    };
    function syncCity(plan, buildings, links = []) {
        st.network = buildWalkNetwork(plan, buildings, links);
        st.buildingById = new Map();
        for (const b of st.network.buildings)
            if (b.id)
                st.buildingById.set(b.id, b);
        const routeByKey = new Map(st.network.routes.map(r => [r.from + '->' + r.to, r]));
        syncPedestriansToNetwork(st, routeByKey);
        syncVehiclesToNetwork(st, routeByKey);
        if (!st.pedestrians.length && st.scrubSuppressTimer <= 0) {
            const n = Math.min(targetPedCount(st), Math.max(6, Math.floor(targetPedCount(st) * 0.55)));
            for (let i = 0; i < n; i++)
                spawnPedestrian(st, true);
        }
        if (!st.vehicles.length && st.scrubSuppressTimer <= 0) {
            const n = Math.min(targetVehicleCount(st), Math.max(4, Math.floor(targetVehicleCount(st) * 0.55)));
            for (let i = 0; i < n; i++)
                spawnVehicle(st, undefined, true);
        }
        for (const c of st.aircraft) {
            const safeMin = st.network.maxHeight + 7.5;
            if (c.targetZ < safeMin)
                c.targetZ = safeMin + 1.5;
        }
    }
    function step(rawDtSec) {
        const dt = clamp(rawDtSec, 0, 0.12);
        if (dt <= 0)
            return;
        st.speedScale += ((st.timelinePlaying ? 2.6 : 1.0) - st.speedScale) * Math.min(1, dt * 6);
        if (st.scrubSuppressTimer > 0)
            st.scrubSuppressTimer = Math.max(0, st.scrubSuppressTimer - dt);
        let scrubStep = 0;
        if (Math.abs(st.scrubImpulse) > 1e-4) {
            scrubStep = st.scrubImpulse * Math.min(1, dt * 9.5);
            st.scrubImpulse -= scrubStep;
        }
        stepPedestrians(st, dt, scrubStep);
        stepVehicles(st, dt, scrubStep);
        stepAircraft(st, dt);
    }
    return {
        syncCity,
        step,
        setTimelinePlaying(playing) { st.timelinePlaying = !!playing; },
        onTimelineScrub(deltaFrames) {
            if (!deltaFrames)
                return;
            st.scrubImpulse = clamp(st.scrubImpulse + clamp(deltaFrames, -8, 8) * 0.42, -3.6, 3.6);
            st.scrubSuppressTimer = 0.28;
        },
        spawnAircraft(forcedKind) { return spawnAircraftOn(st, forcedKind); },
        spawnVehicle(forcedKind, prewarm = false) { return spawnVehicle(st, forcedKind, prewarm); },
        spawnPedestrian(prewarm = false, forcedRole) { return spawnPedestrian(st, prewarm, forcedRole); },
        get pedestrians() { return st.pedestrians; },
        get vehicles() { return st.vehicles; },
        get aircraft() { return st.aircraft; },
        get network() { return st.network; },
        reset() {
            st.pedestrians.length = 0;
            st.vehicles.length = 0;
            st.aircraft.length = 0;
            st.scrubImpulse = 0;
            st.scrubSuppressTimer = 0;
            st.aircraftSpawnTimer = st.firstAircraftDelay;
        },
    };
}
