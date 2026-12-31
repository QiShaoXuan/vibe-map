// 城市街区与地块两级排布、楼高曲线与跨历史帧稳定定位。
import type { Building, CityPlan, DistrictPlacement, LotPlacement, RoadSegment } from '../shared/types.ts'
import { family } from './architecture.ts'

const ROAD = 3.25
const f32 = Math.fround
const aspects = [1.19, 0.86, 1.11, 0.91, 1.06, 0.97, 1]
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const encoder = new TextEncoder()
const repoPath = (p: string) => (p === '.' ? '' : p)

function seedOf(id: string): number {
  let h = 0x811c9dc5
  for (const byte of encoder.encode(id)) h = Math.imul(h ^ byte, 0x01000193)
  return h >>> 0
}

function rotate(n: number, amount: number): number {
  return ((n << amount) | (n >>> -amount)) >>> 0
}

export function measure(b: any) {
  const files = b.files ?? []
  const n = Math.max(1, files.length)
  let count = 0, bytes = 0, total = 0
  for (const f of files) {
    const kind = f32(f?.weight ?? 1)
    const lines = f?.loc ?? (b.loc || 0) / n
    const size = f?.bytes ?? (b.bytes != null ? b.bytes / n : 46 * lines)
    count = f32(count + kind)
    bytes = f32(bytes + f32(kind * Math.min(262144, size)))
    total += kind * (32 + Math.min(5000, lines ? f?.codeLines ?? lines : size / 46))
  }
  const modules = Math.max(1, b.moduleCount ?? 1)
  count = f32(count / modules)
  bytes = f32(bytes / modules)
  const priority = b.priority ?? f32(f32(2 * Math.sqrt(count)) + f32(Math.sqrt(bytes / 1024)))
  const imports = 1 + 0.48 * Math.log1p(b.fanIn || 0) + 0.22 * Math.log1p(b.fanOut || 0)
  const weight = imports * Math.sqrt(total / modules) * (1 + 0.24 * (b.heat || 0))
  return { count, bytes, priority, weight }
}

function footprint(b: any, tiny: boolean, alone: boolean, metrics: ReturnType<typeof measure>) {
  const { count, bytes, priority } = metrics
  const root = Math.sqrt(Math.max(1, Math.round(count)))
  const size = tiny
    ? alone ? 7.4 : clamp(5.4 + 0.85 * root, 5.6, 8.2)
    : clamp((2.75 + 0.68 * root + 0.42 * Math.log1p(Math.max(512, Math.floor(bytes)) / 16384))
      * (count < 0.5 ? 0.84 : 1), 2.6, 11.4)
  const p = repoPath(b.path ?? b.id)
  const name = b.name ?? p.split('/').at(-1)!
  const seed = (seedOf(p) ^ seedOf(name)) >>> 0
  const aspect = aspects[seed % aspects.length]
  return { id: b.id, path: p, name, priority, w: size * aspect, d: size / aspect }
}

const heightFactors: Record<string, [number, number]> = {
  pagoda: [1.12, 1.96], sukiya: [0.76, 0.62], rotunda: [0.7, 0.97],
  bauhaus: [0.9, 2.1], dome: [0.9, 2.1], meru: [0.9, 2.1],
}

export function heightFor(b: any, peak = 1, tiny = false, weight = measure(b).weight): number {
  const { w, d } = b.w && b.d ? b : footprint(b, tiny, tiny, measure(b))
  const [base, gain] = heightFactors[family(b.language)] ?? [0.9, 3.6]
  const relative = Math.sqrt(weight / Math.max(1, weight, peak))
  return clamp(Math.sqrt(w * d) * (base + gain * relative), 1.65, tiny ? 28 : 40)
}

function compare(x: string | undefined, y: string | undefined): number {
  if (x === y) return 0
  if (x == null || y == null) return x == null ? -1 : 1
  for (let i = 0; i < Math.min(x.length, y.length);) {
    const a = x.codePointAt(i)!, b = y.codePointAt(i)!
    if (a !== b) return a - b
    i += a > 65535 ? 2 : 1
  }
  return x.length - y.length
}

function order(a: any, b: any): number {
  return b.priority - a.priority || compare(a.path, b.path) || compare(a.name, b.name) || compare(a.id, b.id)
}

function measurePackRow(rects: any[], start: number, limit: number, gap: number, square: { w: number; d: number } | false | null) {
  let end = start, width = square ? square.w : -gap, leftWidth = 0
  while (end < rects.length) {
    const step = rects[end].w + gap
    if (end >= 2 && end > start && width + step > limit) break
    width += step
    if ((end - start) % 2 === 0) leftWidth += step
    end++
  }
  return { end, width, leftWidth }
}

function appendRowRoad(
  roads: RoadSegment[], previous: Array<{ street: RoadSegment; junction: number } | undefined>,
  side: number, depth: number, sign: number, rowLeft: number, width: number, junction: number
) {
  const y = sign * depth, last = previous[side]
  let x1 = rowLeft, x2 = rowLeft + width
  if (last) {
    last.street.x1 = Math.min(last.street.x1, last.junction)
    last.street.x2 = Math.max(last.street.x2, last.junction)
    roads.push({ x1: last.junction, y1: last.street.y1, x2: last.junction, y2: y, major: false })
    x1 = Math.min(x1, last.junction); x2 = Math.max(x2, last.junction)
  }
  if (depth === 0 && roads.length) {
    const street = roads[0]
    street.x1 = Math.min(street.x1, x1); street.x2 = Math.max(street.x2, x2)
    previous[side] = { street, junction }
    return
  }
  const street = { x1, y1: y, x2, y2: y, major: depth === 0 }
  roads.push(street); previous[side] = { street, junction }
}

function placePackRowItems(
  rects: any[], start: number, end: number, gap: number, seed: number, sign: number, depth: number,
  leftInit: number, rightInit: number, rowDepthInit: number,
  items: Array<{ rect: any; x: number; y: number }>, include: (x: number, y: number, w: number, d: number) => void
) {
  let left = leftInit, right = rightInit, rowDepth = rowDepthInit
  for (let i = start; i < end; i++) {
    const rect = rects[i], { w, d } = rect
    const jitter = gap * 0.048 * (rotate(seed, -i) % 11), isLeft = (i - start) % 2 === 0
    const x = isLeft ? left - w / 2 : right + w / 2
    if (isLeft) left -= w + gap; else right += w + gap
    const y = sign * (depth + (gap + d) / 2 + jitter)
    rowDepth = Math.max(rowDepth, d + jitter)
    items.push({ rect, x, y }); include(x, y, w, d)
  }
  return rowDepth
}

function pack(rects: any[], gap: number, seed: number, plaza: { w: number; d: number } | false | null) {
  const area = rects.reduce((a, r) => a + (r.w + gap) * (r.d + gap), plaza ? (plaza.w + gap) * (plaza.d + gap) : 0)
  const span = Math.sqrt(area * (1.28 + (seed % 7) * 0.08))
  const items: Array<{ rect: any; x: number; y: number }> = [], depths = [0, 0], roads: RoadSegment[] = []
  const previous: Array<{ street: RoadSegment; junction: number } | undefined> = []
  let squareBounds: LotPlacement | undefined
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity
  const include = (x: number, y: number, w: number, d: number) => {
    xmin = Math.min(xmin, x - w / 2); xmax = Math.max(xmax, x + w / 2)
    ymin = Math.min(ymin, y - d / 2); ymax = Math.max(ymax, y + d / 2)
  }
  for (let start = 0; start < rects.length;) {
    const side = depths[0] <= depths[1] ? 0 : 1, sign = side ? -1 : 1, depth = depths[side]
    const limit = span * (1.1 - 0.34 * (start / rects.length) ** 2), square = start === 0 && plaza
    const { end, width, leftWidth } = measurePackRow(rects, start, limit, gap, square)
    const shift = (rotate(seed, start) % 23 - 11) * 0.009 * width
    const rowLeft = clamp(sign * depth * 0.48 + shift, -0.38 * span, 0.38 * span) - width / 2
    const junction = rowLeft + leftWidth - gap / 2
    let left = junction - gap / 2, right = left + gap, rowDepth = 0
    if (square) {
      squareBounds = { x: right + square.w / 2, y: sign * (gap + square.d) / 2, ...square }
      include(squareBounds.x, squareBounds.y, square.w, square.d)
      right += square.w + gap; rowDepth = square.d
    }
    rowDepth = placePackRowItems(rects, start, end, gap, seed, sign, depth, left, right, rowDepth, items, include)
    if (rects.length > 1) appendRowRoad(roads, previous, side, depth, sign, rowLeft, width, junction)
    depths[side] += rowDepth + gap; start = end
  }
  for (const road of roads) { include(road.x1, road.y1, 0, 0); include(road.x2, road.y2, 0, 0) }
  const cx = (xmin + xmax) / 2, cy = (ymin + ymax) / 2
  for (const road of roads) { road.x1 -= cx; road.x2 -= cx; road.y1 -= cy; road.y2 -= cy }
  for (const item of squareBounds ? [...items, squareBounds] : items) { item.x -= cx; item.y -= cy }
  return { w: xmax - xmin, d: ymax - ymin, items, roads, plaza: squareBounds }
}

function district(id: string, group: Map<string, any>, tiny: boolean, metrics: Map<string, ReturnType<typeof measure>>) {
  const seed = seedOf(id), n = group.size
  const border = tiny ? 2.2 : 1.08
  const gap = tiny ? 2.65 : 1.38 + (seed % 5) * 0.12
  const size = Math.min(7.6, 3.4 + 0.62 * Math.sqrt(n))
  const plaza = n >= 5 && { w: 1.14 * size, d: 0.9 * size }
  const rects = [...group.values()].map(b => footprint(b, tiny, n === 1, metrics.get(b.id)!)).sort(order)
  const { districtLabel, districtPriority } = group.values().next().value
  const priority = districtPriority ?? rects.reduce((sum, rect) => f32(sum + rect.priority), 0)
  const block = pack(rects, gap, seed, plaza)
  if ((seed & 1) === 0) {
    const { w, d } = block
    block.w = d
    block.d = w
    if (block.plaza) {
      const p = block.plaza
      block.plaza = { x: -p.y, y: -p.x, w: p.d, d: p.w }
    }
    for (const road of block.roads) {
      const { x1, y1, x2, y2 } = road
      Object.assign(road, { x1: -y1, y1: -x1, x2: -y2, y2: -x2 })
    }
    for (const item of block.items) {
      const { x, y, rect } = item
      item.x = -y
      item.y = -x
      item.rect = { ...rect, w: rect.d, d: rect.w }
    }
  }
  return {
    id, districtLabel, priority, w: block.w + 2 * border, d: block.d + 2 * border,
    items: block.items, roads: block.roads, plaza: block.plaza,
  }
}

function origin(block: { w: number; d: number }, districts: DistrictPlacement[]): [number, number] {
  if (!districts.length) return [-block.w / 2, -block.d / 2]
  let best = Infinity
  let position: [number, number] = [-block.w / 2, -block.d / 2]
  function scan(x: 'x' | 'y', y: 'x' | 'y', w: 'w' | 'd', d: 'w' | 'd') {
    const starts = new Set([-block[w] / 2])
    const stride = Math.ceil(districts.length / 32)
    for (let i = 0; i < districts.length; i += stride) {
      const r = districts[i]
      starts.add(r[x] - r[w] / 2)
      starts.add(r[x] + r[w] / 2 + ROAD)
      starts.add(r[x] - r[w] / 2 - ROAD - block[w])
    }
    for (const start of starts) {
      let low = block[d] / 2, high = -block[d] / 2
      for (const r of districts) {
        if (start >= r[x] + r[w] / 2 + ROAD ||
            start + block[w] <= r[x] - r[w] / 2 - ROAD) continue
        low = Math.min(low, r[y] - r[d] / 2 - ROAD)
        high = Math.max(high, r[y] + r[d] / 2 + ROAD)
      }
      const offset = high <= -low ? high : low - block[d]
      const cost = (start + block[w] / 2) ** 2 + (offset + block[d] / 2) ** 2
      if (cost < best) {
        best = cost
        position = x === 'x' ? [start, offset] : [offset, start]
      }
    }
  }
  scan('x', 'y', 'w', 'd')
  scan('y', 'x', 'd', 'w')
  return position
}

function districtName(b: Building): string {
  if (b.path != null && b.district != null) return b.district
  const [root, child] = (b.path ?? b.id).split('/')
  return child && b.district === root && ['services', 'apps', 'packages', 'crates'].includes(root)
    ? root + '/' + child : b.district
}

function placeCityDistricts(
  groups: Map<string, Map<string, Building>>, tiny: boolean, projectName: string,
  metrics: Map<string, ReturnType<typeof measure>>, lots: Map<string, LotPlacement>,
  districts: DistrictPlacement[], plazas: LotPlacement[], roads: RoadSegment[]
) {
  const blocks = [...groups].map(([id, group]) => district(id, group, tiny, metrics)).sort(order)
  const tail = blocks.slice(2).sort((a, b) => Math.floor(b.d / 5) - Math.floor(a.d / 5))
  const ordered = blocks.slice(0, 2).concat(tail)
  const size = Math.min(8.5, 4.5 + Math.sqrt(blocks.length))
  const plaza = !tiny && blocks.length >= 2 && { w: 1.16 * size, d: 0.92 * size }
  const seed = seedOf(projectName || [...groups.keys()].sort().join('/'))
  const cityBlock = pack(ordered, ROAD, seed, plaza)
  const [left, top] = origin(cityBlock, districts)
  const addPlaza = (p: LotPlacement | undefined, x: number, y: number) => { if (p) plazas.push({ x: x + p.x, y: y - p.y, w: p.w, d: p.d }) }
  const addRoads = (streets: RoadSegment[], x: number, y: number, main: boolean) => {
    for (const r of streets) roads.push({ x1: x + r.x1, y1: y - r.y1, x2: x + r.x2, y2: y - r.y2, major: main && r.major })
  }
  addPlaza(cityBlock.plaza, left + cityBlock.w / 2, top + cityBlock.d / 2)
  addRoads(cityBlock.roads, left + cityBlock.w / 2, top + cityBlock.d / 2, true)
  const mainDistricts = new Set(blocks.slice(0, 6))
  for (const { rect, x, y } of cityBlock.items) {
    const cx = left + cityBlock.w / 2 + x, cy = top + cityBlock.d / 2 - y
    addPlaza(rect.plaza, cx, cy); addRoads(rect.roads, cx, cy, mainDistricts.has(rect))
    const name = (rect.id === '.' || rect.id === 'src' || rect.id === '') && projectName ? projectName : rect.id.replace(/\/src$/, '').split('/').at(-1)
    districts.push({ name: rect.districtLabel ?? name, x: cx, y: cy, w: rect.w, d: rect.d })
    for (const lot of rect.items) lots.set(lot.rect.id, { x: cx + lot.x, y: cy - lot.y, w: lot.rect.w, d: lot.rect.d })
  }
}

export function layout(buildings: Building[], previous: CityPlan | null = null, projectName = ''): CityPlan {
  const lots = new Map<string, LotPlacement>(previous?.lots)
  const districts: DistrictPlacement[] = previous?.districts.slice() ?? []
  const plazas: LotPlacement[] = previous?.plazas?.slice() ?? []
  const roads: RoadSegment[] = previous?.roads?.slice() ?? []
  const groups = new Map<string, Map<string, Building>>(), metrics = new Map<string, ReturnType<typeof measure>>()
  let peak = 1
  for (const b of buildings) {
    const value = measure(b)
    metrics.set(b.id, value); peak = Math.max(peak, value.weight)
    if (lots.has(b.id)) continue
    const name = repoPath(districtName(b))
    ;(groups.get(name) ?? groups.set(name, new Map()).get(name)!).set(b.id, b)
  }
  const tiny = buildings.length < 4
  if (groups.size) placeCityDistricts(groups, tiny, projectName, metrics, lots, districts, plazas, roads)
  for (const b of buildings) {
    const lot = lots.get(b.id)!
    lots.set(b.id, { ...lot, h: heightFor({ ...b, ...lot }, peak, tiny, metrics.get(b.id)!.weight) })
  }
  return { lots, districts, plazas, roads }
}
