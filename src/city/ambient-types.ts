// 城市动态生态共享类型、常量与轻量数学工具。
import type { CityPlan, RoadSegment } from '../shared/types.ts'

export type Point3 = [number, number, number]
export type AircraftKind = 'glider' | 'prop' | 'jet' | 'airship'
export type CarKind = 'sedan' | 'hatchback' | 'coupe' | 'suv' | 'truck'
export type RiderKind = 'cyclist' | 'moto' | 'delivery'
export type VehicleKind = CarKind | RiderKind
export type PedestrianRole = 'wanderer' | 'porter'
export type CommuterPhase = 'exiting' | 'travel' | 'entering'

export interface BuildingPortal {
  buildingId: string
  bx: number
  by: number
  inX: number
  inY: number
  doorX: number
  doorY: number
  roadX: number
  roadY: number
  outX: number
  outY: number
  len: number
}

export interface BuildingObstacle {
  id?: string
  x: number
  y: number
  minX: number
  maxX: number
  minY: number
  maxY: number
  h: number
}

export interface WalkNode {
  id: number
  x: number
  y: number
  edges: number[]
}

export interface WalkEdge {
  id: number
  a: number
  b: number
  ax: number
  ay: number
  bx: number
  by: number
  ux: number
  uy: number
  nx: number
  ny: number
  len: number
  major: boolean
  isRoad: boolean
  carAllowed: boolean
  riderAllowed: boolean
  carLaneOffset: number
  riderLaneOffset: number
  maxOffset: number
}

export interface PlazaRing {
  cx: number
  cy: number
  radius: number
  validAngles: number[]
}

export interface RouteStep {
  edgeId: number
  dir: 1 | -1
  startT: number
  endT: number
}

export interface DependencyRoute {
  from: string
  to: string
  weight: number
  steps: RouteStep[]
  totalLen: number
  startX: number
  startY: number
  endX: number
  endY: number
}

export interface WalkNetwork {
  nodes: WalkNode[]
  edges: WalkEdge[]
  plazas: PlazaRing[]
  obstacles: BuildingObstacle[]
  buildings: AmbientBuildingInput[]
  connectors: RoadSegment[]
  routes: DependencyRoute[]
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
  maxHeight: number
}

export interface Pedestrian {
  id: number
  role: PedestrianRole
  mode: 'road' | 'plaza'
  phase: CommuterPhase
  portal: BuildingPortal | null
  portalT: number
  edgeId: number
  dir: 1 | -1
  t: number
  laneOffset: number
  route: DependencyRoute | null
  routeStep: number
  fromId?: string
  toId?: string
  plazaIndex: number
  angle: number
  radius: number
  angularDir: 1 | -1
  x: number
  y: number
  dx: number
  dy: number
  speed: number
  stride: number
  age: number
  life: number
  fadeInDur: number
  fadeOutDur: number
  fadingOut: boolean
  fadeOutElapsed: number
  fadeOutStartAlpha: number
  pauseLeft: number
  alpha: number
  variant: 0 | 1 | 2
}

export interface Vehicle {
  id: number
  kind: VehicleKind
  phase: CommuterPhase
  portal: BuildingPortal | null
  portalT: number
  edgeId: number
  dir: 1 | -1
  t: number
  laneOffset: number
  route: DependencyRoute | null
  routeStep: number
  fromId?: string
  toId?: string
  x: number
  y: number
  dx: number
  dy: number
  length: number
  width: number
  maxSpeed: number
  speed: number
  pedalPhase: number
  age: number
  life: number
  fadeInDur: number
  fadeOutDur: number
  fadingOut: boolean
  fadeOutElapsed: number
  fadeOutStartAlpha: number
  yieldTime: number
  alpha: number
  variant: 0 | 1 | 2
}

export interface Aircraft {
  id: number
  kind: AircraftKind
  startX: number
  startY: number
  endX: number
  endY: number
  dx: number
  dy: number
  x: number
  y: number
  z: number
  targetZ: number
  totalDist: number
  traveled: number
  speed: number
  scale: number
  age: number
  alpha: number
  trail: Point3[]
  trailRight?: Point3[]
}

export interface AircraftGeometry {
  fills: Array<{ points: Point3[]; shade: 'top' | 'side' | 'accent' }>
  strokes: Array<{ points: Point3[]; width: number; dashed?: number[]; closed?: boolean; accent?: boolean }>
  shadow: Point3[]
  trails: Point3[][]
}

export interface VehicleGeometry {
  fills: Array<{ points: Point3[]; shade: 'top' | 'side' | 'glass' | 'accent' }>
  strokes: Array<{ points: Point3[]; width: number; closed?: boolean; accent?: boolean }>
  shadow: Point3[]
  headlights: Point3[]
  taillights: Point3[]
  riderHead?: Point3
}

export interface AmbientBuildingInput {
  id?: string
  x: number
  y: number
  w: number
  d: number
  h?: number
}

export interface AmbientLinkInput {
  from: string
  to: string
  weight?: number
}

export interface AmbientWorldOptions {
  seed?: number
  maxPedestrians?: number
  maxVehicles?: number
  maxAircraft?: number
  firstAircraftDelay?: number
}

export type AmbientCityPlan = CityPlan

export const BUILDING_CLEARANCE = 0.28
export const AIRCRAFT_KINDS: readonly AircraftKind[] = ['glider', 'prop', 'jet', 'airship']
export const CAR_KINDS: readonly CarKind[] = ['sedan', 'hatchback', 'coupe', 'suv', 'truck']
export const RIDER_KINDS: readonly RiderKind[] = ['cyclist', 'moto', 'delivery']
export const VEHICLE_KINDS: readonly VehicleKind[] = [...CAR_KINDS, ...RIDER_KINDS]
export const AIRCRAFT_MIN_INTERVAL = 15
export const AIRCRAFT_MAX_INTERVAL = 33
export const PED_SPAWN_MIN = 0.16
export const PED_SPAWN_MAX = 0.52
export const VEH_SPAWN_MIN = 0.28
export const VEH_SPAWN_MAX = 0.78
export const MAX_VEHICLES_PER_EDGE_DIR = 2
export const MAX_YIELD_SECONDS = 1.8

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

export function smoothstep(x: number): number {
  const t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}

export function isRiderKind(kind: VehicleKind): boolean {
  return kind === 'cyclist' || kind === 'moto' || kind === 'delivery'
}

export function createRng(seed = 0x51a7c3): () => number {
  let s = (seed >>> 0) || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}
