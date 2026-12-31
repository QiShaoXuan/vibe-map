// 12 种建筑制图原型的独立构造器（每类原型拆为独立函数，降低单函数认知复杂度）。
import type { ArchFamily } from '../shared/types.ts'

export interface ArchDraftCtx {
  W: number
  D: number
  H: number
  halfW: number
  halfD: number
  detail: number
  cut: number
  tiers: number
  variant: number
  tower: boolean
  dark: boolean
  vellum: number[]
  ink: number[]
  main: number[]
  accent: number[]
  outline: string
  hair: string
  faint: string
  bright: string
  lineWidth: number
  shape: { bands: number; severity: number; emphasis: number }
  clamp: (x: number, lo: number, hi: number) => number
  mix: (a: number[], b: number[], t: number) => number[]
  rgba: (rgb: number[], alpha: number) => string
  box: (w: number, d?: number, dx?: number, dy?: number, turn?: number) => number[][]
  circle: (w: number, k: number, turn?: number) => number[][]
  lot: (x: number, y: number, w: number, d: number) => number[][]
  ringAt: (ring: number[][], t: number) => number[][]
  floorAt: (t: number) => number
  face: (p: number[][], fill: string, stroke: string, width: number, floor: number) => void
  rule: (a: number[], c: number[], stroke?: string, width?: number) => void
  rim: (r: number[][], stroke?: string, width?: number) => void
  overshootRing: (r: number[][], frac?: number, stroke?: string, width?: number) => void
  stairFlight: (cx: number, cy: number, wf: number, rf: number, zLo: number, zHi: number, steps?: number, axis?: string) => void
  doubleColumn: (x: number, y: number, zLo: number, zHi: number, gap?: number) => void
  sunlitFrustum: (lo: number, hi: number, baseRing: number[][], topRing: number[][], material?: number[]) => void
  panel: (a: number[], b: number[], lo: number, hi: number, fill: string) => void
  lift: (lo: number, hi: number, base: number[][], top?: number[][], material?: number[], mode?: string) => void
  deck: (t: number, r: number[][], material?: number[]) => void
  braces: (lo: number, hi: number, base: number[][], top: number[][], count: number) => void
}

const glassSections = [
  null,
  [[.06, .30, .58], [.38, .42, .42], [.83, .30, .35], [1, .18, .28]],
  [[.04, .49, .46], [.30, .49, .46], [.78, .26, .38], [1, .26, .38]],
  [[.045, .29, .43], [.37, .29, .43], [.65, .38, .32], [.94, .37, .32]],
]

function drawGlassSectionTier(c: ArchDraftCtx, i: number, lo: number, base: number[][], hi: number, top: number[][], divisions: number) {
  const { detail, cut, variant, dark, vellum, ink, main, accent, outline, hair, faint, lineWidth } = c
  const glass = i === 1 ? main : accent
  c.lift(lo, hi, base, top, glass, 'glass')
  const lower = c.ringAt(base, lo), upper = c.ringAt(top, hi)
  if (!i) c.rim(lower, outline, lineWidth)
  if (hi < cut) {
    c.face(upper, c.rgba(c.mix(glass, vellum, dark ? .25 : .58), dark ? .26 : .42), hair, 0, c.floorAt(hi - 1e-9))
    c.overshootRing(upper, .04, faint, .38)
  }
  if (variant === 1) c.braces(lo, hi, base, top, 1)
  for (let k = 1; k < divisions && lo + (hi - lo) * k / divisions < cut; k++) {
    c.rim(lower.map((p, j) => c.mix(p, upper[j], k / divisions)), hair, detail ? .46 : .32)
  }
  if (!detail) return
  const mullion = c.rgba(c.mix(main, ink, dark ? .25 : .58), .48), step = detail === 2 ? 1 : 3
  for (let j = 0; j < 4; j++) {
    const k = (j + 1) % 4
    for (let m = step; m < 9; m += step) c.rule(c.mix(lower[j], lower[k], m / 9), c.mix(upper[j], upper[k], m / 9), mullion, .58)
  }
}

function drawGlassConduits(c: ArchDraftCtx) {
  const { W, D, H, detail, cut, variant, main, accent, hair } = c
  const conduits = [main, accent, accent, [207, 163, 84], [194, 109, 104], main]
  for (let k = 0; k < 6; k++) {
    const x = .25 + .087 * k
    const lo = variant === 1 ? .06 : variant === 2 ? .08 + .045 * k : .43
    const hi = variant === 1 ? .29 + .04 * k : variant === 2 ? .76 - .035 * k : .68 + .04 * k
    if (lo >= cut) continue
    const a = [W * (x + .05 - .5), D * .358], ptC = [W * (x - .5), D * .42], color = conduits[k]
    c.panel(a, ptC, lo, hi, c.rgba(color, .4))
    c.rule([...ptC, lo * H], [...ptC, hi * H], c.rgba(color, .68), detail ? .68 : .42)
    if (!detail) continue
    c.rule([...a, lo * H], [...a, hi * H], hair, .42)
    for (const t of [lo, hi]) c.rule([...a, t * H], [...ptC, t * H], hair, .42)
  }
}

function buildGlassVariant(c: ArchDraftCtx) {
  const { detail, cut, tiers, variant, main, bright } = c
  const core = c.lot(.28, .33, .25, .32)
  c.lift(0, .012, core, core, main, 'shaft')
  c.lift(.012, variant === 3 ? 1 : .96, core, core, main, 'shaft')
  c.deck(.96, core)
  const sections: Array<[number, number[][]]> = glassSections[variant]!.map(([z, rx, ry]) => [z, c.box(1.76 * rx, 1.56 * ry)])
  const divisions = c.clamp(Math.floor(tiers / 3), 3, 8)
  for (let i = 0; i < 3; i++) {
    const [lo, base] = sections[i], [hi, top] = sections[i + 1]
    if (lo >= cut) break
    drawGlassSectionTier(c, i, lo, base, hi, top, divisions)
  }
  if (variant === 3) for (let i = 0; i < 3; i++) {
    const x = i === 1 ? .06 : .45, z = .13 + i * .29, wing = c.lot(x, .18, .48, .56)
    c.lift(z, z + .15, wing, wing, main, 'stucco'); c.deck(z + .15, wing)
    if (z + .15 < cut) c.rim(c.ringAt(c.lot(x - .012, .17, .5, .56), z + .15), bright, detail ? 1.05 : .56)
  }
  drawGlassConduits(c)
}

function buildGlass(c: ArchDraftCtx) {
  if (c.variant) return buildGlassVariant(c)
  const { W, D, cut, tiers, main, accent, outline, bright, lineWidth, shape } = c
  const truss = tiers >= 5, medium = tiers >= 3
  const edge = Math.min(W, D), pad = c.clamp(.024 * edge, .01, .14)
  const setback = pad + .07 * (edge - 2 * pad)
  const plinth = c.box(1 - 2 * pad / W, 1 - 2 * pad / D), base = c.box(1 - 2 * setback / W, 1 - 2 * setback / D)
  const seam = medium && !truss ? .56 : .72
  c.lift(0, .02, plinth, plinth, main, 'band')
  c.deck(.02, plinth)
  c.lift(.02, seam, base)
  if (truss) {
    const shoulder = c.box(.91, .91), tip = c.box(.55, .56)
    c.lift(seam, .86, base, shoulder, accent, 'band')
    c.lift(.86, 1, shoulder, tip, accent, 'facet')
    c.braces(.02, seam, base, base, c.clamp(Math.round(tiers / 3), 2, 6))
    c.braces(.86, 1, shoulder, tip, 1)
    if (cut > .86) c.rim(c.ringAt(shoulder, .86), outline, lineWidth)
  } else {
    const crown = medium ? c.box(.55, .55) : c.box(.8, .78)
    c.deck(seam, base, accent)
    c.lift(seam, 1, crown, crown, accent, 'crown')
    if (cut > seam) c.rim(c.ringAt(crown, seam), outline, lineWidth)
  }
  for (let k = 1; k <= shape.bands; k++) {
    const t = seam * k / (shape.bands + 1)
    if (t < cut) c.rim(c.ringAt(base, t), bright, .82)
  }
}

function drawBauhausMarks(c: ArchDraftCtx, ring: number[][], z: number) {
  if (c.detail !== 2 || z > c.cut) return
  for (const [x, y] of ring) {
    c.rule([x - .012 * c.W, y, z * c.H], [x + .012 * c.W, y, z * c.H], c.hair, .46)
    c.rule([x, y - .012 * c.D, z * c.H], [x, y + .012 * c.D, z * c.H], c.hair, .46)
  }
}

function drawBauhausWindowRibbon(c: ArchDraftCtx, start: number[], right: number[], sill: number, head: number, black: string) {
  const { H, detail, dark } = c
  for (const h of [sill, head]) {
    c.rule([...start, h], [...right, h], black, detail ? .80 : .44)
    if (detail === 2) c.rule([...start, h + (h === sill ? -.0025 : .0025) * H], [...right, h + (h === sill ? -.0025 : .0025) * H], black, .54)
  }
  const mullion = dark ? 'rgba(228,237,247,.48)' : 'rgba(33,31,28,.52)'
  for (let k = 0; k <= 9; k += detail ? 1 : 3) {
    const p = c.mix(start, right, k / 9)
    c.rule([...p, sill], [...p, head], mullion, detail ? .54 : .40)
  }
}

function drawBauhausCantilever(c: ArchDraftCtx, i: number, plaster: number[], side: number[][], black: string) {
  const { D, H, detail, cut, dark, outline, faint } = c
  const x = i === 1 ? .02 : .18, z = .11 + .285 * i
  if (z >= cut) return
  const block = c.lot(x, .10, .75, .52), left = block[3], right = block[2]
  c.lift(z, z + .165, block, block, plaster, 'stucco'); c.deck(z + .165, block, plaster)
  if (z + .165 < cut) {
    const topRing = c.ringAt(block, z + .165)
    c.rim(topRing, outline, detail ? .96 : .62); c.overshootRing(topRing, .035, faint, .38)
  }
  if (z + .145 < cut) c.rim(c.ringAt(block, z + .145), dark ? 'rgba(228,237,247,.52)' : 'rgba(33,31,28,.58)', .56)
  drawBauhausMarks(c, block, z + .165)
  const clad = ([px, py]: number[]) => [px, py + .001 * D]
  c.panel(clad(c.mix(left, right, .23 / .75)), clad(left), z, z + .165, c.rgba(side[i], .35))
  const start = c.mix(left, right, .26 / .75), sill = (z + .042) * H, head = (z + .126) * H
  c.panel(clad(right), clad(start), z + .042, z + .126, c.rgba(side[2], .38))
  drawBauhausWindowRibbon(c, start, right, sill, head, black)
}

function buildBauhaus(c: ArchDraftCtx) {
  const { W, D, H, detail, dark, vellum, main } = c
  const core = c.lot(.16, .22, .38, .56), annex = c.lot(.50, .43, .33, .42)
  const plaster = c.mix(vellum, main, dark ? .32 : .24)
  const black = dark ? 'rgba(228,237,247,.84)' : 'rgba(33,31,28,.86)'
  const side = dark ? [[207, 136, 150], [222, 192, 116], [110, 151, 191]] : [[194, 109, 104], [207, 163, 84], [91, 126, 166]]
  c.lift(0, .02, core, core, plaster, 'shaft'); c.lift(.02, 1, core, core, plaster, 'stucco')
  c.lift(.02, .71, annex, annex, side[2], 'stucco'); c.deck(.71, annex, side[2])
  drawBauhausMarks(c, core, 1); drawBauhausMarks(c, annex, .71)
  for (let i = 0; i < 3; i++) drawBauhausCantilever(c, i, plaster, side, black)
  for (const x of [.21, .44, .68, .86]) c.rule([W * (x - .5), D * .36, H * .015], [W * (x - .5), D * .36, H * .11], black, detail ? 1.02 : .66)
  if (detail === 2) c.stairFlight(W * .30, D * .36, .16, .11, .015, .11, 5, 'y')
}

function buildCyber(c: ArchDraftCtx) {
  const { W, D, detail, cut, tower, main, accent, faint, bright } = c
  const plinth = c.lot(.06, .10, .84, .76), base = tower ? .2 : .42
  c.lift(0, base, plinth, plinth, main, 'band')
  c.deck(base, plinth)
  const mast = c.lot(tower ? .23 : .46, .27, .29, .42), wing = c.lot(tower ? .54 : .18, .34, .24, .44)
  const high = tower ? .91 : .84, low = tower ? .77 : .63
  c.lift(base, high, mast); c.lift(base, low, wing, wing, accent)
  c.deck(high, mast); c.deck(low, wing)
  if (tower && cut > .48) {
    const bay = c.lot(.14, .18, .44, .26)
    c.lift(.48, .66, bay, bay, accent, 'pod')
    c.deck(.66, bay, accent)
    c.overshootRing(c.ringAt(bay, .66), .04, faint, .4)
  }
  c.lift(high, 1, c.box(.07, .08, mast[0][0] / W + .1), c.box(.04, .05, mast[0][0] / W + .1), accent, 'band')
  if (detail) {
    c.braces(base, low, wing, wing, 2)
    c.stairFlight(0, D * .38, .22, .10, .02, base, 6, 'y')
    for (const z of [base * .25, base * .55, base * .85]) if (z < cut) c.rim(c.ringAt(plinth, z), bright, .72)
  }
}

function drawDecoTierDetails(c: ArchDraftCtx, i: number, r: number[][], lo: number, z: number) {
  const { detail, cut, hair, faint, bright } = c
  const a = c.ringAt(r, lo), top = c.ringAt(r, z)
  for (let j = 0; j < 4; j++) {
    if (i <= 1) c.doubleColumn(r[j][0] * .96, r[j][1] * .96, lo, z, .016)
    for (let k = 1; k < 6; k++) c.rule(c.mix(a[j], a[(j + 1) % 4], k / 6), c.mix(top[j], top[(j + 1) % 4], k / 6), k === 3 ? bright : hair, k === 3 ? .85 : .55)
  }
  if (detail === 2 && i === 1 && z < cut) c.overshootRing(top, .04, faint, .38)
}

function buildDeco(c: ArchDraftCtx) {
  const { detail, main, accent } = c
  const starts = [0, .17, .53, .64, .72, .79, .935, 1], widths = [.9, .64, .51, .4, .28, .13, .035]
  for (let i = 0; i < widths.length; i++) {
    const r = c.box(widths[i]), z = starts[i + 1]
    if (i === 5) c.sunlitFrustum(starts[i], z, r, c.box(widths[i + 1]), accent)
    else { c.lift(starts[i], z, r, r, i >= 4 ? accent : main, 'band'); c.deck(z, r, accent) }
    if (detail && i <= 4) drawDecoTierDetails(c, i, r, starts[i], z)
  }
}

function buildMeru(c: ArchDraftCtx) {
  const { D, detail, tiers, main, accent, outline } = c
  const steps = tiers < 3 ? 1 : tiers <= 5 ? 2 : 3, footing = c.box(.96, .91)
  c.lift(0, .09, footing, footing, main, 'band')
  for (let i = 0; i < steps; i++) {
    const lo = .09 + .38 * i / steps, hi = .09 + .38 * (i + 1) / steps
    const w = .96 - .32 * i / steps, edge = c.box(w, w * .95), ledge = c.box(w - .14, w * .95 - .14)
    c.lift(lo, hi, edge, ledge, main, 'band')
    c.deck(hi, ledge)
    if (detail) {
      const a = c.ringAt(edge, lo), top = c.ringAt(ledge, hi)
      for (let j = 0; j < 4; j++) {
        const k = (j + 1) % 4
        for (const u of [1 / 3, 2 / 3]) c.rule(c.mix(a[j], a[k], u), c.mix(top[j], top[k], u), outline, .54)
      }
    }
  }
  c.stairFlight(0, D * .28, .18, .18, .02, .47, 7, 'y')
  const chamber = c.box(.54, .52), cornice = c.box(.72, .68)
  c.lift(.47, .68, chamber); c.lift(.68, .73, chamber, cornice, accent, 'band')
  c.sunlitFrustum(.73, .84, cornice, c.box(.41, .39), accent)
  c.sunlitFrustum(.84, .94, c.circle(.37, 8, Math.PI / 8), c.circle(.17, 8, Math.PI / 8), main)
  c.lift(.94, 1, c.box(.12), c.box(.016), accent, 'band')
}

function drawPagodaEaveDetail(c: ArchDraftCtx, i: number, core: number[][], edge: number[][], peak: number[][], z: number, lintel: number, eave: number, nextZ: number, step: number) {
  const { H, outline, hair } = c
  if (i === 0) for (const [cx, cy] of core) c.doubleColumn(cx, cy, z, lintel, .014)
  const a = c.ringAt(edge, eave), top = c.ringAt(peak, nextZ)
  for (let j = 0; j < 4; j++) {
    const k = (j + 1) % 4
    for (const u of [.25, .5, .75]) c.rule(c.mix(a[j], a[k], u), c.mix(top[j], top[k], u), hair, .44)
    for (const t of [.13, .87]) c.rule(c.mix(a[j], a[k], t), [...(t < .5 ? edge[j] : edge[k]), (eave + .11 * step) * H], outline, .68)
  }
}

function buildPagoda(c: ArchDraftCtx) {
  const { detail, cut, tiers, main, accent } = c
  const count = c.clamp(Math.ceil(tiers / 3), 2, 5), plinth = .062
  c.lift(0, plinth, c.box(.86), c.box(.86), main, 'band'); c.deck(plinth, c.box(.86))
  const step = (.94 - plinth) / count, boundary = (i: number) => i === count ? .94 : plinth + step * i
  for (let i = 0; i < count; i++) {
    const z = boundary(i), nextZ = boundary(i + 1), width = .98 - i / count * .49
    const lintel = z + step * .56, eave = z + step * .64
    const core = c.box(width * .62), edge = c.box(width), peak = c.box(width * (i === count - 1 ? .13 : .45))
    c.lift(z, lintel, core, core, main); c.lift(lintel, eave, c.box(width * .75), edge, accent, 'band')
    c.lift(eave, nextZ, edge, peak, accent, 'roof')
    if (detail && eave < cut) drawPagodaEaveDetail(c, i, core, edge, peak, z, lintel, eave, nextZ, step)
  }
  c.lift(.94, 1, c.box(.065), c.box(.008), main, 'band')
}

function buildSukiya(c: ArchDraftCtx) {
  const { D, detail, cut, accent, hair } = c
  const base = c.box(.83, .72), eaves = c.box(.99, .97)
  c.lift(0, .12, c.box(.9, .8), c.box(.9, .8), accent, 'band')
  c.lift(.12, .64, base)
  c.lift(.64, .7, base, eaves, accent, 'band')
  c.lift(.7, .89, eaves, c.box(.64, .32), accent, 'roof')
  c.lift(.89, 1, c.box(.64, .32), c.box(.64, .025), accent, 'roof')
  if (!detail) return
  for (const t of [.24, .52, .63]) if (t < cut) c.rim(c.ringAt(base, t))
  for (const [x, y] of c.box(.87, .76)) c.doubleColumn(x, y, .12, .68, .012)
  const loR = c.ringAt(base, .12), hiR = c.ringAt(base, .64)
  for (let j = 0; j < 4; j++) {
    const k = (j + 1) % 4
    for (let m = 1; m < 4; m++) c.rule(c.mix(loR[j], loR[k], m / 4), c.mix(hiR[j], hiR[k], m / 4), hair, .44)
  }
  c.stairFlight(0, D * .36, .34, .135, .03, .12, 4, 'y')
}

function drawHelixBand(c: ArchDraftCtx, a: number[][], top: number[][], mesh: string, diag: string) {
  const { detail, hair } = c
  const wMesh = detail ? .76 : .44, wDiag = detail ? .48 : .30
  for (let j = 0; j < 4; j++) {
    const k = (j + 1) % 4
    c.rule(a[j], top[j], mesh, wMesh)
    c.rule(a[j], top[k], diag, wDiag)
    if (detail === 2) for (let m = 1; m < 4; m++) c.rule(c.mix(a[j], a[k], m / 4), c.mix(top[j], top[k], (m - 1) / 4), hair, .36)
  }
}

function buildHelix(c: ArchDraftCtx) {
  const { detail, cut, tiers, dark, main, accent } = c
  const count = c.clamp(tiers, 3, 14) + 6
  const ring = (t: number) => c.circle(.82 + .118 * Math.cos(2 * Math.PI * t), 4, 2.42 * t)
  const mesh = dark ? 'rgba(94,200,170,.48)' : 'rgba(42,118,96,.48)'
  const diag = dark ? 'rgba(94,200,170,.32)' : 'rgba(54,132,108,.34)'
  c.lift(0, 1, c.box(.22), c.box(.22), main, 'shaft')
  let last = ring(0), lo = .04
  for (let i = 1; i <= count && lo < cut; i++) {
    const t = i / count, next = ring(t), hi = .04 + .94 * t
    const a = c.ringAt(last, lo), top = c.ringAt(next, hi)
    c.lift(lo, hi, last, next, main, 'lattice')
    if (detail || i % 2 === 1) c.rim(a, mesh, detail ? .52 : .34)
    drawHelixBand(c, a, top, mesh, diag)
    last = next; lo = hi
  }
  c.deck(.98, last, accent)
  if (cut >= .98) c.rim(c.ringAt(last, .98), mesh, detail ? .82 : .52)
}

function buildRotundaProfile(detail: number, steps: number): number[][] {
  const profile = detail
    ? [[0, .47], [.055, .44], [.09, .42], [.49, .42], [.53, .46], [.57, .42], [.64, .39]]
    : [[0, .47], [.09, .42], [.53, .46], [.64, .39]]
  for (let i = 1; i <= steps; i++) {
    const a = Math.PI * .5 * i / steps
    profile.push([.64 + .31 * Math.sin(a), Math.max(.075, .39 * Math.cos(a))])
  }
  profile.push([1, .075])
  return profile
}

function drawRotundaRibs(c: ArchDraftCtx, steps: number) {
  const { H, detail, hair } = c, ribs = detail === 2 ? 12 : 8
  const ribPts = Array.from({ length: steps + 1 }, (_, i) => {
    const a = Math.PI * .5 * i / steps, z = (.64 + .31 * Math.sin(a)) * H
    return c.circle(Math.max(.075, .39 * Math.cos(a)) * 2, ribs).map(([x, y]) => [x, y, z])
  })
  for (let k = 0; k < ribs; k++) for (let i = 0; i < steps; i++) c.rule(ribPts[i][k], ribPts[i + 1][k], hair, detail ? .52 : .36)
}

function buildRotunda(c: ArchDraftCtx) {
  const { H, detail, cut, main, accent, outline, hair } = c
  const sides = [12, 16, 24][detail], steps = [3, 5, 6][detail]
  const profile = buildRotundaProfile(detail, steps)
  for (let i = 1; i < profile.length; i++) {
    const [lo, r] = profile[i - 1], [hi, s] = profile[i]
    c.lift(lo, hi, c.circle(r * 2, sides), c.circle(s * 2, sides), lo < .53 ? main : accent, 'rotunda')
    const keyRim = hi === .53 || hi === .64 || hi === .95 || (detail > 0 && (hi === .09 || i >= profile.length - 3))
    if (hi < cut && keyRim) c.rim(c.ringAt(c.circle(s * 2, sides), hi), hi === .53 ? outline : hair, hi === .53 ? .74 : .46)
  }
  for (const p of c.circle(.79, detail ? 16 : 8)) c.rule([...p, .08 * H], [...p, .53 * H], outline, detail ? .86 : .48)
  drawRotundaRibs(c, steps)
  if (cut > .02) c.rim(c.ringAt(c.circle(.94, sides), 0), outline, detail ? .68 : .44)
  if (cut >= .95) c.rim(c.ringAt(c.circle(.15, 8), .95), outline, detail ? .68 : .42)
}

function buildDome(c: ArchDraftCtx) {
  const { detail, cut, tiers, main, accent, outline, hair } = c
  const sides = [8, 12, 16][detail], steps = [3, 4, 5][detail]
  const start = tiers < 3 ? .14 : tiers === 3 ? .22 : .32, r = c.circle(.92, sides)
  c.lift(0, .1, c.circle(.985, sides), c.circle(.985, sides), accent, 'band')
  c.lift(.1, start, r)
  let prev = r, low = start
  for (let i = 1; i <= steps; i++) {
    const a = i / steps * Math.PI / 2, z = start + (1 - start) * Math.sin(a)
    const next = c.circle(Math.max(.08, .92 * Math.cos(a)), sides, -i * Math.PI / sides)
    c.lift(low, z, prev, next, main, 'facet')
    if (detail && z < cut) {
      const loR = c.ringAt(prev, low), hiR = c.ringAt(next, z)
      c.rim(hiR, outline, .52)
      for (let j = 0; j < sides; j++) {
        c.rule(loR[j], hiR[j], hair, .46)
        c.rule(loR[j], hiR[(j + sides - 1) % sides], hair, .42)
      }
    }
    low = z; prev = next
  }
  if (detail && cut >= .94) c.sunlitFrustum(.94, 1, c.circle(.18, 8), c.circle(.05, 8), accent)
}

function buildFuture(c: ArchDraftCtx) {
  const { W, D, H, halfW, detail, cut, tiers, accent, bright } = c
  const span = tiers < 3 ? .08 : tiers < 6 ? .15 : .21
  const a = c.box(.73, .9, -.11), waist = c.box(.63, .74, -.01), tip = c.box(.48, .56, span), belt = c.box(.79, .84, .01)
  c.lift(0, .49, a, waist)
  c.lift(.49, .54, belt, belt, accent, 'band')
  c.deck(.54, belt, accent)
  if (detail === 2 && cut > .54) c.overshootRing(c.ringAt(belt, .54), .045, bright, .48)
  c.sunlitFrustum(.54, 1, waist, tip, accent)
  c.braces(0, .49, a, waist, 2); c.braces(.54, 1, waist, tip, 2)
  if (detail) for (const side of [-1, 1]) {
    const x0 = c.clamp(side * W * .35, -halfW, halfW)
    c.rule([x0, -D * .24, H * .14], [x0, -D * .12, H * .48], bright, .66)
    c.rule([x0, D * .24, H * .14], [x0, D * .12, H * .48], bright, .66)
  }
}

function buildGothic(c: ArchDraftCtx) {
  const { W, D, H, halfW, halfD, detail, main, accent, outline, hair } = c
  const body = c.box(.56)
  c.lift(0, .65, body, body, main, 'band')
  c.sunlitFrustum(.65, 1, body, c.box(.02), accent)
  for (const [x, y] of c.box(.58)) {
    const pier = c.box(.15, .15, x / W, y / D)
    c.lift(.02, .68, pier, pier, main, 'pod')
    c.lift(.68, .81, pier, c.box(.006, .006, x / W, y / D), accent, 'roof')
    if (detail) {
      c.doubleColumn(x * .86, y * .86, .02, .62, .012)
      const foot = [c.clamp(x / .29 * .46, -halfW, halfW), c.clamp(y / .29 * .46, -halfD, halfD), 0]
      c.rule(foot, [foot[0], foot[1], H * .37], outline, .78)
      c.rule([foot[0], foot[1], H * .37], [x, y, H * .54], outline, .78)
      c.rule([foot[0], foot[1], H * .22], [x, y, H * .36], hair, .56)
    }
  }
  if (!detail) return
  const r = c.ringAt(body, .43), s = c.ringAt(body, .04)
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, peak = c.mix(body[i], body[j], .5)
    for (const t of [.19, .81]) {
      const p = c.mix(r[i], r[j], t)
      c.rule(c.mix(s[i], s[j], t), p, outline, .78)
      c.rule(p, [...peak, H * .585], outline, .78)
    }
    c.rule([...peak, H * .04], [...peak, H * .56], hair, .5)
  }
}

export const ARCH_BUILDERS: Record<ArchFamily, (ctx: ArchDraftCtx) => void> = {
  glass: buildGlass,
  bauhaus: buildBauhaus,
  cyber: buildCyber,
  deco: buildDeco,
  meru: buildMeru,
  pagoda: buildPagoda,
  sukiya: buildSukiya,
  helix: buildHelix,
  rotunda: buildRotunda,
  dome: buildDome,
  future: buildFuture,
  gothic: buildGothic,
}
