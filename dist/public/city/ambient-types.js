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
export function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}
export function smoothstep(x) {
    const t = clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
}
export function isRiderKind(kind) {
    return kind === 'cyclist' || kind === 'moto' || kind === 'delivery';
}
export function createRng(seed = 0x51a7c3) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}
