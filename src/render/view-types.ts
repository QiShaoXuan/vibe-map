// 视口渲染共享表面契约与基础几何辅助。

export interface RenderSurface {
  ctx: any
  W: number
  H: number
  dpr: number
  s: number
  angle: number
  tilt: number
  cosA: number
  sinA: number
  sinT: number
  cosT: number
  svg: string[] | null
  pal: () => any
  project: (pt: number[]) => number[]
  viewDepth: (pt: number[]) => number
  depth: (b: { x: number; y: number }) => number
  setDash: (dash: number[]) => void
  resetDash: () => void
  makeLayer: () => { canvas: any; ctx: any } | null
  prepLayer: (layerObj: { canvas: any; ctx: any }, w: number, h: number, scale: number) => void
  path: (ps: any, fill?: any, stroke?: any, width?: number, dash?: number[], closed?: boolean, curve?: boolean) => void
  circle2d: (x: number, y: number, r: number, fill?: any, stroke?: any, width?: number, dash?: number[]) => void
  label: (t: any, x: number, y: number, color?: any, size?: number, strong?: number, align?: any, bg?: any) => void
  badge: (text: any, x: number, y: number, color: any, strong?: number, right?: boolean) => void
}

export const clamp = (x: number, l: number, h: number) => Math.min(h, Math.max(l, x))
export const escapeSvg = (s: any) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export const corner = (b: any, padding = 0, z = 0) =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.x + i * (b.w / 2 + padding), b.y + j * (b.d / 2 + padding), z])
export const len = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1])

export function contains(x: number, y: number, poly: number[][]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [u, v] = poly[i], [m, n] = poly[j]
    if ((v > y) !== (n > y) && x < (m - u) * (y - v) / (n - v) + u) inside = !inside
  }
  return inside
}

export function isoRing(rt: RenderSurface, bx: number, by: number, z: number, rx: number, ry = rx, steps = 24) {
  return Array.from({ length: steps }, (_, i) => {
    const a = i * Math.PI * 2 / steps
    return rt.project([bx + rx * Math.cos(a), by + ry * Math.sin(a), z])
  })
}

export function street(rt: RenderSurface, b: any, pad: number, color: any, line: any, width = .7, dash: number[] = []) {
  rt.path(corner(b, pad).map(rt.project), color, line, width, dash, true)
}

export function diamond(rt: RenderSurface, x: number, y: number, r: number, color: any) {
  rt.path([[x - r, y], [x, y - r], [x + r, y], [x, y + r]], color)
}

export function tone(rt: RenderSurface, b: any) {
  const p = rt.pal()
  return ['A', 'S'].includes(b.score.grade) ? p.selectGood : p.selectWarn
}
