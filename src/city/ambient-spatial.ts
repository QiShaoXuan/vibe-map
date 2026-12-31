// 动态生态空间索引、建筑碰撞检测、建筑出入口构建与 3D 门面半空间裁切。
import {
  clamp,
  type AmbientBuildingInput,
  type BuildingObstacle,
  type BuildingPortal,
  type Point3,
  type Vehicle,
  type VehicleGeometry,
} from './ambient-types.ts'

interface ObstacleGrid {
  cell: number
  cells: Map<number, BuildingObstacle[]>
}

const OBSTACLE_GRID_CACHE = new WeakMap<readonly BuildingObstacle[], ObstacleGrid>()

function gridKey(cx: number, cy: number): number {
  return ((cx + 32768) << 16) | ((cy + 32768) & 0xffff)
}

function getObstacleGrid(obstacles: readonly BuildingObstacle[]): ObstacleGrid | null {
  if (obstacles.length < 24) return null
  let grid = OBSTACLE_GRID_CACHE.get(obstacles)
  if (grid) return grid
  const cell = 8
  const cells = new Map<number, BuildingObstacle[]>()
  for (const o of obstacles) {
    const x0 = Math.floor((o.minX - 0.5) / cell)
    const x1 = Math.floor((o.maxX + 0.5) / cell)
    const y0 = Math.floor((o.minY - 0.5) / cell)
    const y1 = Math.floor((o.maxY + 0.5) / cell)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const k = gridKey(cx, cy)
        let bucket = cells.get(k)
        if (!bucket) { bucket = []; cells.set(k, bucket) }
        bucket.push(o)
      }
    }
  }
  grid = { cell, cells }
  OBSTACLE_GRID_CACHE.set(obstacles, grid)
  return grid
}

function pointHitsList(
  x: number,
  y: number,
  list: readonly BuildingObstacle[],
  pad: number,
  excludeBuildingId?: string
): boolean {
  for (let i = 0; i < list.length; i++) {
    const o = list[i]
    if (excludeBuildingId && o.id === excludeBuildingId) continue
    if (x >= o.minX - pad && x <= o.maxX + pad && y >= o.minY - pad && y <= o.maxY + pad) return true
  }
  return false
}

export function pointInObstacle(
  x: number,
  y: number,
  obstacles: readonly BuildingObstacle[],
  pad = 0,
  excludeBuildingId?: string
): boolean {
  const grid = pad <= 0.5 ? getObstacleGrid(obstacles) : null
  if (!grid) return pointHitsList(x, y, obstacles, pad, excludeBuildingId)
  const bucket = grid.cells.get(gridKey(Math.floor(x / grid.cell), Math.floor(y / grid.cell)))
  return bucket ? pointHitsList(x, y, bucket, pad, excludeBuildingId) : false
}

function segmentHitsSingleObstacle(
  ax: number,
  ay: number,
  dx: number,
  dy: number,
  segMinX: number,
  segMaxX: number,
  segMinY: number,
  segMaxY: number,
  o: BuildingObstacle,
  pad: number
): boolean {
  const minX = o.minX - pad, maxX = o.maxX + pad
  if (segMaxX < minX || segMinX > maxX) return false
  const minY = o.minY - pad, maxY = o.maxY + pad
  if (segMaxY < minY || segMinY > maxY) return false
  let t0 = 0, t1 = 1
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-9) return q >= 0
    const r = q / p
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r }
    else { if (r < t0) return false; if (r < t1) t1 = r }
    return true
  }
  return clip(-dx, ax - minX) && clip(dx, maxX - ax) && clip(-dy, ay - minY) && clip(dy, maxY - ay) && t0 <= t1
}

function segmentHitsList(
  ax: number,
  ay: number,
  dx: number,
  dy: number,
  segMinX: number,
  segMaxX: number,
  segMinY: number,
  segMaxY: number,
  list: readonly BuildingObstacle[],
  pad: number,
  excludeBuildingId?: string
): boolean {
  for (let i = 0; i < list.length; i++) {
    const o = list[i]
    if (excludeBuildingId && o.id === excludeBuildingId) continue
    if (segmentHitsSingleObstacle(ax, ay, dx, dy, segMinX, segMaxX, segMinY, segMaxY, o, pad)) return true
  }
  return false
}

export function segmentHitsObstacle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  obstacles: readonly BuildingObstacle[],
  pad = 0,
  excludeBuildingId?: string
): boolean {
  const dx = bx - ax, dy = by - ay
  const segMinX = ax < bx ? ax : bx, segMaxX = ax > bx ? ax : bx
  const segMinY = ay < by ? ay : by, segMaxY = ay > by ? ay : by
  const grid = pad <= 0.5 ? getObstacleGrid(obstacles) : null
  if (!grid) {
    return segmentHitsList(ax, ay, dx, dy, segMinX, segMaxX, segMinY, segMaxY, obstacles, pad, excludeBuildingId)
  }
  const x0 = Math.floor(segMinX / grid.cell), x1 = Math.floor(segMaxX / grid.cell)
  const y0 = Math.floor(segMinY / grid.cell), y1 = Math.floor(segMaxY / grid.cell)
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      const bucket = grid.cells.get(gridKey(cx, cy))
      if (bucket && segmentHitsList(ax, ay, dx, dy, segMinX, segMaxX, segMinY, segMaxY, bucket, pad, excludeBuildingId)) {
        return true
      }
    }
  }
  return false
}

/** 计算建筑面向道路的出入口通道（室内起止点 -> 建筑门面 -> 道路车道接入点）。 */
export function buildBuildingPortal(
  b: AmbientBuildingInput,
  roadX: number,
  roadY: number,
  inset: number,
  obstacles: readonly BuildingObstacle[],
  lateralShift = 0
): BuildingPortal | null {
  const hw = Math.max(0.25, b.w * 0.5)
  const hd = Math.max(0.25, b.d * 0.5)
  const vx = roadX - b.x, vy = roadY - b.y
  const sideX = Math.abs(vx) / hw >= Math.abs(vy) / hd
  const outX = sideX ? (vx >= 0 ? 1 : -1) : 0
  const outY = sideX ? 0 : (vy >= 0 ? 1 : -1)
  const doorX = sideX
    ? b.x + outX * hw
    : clamp(roadX + (hw >= 0.55 ? -lateralShift * outY : 0), b.x - hw * 0.72, b.x + hw * 0.72)
  const doorY = sideX
    ? clamp(roadY + (hd >= 0.55 ? lateralShift * outX : 0), b.y - hd * 0.72, b.y + hd * 0.72)
    : b.y + outY * hd
  const maxInset = (sideX ? hw : hd) * 0.88
  const bid = b.id ?? `${b.x.toFixed(2)},${b.y.toFixed(2)}`
  const actualInset = clamp(inset, 0.22, Math.max(0.22, maxInset))
  const inX = doorX - outX * actualInset
  const inY = doorY - outY * actualInset
  if (segmentHitsObstacle(doorX + outX * 0.04, doorY + outY * 0.04, roadX, roadY, obstacles, 0.04, b.id)) return null
  const len = Math.hypot(roadX - inX, roadY - inY)
  if (len < 0.30 || len > 7.5) return null
  return { buildingId: bid, bx: b.x, by: b.y, inX, inY, doorX, doorY, roadX, roadY, outX, outY, len }
}

export function portalOutDist(x: number, y: number, portal: BuildingPortal): number {
  return (x - portal.doorX) * portal.outX + (y - portal.doorY) * portal.outY
}

/** 检测点 (px, py) 是否与某辆汽车或骑行者的碰撞包络重叠。 */
export function pointHitsVehicle(px: number, py: number, v: Vehicle, extraPad = 0.08): boolean {
  const vx = px - v.x, vy = py - v.y
  const along = Math.abs(vx * v.dx + vy * v.dy)
  const lateral = Math.abs(vx * (-v.dy) + vy * v.dx)
  return along < v.length * 0.5 + extraPad && lateral < v.width * 0.5 + extraPad
}

function lerpPoint3(a: Point3, b: Point3, t: number): Point3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

function clipPolygonToPortal(pts: readonly Point3[], portal: BuildingPortal): Point3[] {
  const n = pts.length
  if (n < 3) return []
  const out: Point3[] = []
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n]
    const da = portalOutDist(a[0], a[1], portal)
    const db = portalOutDist(b[0], b[1], portal)
    if (da >= 0) out.push(a)
    if ((da >= 0) !== (db >= 0)) {
      const denom = da - db
      out.push(lerpPoint3(a, b, Math.abs(denom) > 1e-9 ? da / denom : 0.5))
    }
  }
  return out.length >= 3 ? out : []
}

function clipPolylineToPortal(pts: readonly Point3[], closed: boolean, portal: BuildingPortal): Point3[][] {
  const n = pts.length
  if (n < 2) return []
  const segCount = closed ? n : n - 1
  const pieces: Point3[][] = []
  let current: Point3[] | null = null
  const pushPt = (p: Point3) => {
    if (!current) { current = [p]; return }
    const last = current[current.length - 1]
    if (Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) > 1e-5) current.push(p)
  }
  const flush = () => {
    if (current && current.length >= 2) pieces.push(current)
    current = null
  }
  for (let i = 0; i < segCount; i++) {
    const a = pts[i], b = pts[(i + 1) % n]
    const da = portalOutDist(a[0], a[1], portal), db = portalOutDist(b[0], b[1], portal)
    if (da >= 0 && db >= 0) { pushPt(a); pushPt(b) }
    else if (da >= 0 && db < 0) { pushPt(a); pushPt(lerpPoint3(a, b, da / (da - db))); flush() }
    else if (da < 0 && db >= 0) { flush(); pushPt(lerpPoint3(a, b, da / (da - db))); pushPt(b) }
    else flush()
  }
  flush()
  return pieces
}

export function clipVehicleGeometryToPortal(geom: VehicleGeometry, portal: BuildingPortal): VehicleGeometry {
  const insideOut = (p: Point3) => portalOutDist(p[0], p[1], portal) >= 0
  const fills: VehicleGeometry['fills'] = []
  for (const f of geom.fills) {
    const clipped = clipPolygonToPortal(f.points, portal)
    if (clipped.length >= 3) fills.push({ points: clipped, shade: f.shade })
  }
  const strokes: VehicleGeometry['strokes'] = []
  for (const st of geom.strokes) {
    for (const pts of clipPolylineToPortal(st.points, !!st.closed, portal)) {
      strokes.push({ points: pts, width: st.width, closed: false, accent: st.accent })
    }
  }
  return {
    fills,
    strokes,
    shadow: clipPolygonToPortal(geom.shadow, portal),
    headlights: geom.headlights.filter(insideOut),
    taillights: geom.taillights.filter(insideOut),
    riderHead: geom.riderHead && insideOut(geom.riderHead) ? geom.riderHead : undefined,
  }
}
