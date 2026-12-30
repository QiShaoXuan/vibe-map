// 高架桥、地下四层管道与双股循环红线几何生成器。
import type { Building, ModuleLink } from '../shared/types.ts'

export interface PositionedTower {
  x: number
  y: number
  h: number
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

export function viaduct(a: PositionedTower, b: PositionedTower, index = 0, weight = 1) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.max(.5, Math.hypot(dx, dy))
  const normal: [number, number] = [dy / d, -dx / d]
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2
  const dot = x * normal[0] + y * normal[1]
  const sign = Math.abs(dot) > .25 ? Math.sign(dot) : index % 2 ? -1 : 1
  const alignment = Math.min(1, Math.abs(dx - dy) * Math.SQRT1_2 / d)
  const bend = sign * Math.min(18, d * (.12 + .22 * (1 - alignment)))
  const z = clamp(.56 * Math.min(a.h, b.h), 1.6, 7.6)
  const start: [number, number, number] = [a.x, a.y, Math.min(.9 * a.h, z)]
  const end: [number, number, number] = [b.x, b.y, Math.min(.9 * b.h, z)]
  const control: [number, number, number] = [
    x + normal[0] * bend,
    y + normal[1] * bend,
    Math.max(start[2], end[2]) + clamp(.085 * d + .3 * (index % 3), 1, 8.6),
  ]
  const w = Math.log1p(Math.max(0, weight))
  const halfWidth = clamp(.14 + .035 * w, .14, .36)
  const strokeWidth = clamp(.64 + .14 * w, .64, 1.06)
  const steps = d > 48 ? 14 : 10
  function at(t: number, side = 0): [number, number, number] {
    const p: [number, number, number] = [
      start[0] * (1 - t) ** 2 + 2 * t * (1 - t) * control[0] + t * t * end[0],
      start[1] * (1 - t) ** 2 + 2 * t * (1 - t) * control[1] + t * t * end[1],
      start[2] * (1 - t) ** 2 + 2 * t * (1 - t) * control[2] + t * t * end[2],
    ]
    p[0] += normal[0] * side * halfWidth
    p[1] += normal[1] * side * halfWidth
    return p
  }
  return { start, end, control, normal, steps, halfWidth, strokeWidth, at }
}

// 将双向依赖按模块对合并，依据主方向与跨区阈值划分为高架与地下管道。
export function routes(buildings: Building[], links: ModuleLink[]) {
  const ids = new Map(buildings.map((b, i) => [b.id, i]))
  const pairs = new Map<number, any>()
  const degree = new Uint8Array(buildings.length)
  for (const link of links) {
    let a = ids.get(link.from), b = ids.get(link.to)
    if (a == null || b == null || a === b) continue
    const sign = a < b ? 1 : -1
    if (sign < 0) [a, b] = [b, a]
    const key = a * buildings.length + b
    let pair = pairs.get(key)
    if (!pair) {
      pair = {
        a, b, cross: buildings[a].district !== buildings[b].district,
        weight: 0, secondary: 0, net: 0, edges: [], strong: false,
      }
      pairs.set(key, pair)
    }
    const fallback = link.weight / Math.max(1, link.edges.length)
    for (const e of link.edges) {
      const w = e.routeWeight ?? fallback
      pair.weight += w
      pair.net += sign * w
      if (e.secondary) pair.secondary += w
      pair.strong ||= e.strong ?? ((e.kind ?? 0) >= 2)
      pair.edges.push(e)
    }
  }
  const bridges: any[] = [], conduits: any[] = []
  const maxBridges = 24 + Math.min(32, Math.floor(buildings.length / 4))
  const maxGround = 32 + Math.min(40, Math.floor(buildings.length / 3))
  const ordered = Array.from(pairs.values(), p => {
    const [from, to] = p.net < 0 ? [p.b, p.a] : [p.a, p.b]
    const primary = p.weight - p.secondary
    const elevated = (p.cross && (p.strong || primary >= p.secondary)) || primary > 2 * p.secondary
    return { ...p, elevated, strong: p.strong || p.weight > 3, from: buildings[from].id, to: buildings[to].id }
  }).sort((a, b) =>
    Number(b.cross) - Number(a.cross) || Number(b.strong) - Number(a.strong) ||
    b.weight - a.weight || (ids.get(a.from)! - ids.get(b.from)!) || (ids.get(a.to)! - ids.get(b.to)!)
  )
  for (const pair of ordered) {
    const { a, b, elevated } = pair
    if (elevated && bridges.length < maxBridges && degree[a] < 4 && degree[b] < 4) {
      degree[a]++; degree[b]++
      bridges.push({ ...pair, index: bridges.length })
    } else if (conduits.length < maxGround) conduits.push({ ...pair, index: conduits.length })
  }
  return { bridges, conduits }
}

export function conduit(a: PositionedTower, b: PositionedTower, index = 0, weight = 1) {
  const dx = b.x - a.x, dy = b.y - a.y
  const bend = clamp(.17 * Math.min(Math.abs(dx), Math.abs(dy)), .25, 3.2)
  const x = dx < 0 ? -bend : bend, y = dy < 0 ? -bend : bend
  const z = -(1.8 + .65 * (index % 4))
  const elbow: Array<[number, number, number]> = index % 2
    ? [[a.x, b.y - y, z], [a.x + x, b.y, z]]
    : [[b.x - x, a.y, z], [b.x, a.y + y, z]]
  const points: Array<[number, number, number]> = [
    [a.x, a.y, 0], [a.x, a.y, z], ...elbow, [b.x, b.y, z], [b.x, b.y, 0],
  ]
  const strokeWidth = clamp(.6 + .14 * Math.log1p(Math.max(0, weight)), .6, .98)
  return { points, strokeWidth }
}

export function cycleKnot(a: PositionedTower, b: PositionedTower, index: number, weight: number, severity: number) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.max(.6, Math.hypot(dx, dy))
  const rise = clamp(2.6 + .17 * d + .55 * (index % 3), 2.6, 12.2)
  const radius = clamp(.015 * (d + Math.log1p(weight)) + .06 * severity, .14, .34)
  const width = clamp(1.2 + .32 * severity, 1.18, 1.52)
  const start = Math.max(1.4, .72 * a.h), end = Math.max(1.6, .84 * b.h)
  const control = Math.max(a.h, b.h) + rise
  function strand(side: number): Array<[number, number, number]> {
    return Array.from({ length: 37 }, (_, i) => {
      const t = i / 36, u = 1 - t
      const r = i === 36 ? 0 : side * radius * Math.max(0, Math.sin(Math.PI * t)) ** .85
      const shift = r * Math.sin(4 * Math.PI * t)
      return [
        a.x + t * dx - dy / d * shift,
        a.y + t * dy + dx / d * shift,
        u * u * start + 2 * t * u * control + t * t * end + .52 * r * Math.cos(4 * Math.PI * t),
      ]
    })
  }
  return { left: strand(-1), right: strand(1), width }
}
