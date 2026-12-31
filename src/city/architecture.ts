// 建筑局部空间几何构造与风格映射：提供 12 种建筑原型基元与统一装配入口。
import type { ArchFamily, FileFact, ThemeMode } from '../shared/types.ts'
import { resolvePalette } from './palette.ts'
import { ARCH_BUILDERS, type ArchDraftCtx } from './architecture-styles.ts'

const styles: Record<ArchFamily, [string, [number, number, number], [number, number, number]]> = {
  glass:   ['玻璃幕墙', [91, 126, 166], [86, 168, 150]],
  bauhaus: ['包豪斯悬挑', [196, 136, 100], [168, 113, 74]],
  cyber:   ['赛博堆叠体', [66, 98, 129], [52, 169, 159]],
  deco:    ['装饰艺术退台塔', [82, 136, 145], [180, 144, 78]],
  pagoda:  ['斗拱木塔', [170, 116, 76], [67, 108, 113]],
  sukiya:  ['数寄屋', [190, 151, 105], [92, 103, 107]],
  helix:   ['螺旋网塔', [76, 158, 132], [54, 138, 116]],
  dome:    ['测地穹顶', [76, 142, 163], [183, 159, 87]],
  future:  ['未来主义', [96, 120, 142], [77, 159, 171]],
  gothic:  ['哥特尖塔', [138, 120, 143], [81, 96, 126]],
  rotunda: ['柱廊圆顶', [194, 168, 128], [176, 142, 92]],
  meru:    ['须弥层塔', [155, 133, 106], [99, 122, 114]],
}
const darkStyles: Record<ArchFamily, [[number, number, number], [number, number, number]]> = {
  glass:   [[110, 151, 191], [102, 196, 192]],
  bauhaus: [[216, 158, 130], [222, 192, 116]],
  cyber:   [[104, 156, 206], [74, 212, 190]],
  deco:    [[118, 184, 196], [222, 192, 116]],
  pagoda:  [[224, 142, 100], [102, 196, 192]],
  sukiya:  [[216, 176, 132], [138, 172, 188]],
  helix:   [[94, 200, 170], [74, 184, 162]],
  dome:    [[102, 184, 212], [222, 192, 116]],
  future:  [[128, 164, 204], [94, 200, 196]],
  gothic:  [[178, 156, 206], [116, 148, 198]],
  rotunda: [[218, 192, 146], [202, 168, 112]],
  meru:    [[196, 170, 134], [122, 166, 158]],
}
const groups: Record<string, string> = {
  glass: 'typescript ts tsx mts cts vue svelte css sass less scss html astro',
  bauhaus: 'javascript js jsx cjs mjs javascriptreact dart',
  cyber: 'rust rs zig',
  deco: 'go golang',
  pagoda: 'java scala groovy clojure',
  sukiya: 'cpp c++ cxx cc hpp hxx hh',
  helix: 'swift kotlin kt kts objc objective-c objective-c++ m mm',
  dome: 'python py pyw pyi ipynb jupyter julia jl r metal wgsl shader',
  future: 'c h cuda cu assembly asm',
  gothic: 'ruby rb php c# csharp cs perl elixir lua',
  meru: 'shell bash zsh sh powershell ps1 dockerfile docker makefile make hcl nix terraform',
}
const byLanguage = new Map(Object.entries(groups).flatMap(([name, list]) => list.split(' ').map(key => [key, name])))
export const family = (language: string): ArchFamily => (byLanguage.get(String(language).toLowerCase().replace(/[ .]/g, '')) || 'rotunda') as ArchFamily
export const styleFor = (language: string): string => styles[family(language)][0]
export function styleColor(language: string, theme: ThemeMode = 'light'): string {
  const k = family(language)
  const rgb = theme === 'dark' ? darkStyles[k][0] : styles[k][1]
  return '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
const mix = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t)
const rgba = (rgb: number[], alpha: number) => 'rgba(' + rgb.map(Math.round).join(',') + ',' + alpha + ')'
const section = [210, 108, 48]
const unit = (x: number) => clamp(x, 0, 1)
const utf8 = new TextEncoder()
const tiersFor = (b: any) => b.tiers ?? clamp(Math.round(b.h / 1.85), 1, 255)

function glassVariant(b: any, tiers: number) {
  if (tiers < 5) return 0
  const path = b.path ?? b.id ?? b.name ?? ''
  let hash = 0x811c9dc5
  for (const byte of utf8.encode(path === '.' ? '' : path)) hash = Math.imul(hash ^ byte, 0x01000193)
  return hash & 3
}

export function morphology({ metrics: m = {}, score = {} }: { metrics?: any; score?: any }) {
  const ind = m.ind ?? score.ind ?? 100
  const quality = clamp(m.ind != null && m.inf != null
    ? Math.min(m.ceiling ?? 100, ind ** .58 * m.inf ** .42) : score.aai ?? 100, 0, 100)
  const flag = !!(m.flags & 1), quiet = quality >= 62 && !flag, risk = 1 - quality / 100, hotspot = m.hotspot ?? 0
  const stress = unit(Math.max(m.knot ?? 0, .7 * (m.propagation ?? 0) + .3 * (m.size ?? 0)))
  const severity = quiet ? 0 : quality < 42 ? unit((stress - .2) / .65) ** 1.3 : .55 * unit((stress - .26) / .66) ** 1.5
  const emphasis = quiet ? 0 : quality < 42 || (flag && quality < 48) ? 1 : .5
  const level = quiet || hotspot <= .45 ? 0 : hotspot > .72 ? 2 : 1
  return {
    independence: unit(ind / 100), scale: .72 + .38 * quality / 100, severity, emphasis, level,
    complexity: !quiet && m.tail >= .28 ? unit(m.tail) : 0,
    bands: !quiet && m.cohesion >= .35 ? 2 + Math.round(2 * unit((m.cohesion - .35) / .55)) : 0,
    lineGain: .75 + .7 * unit((risk - .22) / .68),
    highlight: .68 * unit((.6 * hotspot + .4 * risk - .28) / .67),
  }
}

export function fileOrder(files: FileFact[]) {
  return files.map((file, i) => {
    const lines = Math.max(file.codeLines ?? file.loc ?? 0, Math.fround(Math.min(262144, file.bytes || 0) / 48))
    const weight = Math.fround(Math.fround(file.weight ?? 1) * Math.fround(lines + 25 * (file.edits || 0)))
    return { file, i, weight }
  }).sort((a, b) => b.weight - a.weight || a.i - b.i)
}

interface DraftCore {
  kind: ArchFamily; W: number; D: number; H: number; halfW: number; halfD: number
  detail: number; n: number; cut: number; tiers: number; variant: number
  tower: boolean; small: boolean; selected: boolean; dark: boolean; wire: boolean
  paper: number[]; vellum: number[]; ink: number[]; main: number[]; accent: number[]
  outline: string; hair: string; faint: string; bright: string
  lineWidth: number; slabWidth: number; shape: any
  faces: any[]; lines: any[]
}

function coreBox(s: DraftCore, w: number, d = w, dx = 0, dy = 0, turn = 0) {
  const co = Math.cos(turn), si = Math.sin(turn)
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => [s.W * (dx + (co * x - si * y) / 2), s.D * (dy + (si * x + co * y) / 2)])
}

function coreCircle(s: DraftCore, w: number, k: number, turn = 0) {
  return Array.from({ length: k }, (_, i) => {
    const a = turn + i * Math.PI * 2 / k
    return [Math.cos(a) * s.W * w / 2, Math.sin(a) * s.D * w / 2]
  })
}

function coreRingAt(s: DraftCore, ring: number[][], t: number) {
  return ring.map(([x, y]) => [x, y, t * s.H])
}

function coreFloorAt(s: DraftCore, t: number) {
  return clamp(Math.floor(t * s.n + 1e-10), 0, s.n - 1)
}

function coreRule(s: DraftCore, a: number[], c: number[], stroke = s.hair, width = .52) {
  if (a[2] > c[2]) [a, c] = [c, a]
  if (a[2] > s.cut * s.H) return
  if (c[2] > s.cut * s.H) c = mix(a, c, (s.cut * s.H - a[2]) / (c[2] - a[2]))
  s.lines.push({ p: [a, c], stroke, width })
}

function coreRim(s: DraftCore, r: number[][], stroke = s.outline, width = .76) {
  s.lines.push({ p: [...r, r[0]], stroke, width })
}

function coreOvershootRing(s: DraftCore, r: number[][], frac = .045, stroke = s.faint, width = .4) {
  if (s.detail < 2) return
  const f = Math.min(.06, frac)
  for (let i = 0; i < r.length; i++) {
    const a = r[i], c = r[(i + 1) % r.length], dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2]
    if (Math.hypot(dx, dy, dz) < 1e-4) continue
    coreRule(s,
      [clamp(a[0] - dx * f, -s.halfW, s.halfW), clamp(a[1] - dy * f, -s.halfD, s.halfD), clamp(a[2] - dz * f, 0, s.cut * s.H)],
      [clamp(c[0] + dx * f, -s.halfW, s.halfW), clamp(c[1] + dy * f, -s.halfD, s.halfD), clamp(c[2] + dz * f, 0, s.cut * s.H)],
      stroke, width
    )
  }
}

function coreStairFlight(s: DraftCore, cx: number, cy: number, wf: number, rf: number, zLo: number, zHi: number, steps = 6, axis = 'y') {
  if (!s.detail || zLo >= s.cut) return
  const hw = Math.min(s.halfW * .45, s.W * wf * .5), run = (axis === 'y' ? s.D : s.W) * rf
  const pt = (along: number, side: number, z: number) => {
    const p = axis === 'y' ? [cx + side, cy + along, z * s.H] : [cx + along, cy + side, z * s.H]
    return [clamp(p[0], -s.halfW, s.halfW), clamp(p[1], -s.halfD, s.halfD), clamp(p[2], 0, s.cut * s.H)]
  }
  for (const side of [-hw, hw]) coreRule(s, pt(0, side, zLo), pt(run, side, zHi), s.outline, .64)
  for (let i = 0; i <= steps; i++) {
    const f = i / steps, z = zLo + (zHi - zLo) * f
    if (z > s.cut) break
    coreRule(s, pt(run * f, -hw, z), pt(run * f, hw, z), s.hair, .52)
  }
}

function coreDoubleColumn(s: DraftCore, x: number, y: number, zLo: number, zHi: number, gap = .018) {
  if (!s.detail || zLo >= s.cut) return
  const dx = s.W * gap, dy = s.D * gap * .35
  const x0 = clamp(x - dx, -s.halfW, s.halfW), x1 = clamp(x + dx, -s.halfW, s.halfW)
  const y0 = clamp(y - dy, -s.halfD, s.halfD), y1 = clamp(y + dy, -s.halfD, s.halfD)
  coreRule(s, [x0, y0, zLo * s.H], [x0, y0, zHi * s.H], s.outline, .74)
  coreRule(s, [x1, y1, zLo * s.H], [x1, y1, zHi * s.H], s.outline, .74)
  for (const z of [zLo, zHi]) if (z <= s.cut) coreRule(s, [x0, y0, z * s.H], [x1, y1, z * s.H], s.outline, .62)
}

function corePanel(s: DraftCore, a: number[], bPt: number[], lo: number, hi: number, fill: string) {
  hi = Math.min(hi, s.cut)
  for (let f = coreFloorAt(s, lo); lo < hi - 1e-12 && f < s.n; f++) {
    const z = Math.min((f + 1) / s.n, hi)
    s.faces.push({ p: [[...a, lo * s.H], [...bPt, lo * s.H], [...bPt, z * s.H], [...a, z * s.H]], fill, stroke: s.hair, width: 0, floor: f })
    lo = z
  }
}

function drawCapInset(s: DraftCore, r: number[][], z: number, sliced: boolean, edge: string) {
  const center = [0, 0, z * s.H]
  for (const p of r) { center[0] += p[0] / r.length; center[1] += p[1] / r.length }
  const inside = (shrink: number) => r.map(v => mix(v, center, shrink))
  coreRim(s, inside(.12), sliced ? edge : s.hair, .48)
  if (!sliced) return
  const core = inside(.7)
  coreRim(s, core, edge, .85)
  for (let i = 0; i < r.length; i++) coreRule(s, r[i], core[i], edge, .48)
}

function coreCap(s: DraftCore, r: number[][], z: number, material: number[]) {
  const sliced = s.cut < 1 && z === s.cut, tint = sliced ? section : material
  const edge = sliced ? rgba(section, .95) : s.outline
  const paperRef = !sliced && s.kind === 'bauhaus' ? s.vellum : s.paper
  const ratio = sliced ? .52 : s.dark ? (!sliced && s.kind === 'bauhaus' ? .35 : .32) : (!sliced && s.kind === 'bauhaus' ? .68 : .58)
  const alpha = sliced ? .86 : s.dark ? (s.kind === 'bauhaus' ? .42 : .34) : (s.kind === 'bauhaus' ? .58 : .48)
  s.faces.push({ p: r, fill: rgba(mix(tint, paperRef, ratio), alpha), stroke: edge, width: s.selected ? 1.05 : s.lineWidth, floor: coreFloorAt(s, z - 1e-9) })
  if (sliced || (s.detail && s.kind !== 'bauhaus' && !s.variant)) drawCapInset(s, r, z, sliced, edge)
}

function toneForSpecialMode(s: DraftCore, mode: string, material: number[], light: number, i: number): string | null {
  if (mode === 'glass') {
    const rgb = s.dark ? mix(material, s.paper, i % 2 ? .32 : .14) : mix(material, s.vellum, i % 2 ? .52 : .26)
    return rgba(rgb, s.selected ? .34 : .28)
  }
  if (mode === 'shaft' || mode === 'stucco') {
    const ratio = s.dark ? (i % 2 ? .42 : .26) : (i % 2 ? .44 : .22)
    return rgba(mix(s.vellum, material, ratio), mode === 'shaft' ? .36 : s.selected ? .44 : .38)
  }
  if (mode === 'pod') return rgba(mix(material, s.paper, .46 + light * .18), .48)
  if (mode !== 'rotunda') return null
  const rgb = s.dark ? mix(material, s.paper, .34 + light * .18) : mix(s.vellum, material, .34 - light * .16)
  return rgba(rgb, s.selected ? .54 : .46)
}

function toneForMode(s: DraftCore, mode: string, material: number[], light: number, i: number): string {
  const special = toneForSpecialMode(s, mode, material, light, i)
  if (special) return special
  const shade = (mode === 'band' ? .36 : .52) + light * .20
  const modeAlpha: Record<string, number> = { band: .46, crown: .40, lattice: .22 }
  const alpha = modeAlpha[mode] ?? (s.wire ? .26 : .34)
  return rgba(mix(material, s.paper, s.dark ? shade * .5 : shade), alpha * (s.small ? .78 : s.selected ? 1.12 : 1))
}

function mullionCountFor(s: DraftCore, len: number, mode: string): number {
  if (s.kind === 'glass' && s.detail === 2 && mode === 'wall') return 10
  if (s.kind === 'glass' && s.tower) return [3, 5, 10][s.detail]
  if (!s.detail) return 3
  return clamp(Math.round(len / (s.detail === 2 ? 1.4 : 2.7)), 3, s.detail === 2 ? 12 : 6)
}

function drawWallMullions(s: DraftCore, base: number[][], bottom: number[][], crown: number[][], i: number, j: number, mode: string) {
  const count = mullionCountFor(s, Math.hypot(base[j][0] - base[i][0], base[j][1] - base[i][1]), mode)
  const w = s.detail ? .46 : .35
  for (let k = 1; k < count; k++) coreRule(s, mix(bottom[i], bottom[j], k / count), mix(crown[i], crown[j], k / count), s.hair, w)
}

function coreLiftMullions(s: DraftCore, base: number[][], bottom: number[][], crown: number[][], mode: string, material: number[]) {
  const ec = base.length
  const verticalInk = mode === 'stucco' ? rgba(mix(s.ink, material, .28), .74) : mode === 'facet' || mode === 'shaft' ? s.hair : s.outline
  const needDetail = s.detail > 0 || (s.kind === 'glass' && s.tower)
  for (let i = 0; i < ec; i++) {
    const j = (i + 1) % ec
    if (s.detail || ec <= 4) coreRule(s, bottom[i], crown[i], verticalInk, s.lineWidth)
    if (!needDetail) continue
    if (mode === 'facet') coreRule(s, bottom[i], crown[j], s.hair, .52)
    else if ((mode === 'wall' || mode === 'crown') && ec === 4) drawWallMullions(s, base, bottom, crown, i, j, mode)
  }
}

function pushLiftFloors(s: DraftCore, lo: number, end: number, bottom: number[][], ring: (t: number) => number[][], tones: string[], width: number) {
  const eps = 1e-12, ec = bottom.length
  let r = bottom
  for (let f = coreFloorAt(s, lo); f < s.n; f++) {
    const t = (f + 1) / s.n >= end - eps ? end : (f + 1) / s.n, next = ring(t)
    for (let i = 0; i < ec; i++) { const j = (i + 1) % ec; s.faces.push({ p: [r[i], r[j], next[j], next[i]], fill: tones[i], stroke: s.hair, width, floor: f }) }
    r = next
    if (t >= end) break
  }
  return r
}

function coreLift(s: DraftCore, lo: number, hi: number, base: number[][], top = base, material = s.main, mode = 'wall') {
  const eps = 1e-12
  if (lo >= s.cut - eps || hi <= lo) return
  const end = hi >= s.cut - eps ? s.cut : hi, bottom = coreRingAt(s, base, lo), crown = coreRingAt(s, top, hi), ec = base.length
  const ring = (t: number) => t === hi ? crown : bottom.map((a, i) => mix(a, crown[i], (t - lo) / (hi - lo)))
  const tones = bottom.map(([x, y], i) => {
    const [u, v] = bottom[(i + 1) % ec]
    return toneForMode(s, mode, material, ((v - y) * .8 + (u - x) * .6) / (Math.hypot(u - x, v - y) || 1), i)
  })
  const noStroke = (s.small && s.n === 1) || ['stucco', 'pod', 'glass', 'shaft', 'rotunda'].includes(mode)
  const width = noStroke ? 0 : mode === 'lattice' ? s.slabWidth * .28 : s.slabWidth
  const topRing = pushLiftFloors(s, lo, end, bottom, ring, tones, width)
  if (end === s.cut) coreCap(s, topRing, s.cut, material)
  else if (mode === 'glass') coreRim(s, topRing, s.outline, s.lineWidth)
  else if (s.detail && !['facet', 'lattice', 'stucco', 'rotunda'].includes(mode)) coreRim(s, topRing, s.hair, .45)
  if (mode === 'lattice' || mode === 'rotunda') return
  if (mode === 'stucco' || mode === 'pod') coreRim(s, bottom, s.outline, s.lineWidth)
  coreLiftMullions(s, base, bottom, crown, mode, material)
}

function coreDeck(s: DraftCore, t: number, r: number[][], material = s.main) {
  if (t <= 0 || t >= s.cut) return
  const paint = s.kind === 'bauhaus' ? rgba(mix(material, s.vellum, s.dark ? .35 : .72), s.dark ? .36 : .52) : rgba(mix(material, s.paper, s.dark ? .32 : .62), s.dark ? .30 : .44)
  s.faces.push({ p: coreRingAt(s, r, t), fill: paint, stroke: s.outline, width: s.lineWidth, floor: coreFloorAt(s, t - 1e-9) })
}

function drawBraceFace(s: DraftCore, lower: number[][], upper: number[][], i: number, j: number, count: number, steel: string, truss: boolean) {
  const w1 = s.detail ? .68 : .46, w2 = s.detail ? .62 : .40, c2 = truss ? steel : s.outline
  for (let k = 0; k < count; k++) {
    coreRule(s, mix(lower[i], upper[i], k / count), mix(lower[j], upper[j], (k + 1) / count), steel, w1)
    if (truss || s.detail === 2) coreRule(s, mix(lower[j], upper[j], k / count), mix(lower[i], upper[i], (k + 1) / count), c2, w2)
  }
}

function coreBraces(s: DraftCore, lo: number, hi: number, base: number[][], top: number[][], count: number) {
  const truss = s.kind === 'glass'
  if ((!s.detail && !truss) || lo >= s.cut) return
  const steel = truss ? (s.dark ? 'rgba(102,196,192,.56)' : 'rgba(27,84,86,.62)') : s.bright
  const lower = coreRingAt(s, base, lo), upper = coreRingAt(s, top, hi)
  for (let i = 0; i < base.length; i++) drawBraceFace(s, lower, upper, i, (i + 1) % base.length, count, steel, truss)
}

function coreSunlitFrustum(s: DraftCore, lo: number, hi: number, baseRing: number[][], topRing: number[][], material = s.accent) {
  if (lo >= s.cut || hi <= lo) return
  coreLift(s, lo, hi, baseRing, topRing, material, 'roof')
  if (!s.detail) return
  const a = coreRingAt(s, baseRing, lo), top = coreRingAt(s, topRing, hi)
  for (let i = 0; i < a.length; i++) coreRule(s, a[i], top[i], s.outline, .68)
  if (hi < s.cut) coreRim(s, top, s.bright, .62)
}

function makeDraftCtx(s: DraftCore): ArchDraftCtx {
  return {
    W: s.W, D: s.D, H: s.H, halfW: s.halfW, halfD: s.halfD, detail: s.detail, cut: s.cut, tiers: s.tiers,
    variant: s.variant, tower: s.tower, dark: s.dark, vellum: s.vellum, ink: s.ink, main: s.main, accent: s.accent,
    outline: s.outline, hair: s.hair, faint: s.faint, bright: s.bright, lineWidth: s.lineWidth, shape: s.shape,
    clamp, mix, rgba,
    box: (w, d, dx, dy, turn) => coreBox(s, w, d, dx, dy, turn),
    circle: (w, k, turn) => coreCircle(s, w, k, turn),
    lot: (x, y, w, d) => coreBox(s, w, d, x + w / 2 - .5, .5 - y - d / 2),
    ringAt: (ring, t) => coreRingAt(s, ring, t),
    floorAt: t => coreFloorAt(s, t),
    face: (p, fill, stroke, width, floor) => { s.faces.push({ p, fill, stroke, width, floor }) },
    rule: (a, c, stroke, width) => coreRule(s, a, c, stroke, width),
    rim: (r, stroke, width) => coreRim(s, r, stroke, width),
    overshootRing: (r, frac, stroke, width) => coreOvershootRing(s, r, frac, stroke, width),
    stairFlight: (cx, cy, wf, rf, zLo, zHi, steps, axis) => coreStairFlight(s, cx, cy, wf, rf, zLo, zHi, steps, axis),
    doubleColumn: (x, y, zLo, zHi, gap) => coreDoubleColumn(s, x, y, zLo, zHi, gap),
    sunlitFrustum: (lo, hi, br, tr, mat) => coreSunlitFrustum(s, lo, hi, br, tr, mat),
    panel: (a, bPt, lo, hi, fill) => corePanel(s, a, bPt, lo, hi, fill),
    lift: (lo, hi, base, top, mat, mode) => coreLift(s, lo, hi, base, top, mat, mode),
    deck: (t, r, mat) => coreDeck(s, t, r, mat),
    braces: (lo, hi, base, top, count) => coreBraces(s, lo, hi, base, top, count),
  }
}

function drawBlueprintPad(c: ArchDraftCtx, W: number, D: number, H: number) {
  const pad = c.ringAt(c.box(.96), .008)
  if (c.cut > .008) c.face(pad, c.dark ? 'rgba(19,32,50,.65)' : 'rgba(242,239,233,.66)', c.hair, .46, c.floorAt(.008))
  if (c.detail && c.cut > .015) {
    c.rim(c.ringAt(c.box(.91), .015), c.bright, .54)
    for (const [x, y, z] of pad) {
      c.rule([x - .02 * W, y, z], [x + .02 * W, y, z], c.hair, .42)
      c.rule([x, y - .02 * D, z], [x, y + .02 * D, z], c.hair, .42)
    }
  }
  if (c.detail) for (let i = 0; i < 7; i++) {
    const z = (.002 + .00475 * i) * H, y = (.5 - .019 * i) * D
    c.rule([-.17 * W, y, z], [.17 * W, y, z], c.hair, .42)
  }
}

function drawStressOverlay(c: ArchDraftCtx) {
  if (!c.shape.severity || c.detail === 0) return
  const env = c.box(.92, .92)
  const stressColor = c.dark ? rgba([232, 108, 92], .26 + .32 * c.shape.severity) : rgba([178, 62, 46], .24 + .32 * c.shape.severity)
  const bandCount = clamp(1 + Math.round(c.shape.severity * 3), 1, 4)
  for (let k = 1; k <= bandCount; k++) {
    const lo = (k - .72) / (bandCount + .5), hi = (k - .18) / (bandCount + .5)
    if (lo >= c.cut) break
    const lower = c.ringAt(env, lo), upper = c.ringAt(env, Math.min(hi, c.cut))
    if (c.shape.emphasis >= .8) c.rim(lower, stressColor, .68)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      if ((i + k) % 2 === 0 || c.shape.severity > .55) {
        c.rule(lower[i], upper[j], stressColor, .56)
        if (c.shape.severity > .6) c.rule(lower[j], upper[i], stressColor, .48)
      }
    }
  }
}

function applyLeanShear(faces: any[], lines: any[], lean: number, H: number) {
  const seen = new Set()
  for (const layer of [faces, lines]) for (const { p } of layer) for (const v of p) {
    if (!seen.has(v)) { seen.add(v); v[0] += lean * (v[2] / H - .5) }
  }
}

function createDraftCore(
  b: any, kind: ArchFamily, shape: ReturnType<typeof morphology>, pal: ReturnType<typeof resolvePalette>,
  main: number[], accent: number[], tiers: number, variant: number, W: number, D: number, H: number, faces: any[], lines: any[]
): DraftCore {
  const detail = clamp(b.detail ?? 1, 0, 2), n = Math.max(b.files?.length || 0, 1)
  const cut = b.selected ? clamp(b.cut ?? 1, 0, 1) : 1
  const tower = H / Math.min(W, D) > 2 || n >= 9, small = detail === 0 && !tower && !b.selected
  const pitch = H / (Math.max(W, D) * n) * [13, 42, 112][detail]
  const dark = pal.dark, ink = pal.inkRgb
  return {
    kind, W, D, H, halfW: b.w * .5, halfD: b.d * .5, detail, n, cut, tiers, variant,
    tower, small, selected: !!b.selected, dark, wire: kind === 'glass' || kind === 'helix',
    paper: pal.brightPaperRgb, vellum: pal.vellumRgb, ink, main, accent, shape, faces, lines,
    outline: rgba(mix(main, ink, dark ? .45 : .78), b.selected ? .84 : small ? .58 : .68),
    hair: rgba(mix(main, ink, dark ? .32 : .64), b.selected ? .38 : small ? .20 : .28),
    faint: rgba(mix(main, ink, dark ? .25 : .55), b.selected ? .22 : .14),
    bright: rgba(mix(accent, ink, dark ? .05 : .18), .74),
    lineWidth: (detail === 2 ? .82 : small ? .52 : .62) * Math.min(1.18, shape.lineGain),
    slabWidth: (b.selected ? .36 : [.24, .30, .34][detail]) * clamp(pitch, .10, 1),
  }
}

export function building(b: any) {
  const kind = family(b.language), shape = morphology(b), pal = resolvePalette(b.theme)
  const [style, lightPigment, lightAccent] = styles[kind]
  const [pigment, accent] = pal.dark ? darkStyles[kind] : [lightPigment, lightAccent]
  const main = mix(pigment, pal.inkRgb, (pal.dark ? .08 : .16) * (1 - shape.independence))
  const faces: any[] = [], lines: any[] = [], result = { faces, lines, style }
  const tiers = tiersFor(b), variant = kind === 'glass' ? glassVariant(b, tiers) : 0
  const blueprint = kind === 'bauhaus' || variant !== 0, footprint = blueprint ? .92 : 1
  const W = b.w * footprint, D = b.d * footprint, H = b.h
  if (!(W > 0 && D > 0 && H > 0)) return result
  const core = createDraftCore(b, kind, shape, pal, main, accent, tiers, variant, W, D, H, faces, lines)
  if (!core.cut) { coreCap(core, coreRingAt(core, coreBox(core, .9), 0), 0, main); return result }
  const draftCtx = makeDraftCtx(core)
  if (blueprint) drawBlueprintPad(draftCtx, W, D, H)
  ARCH_BUILDERS[kind](draftCtx)
  drawStressOverlay(draftCtx)
  if (blueprint && shape.severity) applyLeanShear(faces, lines, b.w * .13 * .45 * shape.severity, H)
  return result
}
