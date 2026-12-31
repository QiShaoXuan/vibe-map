// 4 种建筑制图风 3D 飞行器与 5 种汽车 + 3 种骑行者的局部->世界 3D 几何构造。
import {
  clamp,
  type Aircraft,
  type AircraftGeometry,
  type Point3,
  type Vehicle,
  type VehicleGeometry,
} from './ambient-types.ts'
import { clipVehicleGeometryToPortal } from './ambient-spatial.ts'

type PtFn = (lx: number, ly: number, lz?: number) => Point3
type ShFn = (lx: number, ly: number) => Point3

function gliderParts(pt: PtFn, sh: ShFn, fills: AircraftGeometry['fills'], strokes: AircraftGeometry['strokes']): Point3[] {
  const nose = pt(1.05, 0, 0.02)
  const wingL = pt(-0.78, -0.95, 0.08), wingR = pt(-0.78, 0.95, 0.08)
  const spineL = pt(-0.62, -0.14, 0.03), spineR = pt(-0.62, 0.14, 0.03)
  const keel = pt(-0.56, 0, -0.20)
  fills.push(
    { points: [nose, wingL, spineL], shade: 'top' },
    { points: [nose, spineR, wingR], shade: 'top' },
    { points: [nose, spineL, keel], shade: 'side' },
    { points: [nose, keel, spineR], shade: 'side' },
  )
  strokes.push(
    { points: [nose, wingL, spineL, keel, spineR, wingR, nose], width: 0.95, closed: true },
    { points: [nose, keel], width: 0.72, accent: true },
  )
  return [sh(1.05, 0), sh(-0.78, -0.95), sh(-0.55, 0), sh(-0.78, 0.95)]
}

function propParts(pt: PtFn, sh: ShFn, age: number, fills: AircraftGeometry['fills'], strokes: AircraftGeometry['strokes']): Point3[] {
  const nose = pt(0.95, 0, 0), tail = pt(-0.92, 0, 0.03)
  const wing = [pt(0.28, -1.18, 0.05), pt(0.28, 1.18, 0.05), pt(-0.14, 1.18, 0.05), pt(-0.14, -1.18, 0.05)]
  const body = [nose, pt(0.32, 0.14, 0.02), tail, pt(0.32, -0.14, 0.02)]
  const hTail = [pt(-0.66, -0.42, 0.04), pt(-0.66, 0.42, 0.04), pt(-0.90, 0.36, 0.04), pt(-0.90, -0.36, 0.04)]
  const vFin = [pt(-0.58, 0, 0.04), pt(-0.88, 0, 0.36), pt(-0.94, 0, 0.04)]
  fills.push({ points: wing, shade: 'top' }, { points: body, shade: 'side' }, { points: hTail, shade: 'top' }, { points: vFin, shade: 'accent' })
  const a = age * 22, pr = 0.28
  const p1 = pt(1.02, Math.cos(a) * pr, Math.sin(a) * pr)
  const p2 = pt(1.02, -Math.cos(a) * pr, -Math.sin(a) * pr)
  const p3 = pt(1.02, -Math.sin(a) * pr, Math.cos(a) * pr)
  const p4 = pt(1.02, Math.sin(a) * pr, -Math.cos(a) * pr)
  strokes.push(
    { points: wing, width: 0.9, closed: true },
    { points: body, width: 0.9, closed: true },
    { points: hTail, width: 0.72, closed: true },
    { points: vFin, width: 0.75, closed: true, accent: true },
    { points: [p1, p2], width: 0.7, accent: true },
    { points: [p3, p4], width: 0.55 },
  )
  return [sh(0.95, 0), sh(0.28, -1.18), sh(-0.14, -1.18), sh(-0.92, -0.38), sh(-0.92, 0.38), sh(-0.14, 1.18), sh(0.28, 1.18)]
}

function jetParts(pt: PtFn, sh: ShFn, fills: AircraftGeometry['fills'], strokes: AircraftGeometry['strokes']): Point3[] {
  const nose = pt(1.18, 0, 0), tail = pt(-1.05, 0, 0.04)
  const body = [nose, pt(0.55, 0.13, 0.02), tail, pt(0.55, -0.13, 0.02)]
  const wingL = [pt(0.32, -0.12, 0.01), pt(-0.46, -1.24, 0.05), pt(-0.68, -1.18, 0.05), pt(-0.18, -0.12, 0.01)]
  const wingR = [pt(0.32, 0.12, 0.01), pt(-0.46, 1.24, 0.05), pt(-0.68, 1.18, 0.05), pt(-0.18, 0.12, 0.01)]
  const hTail = [
    pt(-0.74, -0.06, 0.05), pt(-1.04, -0.46, 0.07), pt(-1.12, -0.42, 0.07), pt(-0.96, 0, 0.05),
    pt(-1.12, 0.42, 0.07), pt(-1.04, 0.46, 0.07), pt(-0.74, 0.06, 0.05),
  ]
  const vFin = [pt(-0.66, 0, 0.05), pt(-1.06, 0, 0.44), pt(-1.14, 0, 0.42), pt(-1.02, 0, 0.05)]
  fills.push(
    { points: wingL, shade: 'top' }, { points: wingR, shade: 'top' },
    { points: hTail, shade: 'top' }, { points: body, shade: 'side' }, { points: vFin, shade: 'accent' },
  )
  strokes.push(
    { points: wingL, width: 0.9, closed: true }, { points: wingR, width: 0.9, closed: true },
    { points: body, width: 0.95, closed: true }, { points: hTail, width: 0.72, closed: true },
    { points: vFin, width: 0.8, closed: true, accent: true },
    { points: [pt(0.06, -0.46, -0.06), pt(-0.24, -0.46, -0.06)], width: 1.35, accent: true },
    { points: [pt(0.06, 0.46, -0.06), pt(-0.24, 0.46, -0.06)], width: 1.35, accent: true },
  )
  return [
    sh(1.18, 0), sh(0.32, -0.14), sh(-0.46, -1.24), sh(-0.68, -1.16),
    sh(-1.05, -0.44), sh(-1.05, 0.44), sh(-0.68, 1.16), sh(-0.46, 1.24), sh(0.32, 0.14),
  ]
}

function airshipParts(pt: PtFn, sh: ShFn, fills: AircraftGeometry['fills'], strokes: AircraftGeometry['strokes']): Point3[] {
  const segs = 12, rxHull = 1.05, ryHull = 0.36, rzHull = 0.34
  const topOutline: Point3[] = [], sideProfile: Point3[] = [], shadowHull: Point3[] = []
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2
    topOutline.push(pt(Math.cos(a) * rxHull, Math.sin(a) * ryHull, 0.08))
    sideProfile.push(pt(Math.cos(a) * rxHull, 0, 0.08 + Math.sin(a) * rzHull))
    shadowHull.push(sh(Math.cos(a) * rxHull, Math.sin(a) * ryHull))
  }
  const finTop = [pt(-0.56, 0, 0.32), pt(-1.06, 0, 0.50), pt(-1.04, 0, 0.12)]
  const finL = [pt(-0.62, -0.24, 0.08), pt(-1.04, -0.46, 0.08), pt(-1.02, -0.12, 0.08)]
  const finR = [pt(-0.62, 0.24, 0.08), pt(-1.04, 0.46, 0.08), pt(-1.02, 0.12, 0.08)]
  const gondola = [pt(0.24, -0.09, -0.34), pt(0.24, 0.09, -0.34), pt(-0.28, 0.09, -0.34), pt(-0.28, -0.09, -0.34)]
  fills.push(
    { points: topOutline, shade: 'top' }, { points: sideProfile, shade: 'side' },
    { points: finTop, shade: 'accent' }, { points: finL, shade: 'side' },
    { points: finR, shade: 'side' }, { points: gondola, shade: 'accent' },
  )
  strokes.push(
    { points: topOutline, width: 0.9, closed: true }, { points: sideProfile, width: 0.78, closed: true },
    { points: finTop, width: 0.75, closed: true, accent: true }, { points: finL, width: 0.68, closed: true },
    { points: finR, width: 0.68, closed: true }, { points: gondola, width: 0.78, closed: true, accent: true },
    { points: [pt(0.18, 0, -0.24), pt(0.18, 0, -0.34)], width: 0.55 },
    { points: [pt(-0.22, 0, -0.24), pt(-0.22, 0, -0.34)], width: 0.55 },
  )
  for (const frac of [-0.45, 0, 0.45]) {
    const lx = frac * rxHull, k = Math.sqrt(Math.max(0.05, 1 - frac * frac))
    const rib: Point3[] = []
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI * 2
      rib.push(pt(lx, Math.cos(a) * ryHull * k, 0.08 + Math.sin(a) * rzHull * k))
    }
    strokes.push({ points: rib, width: 0.5, dashed: [2, 2] })
  }
  return shadowHull
}

/** 生成 4 种建筑制图风 3D 飞行器的局部->世界几何与地面投影。 */
export function aircraftGeometry(craft: Aircraft): AircraftGeometry {
  const { x, y, z, dx, dy, scale, kind, age } = craft
  const rx = -dy, ry = dx
  const bank = kind === 'glider' ? Math.sin(age * 1.3) * 0.14 : kind === 'airship' ? Math.sin(age * 0.7) * 0.05 : 0
  const cb = Math.cos(bank), sb = Math.sin(bank)
  const pt: PtFn = (lx, ly, lz = 0) => {
    const by = ly * cb - lz * sb, bz = ly * sb + lz * cb
    return [x + (lx * dx + by * rx) * scale, y + (lx * dy + by * ry) * scale, z + bz * scale]
  }
  const shDx = clamp(z * 0.16, 1.2, 4.2), shDy = clamp(z * 0.14, 1.0, 3.6)
  const sh: ShFn = (lx, ly) => [
    x + shDx + (lx * dx + ly * rx) * scale * 0.88,
    y + shDy + (lx * dy + ly * ry) * scale * 0.88,
    0.04,
  ]
  const fills: AircraftGeometry['fills'] = []
  const strokes: AircraftGeometry['strokes'] = []
  const shadow = kind === 'glider' ? gliderParts(pt, sh, fills, strokes)
    : kind === 'prop' ? propParts(pt, sh, age, fills, strokes)
    : kind === 'jet' ? jetParts(pt, sh, fills, strokes)
    : airshipParts(pt, sh, fills, strokes)
  const trails: Point3[][] = []
  if (craft.trail.length >= 2) trails.push(craft.trail)
  if (craft.trailRight && craft.trailRight.length >= 2) trails.push(craft.trailRight)
  return { fills, strokes, shadow, trails }
}

function pushVehicleBox(
  pt: PtFn,
  x0: number, x1: number, hw: number, z0: number, z1: number,
  topShade: 'top' | 'side' | 'glass' | 'accent',
  sideShade: 'top' | 'side' | 'glass' | 'accent',
  fills: VehicleGeometry['fills'],
  strokes: VehicleGeometry['strokes'],
  strokeWidth = 0.72,
  accentStroke = false
) {
  const top: Point3[] = [pt(x1, -hw, z1), pt(x1, hw, z1), pt(x0, hw, z1), pt(x0, -hw, z1)]
  const sideL: Point3[] = [pt(x1, -hw, z0), pt(x0, -hw, z0), pt(x0, -hw, z1), pt(x1, -hw, z1)]
  const sideR: Point3[] = [pt(x1, hw, z0), pt(x0, hw, z0), pt(x0, hw, z1), pt(x1, hw, z1)]
  const front: Point3[] = [pt(x1, -hw, z0), pt(x1, hw, z0), pt(x1, hw, z1), pt(x1, -hw, z1)]
  const back: Point3[] = [pt(x0, -hw, z0), pt(x0, hw, z0), pt(x0, hw, z1), pt(x0, -hw, z1)]
  fills.push(
    { points: sideL, shade: sideShade }, { points: sideR, shade: sideShade },
    { points: back, shade: sideShade }, { points: front, shade: sideShade }, { points: top, shade: topShade },
  )
  strokes.push(
    { points: top, width: strokeWidth, closed: true, accent: accentStroke },
    { points: front, width: strokeWidth * 0.85, closed: true },
    { points: back, width: strokeWidth * 0.85, closed: true },
    { points: [pt(x1, -hw, z0), pt(x0, -hw, z0)], width: strokeWidth * 0.75 },
    { points: [pt(x1, hw, z0), pt(x0, hw, z0)], width: strokeWidth * 0.75 },
  )
}

function buildCarGeometry(
  kind: Vehicle['kind'], pt: PtFn, hl: number, hw: number,
  fills: VehicleGeometry['fills'], strokes: VehicleGeometry['strokes'], shadow: Point3[]
): VehicleGeometry {
  if (kind === 'sedan') {
    pushVehicleBox(pt, -hl, hl, hw, 0.04, 0.18, 'top', 'side', fills, strokes, 0.75)
    pushVehicleBox(pt, -hl * 0.54, hl * 0.34, hw * 0.84, 0.18, 0.33, 'top', 'glass', fills, strokes, 0.65)
    strokes.push(
      { points: [pt(hl * 0.34, -hw * 0.82, 0.33), pt(hl * 0.56, -hw * 0.90, 0.18)], width: 0.55 },
      { points: [pt(hl * 0.34, hw * 0.82, 0.33), pt(hl * 0.56, hw * 0.90, 0.18)], width: 0.55 },
    )
  } else if (kind === 'hatchback') {
    pushVehicleBox(pt, -hl, hl, hw, 0.04, 0.19, 'top', 'side', fills, strokes, 0.75)
    pushVehicleBox(pt, -hl * 0.86, hl * 0.36, hw * 0.88, 0.19, 0.36, 'accent', 'glass', fills, strokes, 0.66)
    strokes.push(
      { points: [pt(-hl * 0.86, -hw * 0.86, 0.36), pt(-hl * 0.98, -hw * 0.92, 0.19)], width: 0.58 },
      { points: [pt(-hl * 0.86, hw * 0.86, 0.36), pt(-hl * 0.98, hw * 0.92, 0.19)], width: 0.58 },
    )
  } else if (kind === 'coupe') {
    pushVehicleBox(pt, -hl, hl, hw, 0.03, 0.15, 'accent', 'side', fills, strokes, 0.76, true)
    pushVehicleBox(pt, -hl * 0.48, hl * 0.22, hw * 0.78, 0.15, 0.27, 'top', 'glass', fills, strokes, 0.62)
    strokes.push(
      { points: [pt(hl * 0.96, 0, 0.155), pt(-hl * 0.92, 0, 0.155)], width: 0.95, accent: true },
      { points: [pt(-hl * 0.48, -hw * 0.76, 0.27), pt(-hl * 0.88, -hw * 0.86, 0.15)], width: 0.55 },
      { points: [pt(-hl * 0.48, hw * 0.76, 0.27), pt(-hl * 0.88, hw * 0.86, 0.15)], width: 0.55 },
    )
  } else if (kind === 'suv') {
    pushVehicleBox(pt, -hl, hl, hw, 0.07, 0.24, 'top', 'side', fills, strokes, 0.78)
    pushVehicleBox(pt, -hl * 0.92, hl * 0.38, hw * 0.90, 0.24, 0.45, 'top', 'glass', fills, strokes, 0.70)
    strokes.push(
      { points: [pt(-hl * 0.82, -hw * 0.66, 0.47), pt(hl * 0.28, -hw * 0.66, 0.47)], width: 0.85, accent: true },
      { points: [pt(-hl * 0.82, hw * 0.66, 0.47), pt(hl * 0.28, hw * 0.66, 0.47)], width: 0.85, accent: true },
      { points: [pt(-hl * 0.28, -hw * 0.90, 0.24), pt(-hl * 0.28, -hw * 0.90, 0.45)], width: 0.55 },
      { points: [pt(-hl * 0.28, hw * 0.90, 0.24), pt(-hl * 0.28, hw * 0.90, 0.45)], width: 0.55 },
    )
  } else {
    pushVehicleBox(pt, hl * 0.36, hl, hw * 0.92, 0.04, 0.38, 'accent', 'glass', fills, strokes, 0.72, true)
    pushVehicleBox(pt, -hl, hl * 0.30, hw, 0.06, 0.52, 'top', 'side', fills, strokes, 0.78)
    strokes.push(
      { points: [pt(-hl * 0.35, -hw, 0.08), pt(-hl * 0.35, -hw, 0.52)], width: 0.5 },
      { points: [pt(-hl * 0.35, hw, 0.08), pt(-hl * 0.35, hw, 0.52)], width: 0.5 },
    )
  }
  const lightZ = kind === 'coupe' ? 0.11 : kind === 'suv' ? 0.17 : 0.14
  return {
    fills, strokes, shadow,
    headlights: [pt(hl * 1.01, -hw * 0.62, lightZ), pt(hl * 1.01, hw * 0.62, lightZ)],
    taillights: [pt(-hl * 1.01, -hw * 0.64, lightZ), pt(-hl * 1.01, hw * 0.64, lightZ)],
  }
}

function buildRiderGeometry(
  kind: Vehicle['kind'], pt: PtFn, hl: number, hw: number, pedalPhase: number,
  fills: VehicleGeometry['fills'], strokes: VehicleGeometry['strokes'], shadow: Point3[]
): VehicleGeometry {
  if (kind === 'cyclist') {
    const pedal = Math.sin(pedalPhase) * 0.07
    const wheelF = [pt(hl * 0.95, 0, 0.02), pt(hl * 0.68, 0, 0.22), pt(hl * 0.40, 0, 0.02)]
    const wheelR = [pt(-hl * 0.95, 0, 0.02), pt(-hl * 0.68, 0, 0.22), pt(-hl * 0.40, 0, 0.02)]
    fills.push({ points: [pt(hl * 0.42, 0, 0.34), pt(-hl * 0.20, 0, 0.36), pt(0, 0, 0.14)], shade: 'glass' })
    strokes.push(
      { points: wheelF, width: 0.85, closed: true }, { points: wheelR, width: 0.85, closed: true },
      { points: [pt(-hl * 0.68, 0, 0.14), pt(0, 0, 0.14), pt(hl * 0.44, 0, 0.36), pt(-hl * 0.20, 0, 0.36), pt(-hl * 0.68, 0, 0.14)], width: 0.8, accent: true },
      { points: [pt(hl * 0.68, 0, 0.14), pt(hl * 0.42, 0, 0.44)], width: 0.78 },
      { points: [pt(hl * 0.42, -hw * 0.95, 0.44), pt(hl * 0.42, hw * 0.95, 0.44)], width: 0.78 },
      { points: [pt(-hl * 0.14, 0, 0.38), pt(hl * 0.12, 0, 0.68)], width: 1.45, accent: true },
      { points: [pt(hl * 0.10, 0, 0.64), pt(hl * 0.40, -hw * 0.65, 0.44)], width: 0.72 },
      { points: [pt(hl * 0.10, 0, 0.64), pt(hl * 0.40, hw * 0.65, 0.44)], width: 0.72 },
      { points: [pt(-hl * 0.12, -0.03, 0.38), pt(0.02 + pedal, -0.04, 0.16 + Math.abs(pedal))], width: 0.78 },
      { points: [pt(-hl * 0.12, 0.03, 0.38), pt(0.02 - pedal, 0.04, 0.16 + Math.abs(pedal))], width: 0.78 },
    )
    return { fills, strokes, shadow, headlights: [pt(hl * 0.52, 0, 0.38)], taillights: [pt(-hl * 0.88, 0, 0.22)], riderHead: pt(hl * 0.18, 0, 0.79) }
  }
  if (kind === 'moto') {
    pushVehicleBox(pt, -hl * 0.78, hl * 0.72, hw * 0.58, 0.08, 0.28, 'side', 'side', fills, strokes, 0.75)
    fills.push({ points: [pt(hl * 0.42, -hw * 0.55, 0.28), pt(hl * 0.68, 0, 0.44), pt(hl * 0.42, hw * 0.55, 0.28)], shade: 'glass' })
    strokes.push(
      { points: [pt(hl * 0.46, -hw * 0.92, 0.40), pt(hl * 0.46, hw * 0.92, 0.40)], width: 0.85 },
      { points: [pt(-hl * 0.18, 0, 0.30), pt(hl * 0.08, 0, 0.64)], width: 1.65, accent: true },
      { points: [pt(hl * 0.06, 0, 0.60), pt(hl * 0.42, -hw * 0.75, 0.40)], width: 0.76 },
      { points: [pt(hl * 0.06, 0, 0.60), pt(hl * 0.42, hw * 0.75, 0.40)], width: 0.76 },
      { points: [pt(-hl * 0.16, -hw * 0.60, 0.32), pt(0.02, -hw * 0.65, 0.14)], width: 0.8 },
      { points: [pt(-hl * 0.16, hw * 0.60, 0.32), pt(0.02, hw * 0.65, 0.14)], width: 0.8 },
    )
    return { fills, strokes, shadow, headlights: [pt(hl * 0.82, 0, 0.28)], taillights: [pt(-hl * 0.84, 0, 0.24)], riderHead: pt(hl * 0.14, 0, 0.77) }
  }
  pushVehicleBox(pt, -hl * 0.88, hl * 0.76, hw * 0.56, 0.08, 0.26, 'side', 'side', fills, strokes, 0.72)
  pushVehicleBox(pt, -hl * 0.96, -hl * 0.24, hw * 0.86, 0.26, 0.62, 'accent', 'accent', fills, strokes, 0.78, true)
  strokes.push(
    { points: [pt(hl * 0.48, -hw * 0.88, 0.40), pt(hl * 0.48, hw * 0.88, 0.40)], width: 0.82 },
    { points: [pt(hl * 0.02, 0, 0.28), pt(hl * 0.18, 0, 0.63)], width: 1.58 },
    { points: [pt(hl * 0.16, 0, 0.58), pt(hl * 0.46, -hw * 0.72, 0.40)], width: 0.74 },
    { points: [pt(hl * 0.16, 0, 0.58), pt(hl * 0.46, hw * 0.72, 0.40)], width: 0.74 },
  )
  return { fills, strokes, shadow, headlights: [pt(hl * 0.82, 0, 0.27)], taillights: [pt(-hl * 0.98, 0, 0.22)], riderHead: pt(hl * 0.22, 0, 0.76) }
}

/** 生成 5 种汽车与 3 种骑行者的 3D 几何（含建筑门面半空间裁切）。 */
export function vehicleGeometry(v: Vehicle): VehicleGeometry {
  const { x, y, dx, dy, length, width, kind, pedalPhase } = v
  const rx = -dy, ry = dx, hl = length * 0.5, hw = width * 0.5
  const pt: PtFn = (lx, ly, lz = 0) => [x + lx * dx + ly * rx, y + lx * dy + ly * ry, lz]
  const shPt: ShFn = (lx, ly) => [x + 0.05 + lx * dx + ly * rx, y + 0.06 + lx * dy + ly * ry, 0.02]
  const fills: VehicleGeometry['fills'] = []
  const strokes: VehicleGeometry['strokes'] = []
  const shadow: Point3[] = [shPt(hl * 1.04, -hw * 1.08), shPt(hl * 1.04, hw * 1.08), shPt(-hl * 1.04, hw * 1.08), shPt(-hl * 1.04, -hw * 1.08)]
  const geom = (kind === 'cyclist' || kind === 'moto' || kind === 'delivery')
    ? buildRiderGeometry(kind, pt, hl, hw, pedalPhase, fills, strokes, shadow)
    : buildCarGeometry(kind, pt, hl, hw, fills, strokes, shadow)
  if (v.portal && (v.phase === 'exiting' || v.phase === 'entering')) {
    return clipVehicleGeometryToPortal(geom, v.portal)
  }
  return geom
}
