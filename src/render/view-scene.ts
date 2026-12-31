// 城市静态底图、地下管道、依赖高架桥、循环枢纽与建筑标注层绘制。
import { viaduct, conduit, cycleKnot } from '../city/viaduct.ts'
import { fileOrder } from '../city/architecture.ts'
import { drawPersonAt } from './view-ambient.ts'
import { clamp, corner, diamond, len, street, tone, type RenderSurface } from './view-types.ts'

function drawTreeAt(rt: RenderSurface, p: any, b: any, u: number, v: number) {
  const trunk = rt.project([u, v]), [tx, ty] = rt.project([u, v, 1.18])
  const radius = clamp(.52 * rt.s, 1.4, 18)
  if (rt.s > 11 && u < b.x) {
    const peak = rt.project([u, v, 1.62]), foot = rt.project([u, v, .38])
    const tri = [[tx - .52 * radius, foot[1]], peak, [tx + .52 * radius, foot[1]]]
    rt.path([trunk, peak], null, p.treeTrunk, .6)
    rt.path(tri, p.treeFillA, p.treeStroke, .62)
    rt.path([tri[0], [tx + radius * .3, ty + .3 * radius], peak], null, p.treeStroke, .45)
    return
  }
  const shadowPt = rt.project([u + .16, v + .18])
  if (rt.s > 6) rt.circle2d(shadowPt[0], shadowPt[1], radius * .85, p.shadow, null, 0)
  rt.path([trunk, [tx, ty - radius * .15]], null, p.treeTrunk, .58)
  rt.circle2d(tx, ty, radius, b.loc % 3 ? p.treeFillA : p.treeFillB, p.treeStroke, .48)
  if (rt.s > 6) rt.path([[tx - radius * .55, ty + radius * .15], [tx, ty + radius * .55], [tx + radius * .5, ty - .15 * radius]], null, p.treeStroke, .36)
}

function drawCrosswalkStripes(rt: RenderSurface, p: any, b: any) {
  for (const sign of [-1, 1]) {
    const xx = b.x + sign * b.w / 2, yy = b.y + b.d / 2 + .18
    for (let k = -2; k <= 2; k++) rt.path([[xx + k * .13, yy], [xx + k * .13, yy + .33]].map(rt.project), null, p.parcelStroke, .5)
  }
}

function drawLotGridAndCrosswalks(rt: RenderSurface, p: any, b: any) {
  if (rt.s > 12) for (const dir of [0, 1]) {
    const length = dir ? b.d : b.w, other = (dir ? b.w : b.d) / 2 + .45, n = Math.ceil(length / .66)
    for (let i = 0; i <= n; i++) {
      const u = (i / n - .5) * length
      rt.path([-other, other].map(v => rt.project(dir ? [b.x + v, b.y + u] : [b.x + u, b.y + v])), null, p.parcelStroke, .38)
    }
  }
  if (rt.s > 6) drawCrosswalkStripes(rt, p, b)
}

function drawLotDetails(rt: RenderSurface, p: any, b: any, settings: any) {
  drawLotGridAndCrosswalks(rt, p, b)
  const slab = corner(b, -.05 * b.w)
  rt.path(slab.map(([u, v]) => rt.project([u + .11, v + .15])), p.shadow)
  rt.path(slab.map(rt.project), p.slabFill, p.slabStroke, .56)
  if (b.files.length > 1) {
    const corners = corner(b, .6)
    const spots = rt.s > 8 && b.loc > 350 ? [corners[2], corners[b.loc % 2 ? 3 : 1]] : [corners[2]]
    for (const [u, v] of spots) drawTreeAt(rt, p, b, u, v)
  }
  if (rt.s > 11 && b.files.length > 1 && (rt.svg || !settings.ambient)) drawPersonAt(rt, b.x + .14 * b.w, b.y + b.d / 2 + .38, rt.s)
}

function drawDistricts(rt: RenderSurface, p: any, plan: any, ordered: any[], settings: any) {
  const secPrefix = plan.districts.length <= 6
  for (let idx = 0; idx < plan.districts.length; idx++) {
    const d = plan.districts[idx]
    street(rt, d, .86, p.parcel, p.parcelStroke, .48)
    street(rt, d, .4, null, p.parcelInner, .36, [3, 4])
    street(rt, d, 0, p.canvas, p.parcelInner, .4)
    if (!settings.names || d.w * rt.s <= 46 || d.name === '.') continue
    const [x, y] = rt.project([d.x + d.w / 2, d.y + d.d / 2 + .45])
    const tag = (secPrefix ? 'SEC.' + String(idx + 1).padStart(2, '0') + ' · ' : '') + d.name.toUpperCase()
    const tagHalf = tag.length * 3.4 + 6
    if (x - tagHalf < 6 || x + tagHalf > rt.W - 6) continue
    const blocked = ordered.some(b =>
      Math.abs(b.roof[0] - x) < (b.w + b.d) * rt.s * .44 + tagHalf &&
      y + 14 > b.roof[1] - b.w * rt.s * .34 &&
      y < rt.project([b.x, b.y])[1] + (b.w + b.d) * rt.s * .30
    )
    if (!blocked) rt.label(tag, x, y + 6, p.muted + (p.dark ? 'dd' : 'cc'), clamp(rt.s * .52, 7.5, 9.8), 650)
  }
}

function drawRoads(rt: RenderSurface, p: any, plan: any, ambient: any) {
  const allRoads = ambient.network.connectors.length ? [...plan.roads, ...ambient.network.connectors] : plan.roads
  for (const r of allRoads) {
    const line = [rt.project([r.x1, r.y1]), rt.project([r.x2, r.y2])], size = rt.s * (r.major ? .95 : .62)
    rt.path(line, null, r.major ? p.roadFillMajor : p.roadFillMinor, size)
    rt.path(line, null, p.roadCenter, .5, [.47 * rt.s, .32 * rt.s])
    const a = Math.atan2(line[1][1] - line[0][1], line[1][0] - line[0][0])
    for (const sign of [-1, 1]) rt.path(line.map(([x, y]) => [x - sign * size * .5 * Math.sin(a), y + sign * size * .5 * Math.cos(a)]), null, p.roadCurb, .36)
  }
}

function drawPlazas(rt: RenderSurface, p: any, plan: any, settings: any) {
  for (const pl of plan.plazas || []) {
    const radius = Math.min(pl.w, pl.d) * .43
    const disk = (r: number, z: number) => Array.from({ length: 28 }, (_, i) => rt.project([pl.x + r * Math.cos(i * Math.PI / 14), pl.y + r * Math.sin(i * Math.PI / 14), z]))
    rt.path(disk(radius, 0), p.plazaOuter, p.plazaStroke, .5)
    rt.path(disk(radius * .82, .12), p.plazaWater, p.plazaWaterStroke, .5)
    rt.path(disk(radius * .54, .14), null, p.plazaWaterStroke, .35, [2.5, 3], true)
    rt.path(disk(radius * .3, .17), p.plazaCore, p.plazaWaterStroke, .55)
    if (rt.s > 8 && (rt.svg || !settings.ambient)) {
      drawPersonAt(rt, pl.x + radius * .95, pl.y + radius * .35, rt.s)
      drawPersonAt(rt, pl.x + radius * 1.08, pl.y + radius * .52, rt.s)
      if (rt.s > 12) drawPersonAt(rt, pl.x - radius * .88, pl.y - radius * .25, rt.s)
    }
  }
}

export function drawGround(rt: RenderSurface, plan: any, ambient: any, ordered: any[], active: any, settings: any) {
  const p = rt.pal()
  drawDistricts(rt, p, plan, ordered, settings)
  drawRoads(rt, p, plan, ambient)
  drawPlazas(rt, p, plan, settings)
  for (const b of ordered) {
    const [x, y] = rt.project([b.x, b.y]), r = (b.w + b.d) * rt.s
    if (x + r < 0 || x - r > rt.W || y - r > rt.H || y + r < 0) continue
    street(rt, b, .61, b === active ? p.lotActive : p.lotFill, p.parcelStroke, .44)
    street(rt, b, .33, null, p.parcelInner, .36)
    street(rt, b, .08, p.slabFill, b === active ? p.selectWarn : p.parcelInner, .44)
    drawLotDetails(rt, p, b, settings)
  }
}

export function drawConduits(rt: RenderSurface, network: any, byId: Map<string, any>, selected: any, hover: any, settings: any) {
  if (settings.links !== 'selected') return
  const p = rt.pal(), key = selected || hover?.id, depthLabels: number[][] = []
  for (const e of network.conduits) {
    if (key && key !== e.from && key !== e.to) continue
    const { points, strokeWidth } = conduit(byId.get(e.from), byId.get(e.to), e.index, e.weight)
    const color = key ? p.conduit + 'a8' : p.conduit + '3c'
    rt.path(points.map(rt.project), null, color, strokeWidth, [5, 4])
    if (rt.s > 6) for (const [x, y, z] of [points[1], points[4]]) {
      rt.path([[x - .28, y, z], [x, y + .28, z], [x + .28, y, z], [x, y - .28, z]].map(rt.project), null, color, strokeWidth, [], true)
    }
    if (rt.s <= 9 || depthLabels.length >= 8) continue
    const mid = rt.project(points[2])
    if (mid[0] > 40 && mid[0] < rt.W - 40 && mid[1] > 50 && mid[1] < rt.H - 60 && !depthLabels.some(([lx, ly]) => Math.hypot(lx - mid[0], ly - mid[1]) < 70)) {
      depthLabels.push(mid)
      rt.label(points[1][2].toFixed(1) + 'm', mid[0], mid[1] - 8, p.conduit + 'aa', 8.5, 500, 'center', null)
    }
  }
}

function drawSelectionCutPlane(rt: RenderSurface, b: any, cut: number, focusFloor: number) {
  const p = rt.pal()
  const ring = corner(b, -.01 * b.w, ((focusFloor + 1) / b.files.length) * b.h).map(rt.project)
  const accent = cut < 1 ? '#d26c30' : p.selectWarn
  rt.path(ring, accent + '1c', accent + 'd4', .95, cut < 1 ? [] : [3, 2], true)
  if (cut < 1) {
    const mid = (a: number[], d: number[]) => [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2]
    rt.path([mid(ring[0], ring[1]), mid(ring[2], ring[3])], null, accent + '88', .5, [2.5, 2.5])
    rt.path([mid(ring[1], ring[2]), mid(ring[3], ring[0])], null, accent + '88', .5, [2.5, 2.5])
  }
  rt.badge(`SEC FL.${focusFloor + 1}/${b.files.length} · ${b.files[focusFloor].path.split('/').pop()}`, ring[1][0] + 10, ring[1][1], accent, 650, true)
}

export function drawSelection(rt: RenderSurface, b: any, hover: any, settings: any) {
  const cut = Math.max(1 / b.files.length, Math.round(settings.cut * b.files.length) / b.files.length)
  const bottom = corner(b).map(rt.project), top = corner(b, 0, b.h * cut + b.w * .12).map(rt.project)
  const c = tone(rt, b), p = rt.pal()
  rt.path(bottom, c + '1c', c + 'dc', 1)
  for (let i = 0; i < 4; i++) {
    const [x, y] = top[i]
    rt.path([[x, y - 10], [x, bottom[i][1] + 10]], null, c + '44', .5)
    rt.path([bottom[i], top[i]], null, c + 'ad', .85, [3.5, 4])
  }
  rt.path(top, null, c + 'c0', .95, [3.5, 3], true)
  const cutFloor = cut < 1 ? Math.max(1, Math.round(cut * b.files.length)) - 1 : null
  const focusFloor = hover && hover.id === b.id && hover.floor != null ? hover.floor : cutFloor
  if (focusFloor != null && b.files[focusFloor] && rt.s > 7) drawSelectionCutPlane(rt, b, cut, focusFloor)
  if (rt.s > 12) for (const [a, d] of [[0, 1], [1, 2]]) {
    const from = top[a], end = top[d]
    const segment = (t: number) => from.map((x: number, i: number) => x + (end[i] - x) * t)
    const offset = (i: number) => (top[(a + 3) % 4][i] - from[i]) * .54
    rt.path([segment(-.17), segment(1.26)].map(pt => pt.map((x, i) => x + offset(i))), null, p.muted + '66', .5, [4, 3])
  }
}

export function drawHoverOutline(rt: RenderSurface, b: any) {
  const bottom = corner(b).map(rt.project), top = corner(b, 0, b.h).map(rt.project), c = tone(rt, b)
  rt.path(bottom, c + '14', c + '88', .8)
  rt.path(top, null, c + '90', .75, [3, 3], true)
  for (let i = 0; i < 4; i++) rt.path([bottom[i], top[i]], null, c + '66', .6, [2.5, 3.5])
}

export function drawCycleHub(rt: RenderSurface, x: number, y: number, count: number, prominent = true) {
  const c = rt.pal().cycle, deep = rt.pal().cycleDeep
  const outer = prominent ? 8.5 : 5.5, inner = prominent ? 5 : 3.2
  rt.circle2d(x, y, outer, c + '16', c + (prominent ? 'c8' : '90'), prominent ? 1.15 : .8)
  rt.circle2d(x, y, inner, null, deep + (prominent ? 'e0' : 'a8'), prominent ? .9 : .65)
  if (prominent) { rt.circle2d(x, y, 1.6, deep, null, 0); rt.label('CYC ×' + count, x, y - outer - 6, deep, 8.8, 700) }
  else rt.label('CYC ×' + count, x, y - outer - 5, deep + 'cc', 8, 650)
}

function drawCycleArcs(rt: RenderSurface, data: any, towers: any[], byId: Map<string, any>, key: string, visible: (e: any) => boolean, shown: (b: any) => any) {
  const p = rt.pal()
  const cycles = [...new Set(towers.map(b => b.cycle).filter(c => c.length))]
  const incident = new Map<string, any>()
  for (const e of data.links) {
    if (!visible(e) || !byId.get(e.from).cycle.includes(e.to)) continue
    const other = e.from === key ? e.to : e.from
    if (!incident.has(other) || incident.get(other).weight < e.weight) incident.set(other, e)
  }
  for (const e of incident.values()) {
    const a = shown(byId.get(e.from)), b = shown(byId.get(e.to))
    const knot = cycleKnot(a, b, cycles.indexOf(a.cycle), e.weight, Math.max(a.metrics.knot, b.metrics.knot))
    const strandColor = p.dark ? '#f06454cc' : '#b34435c7'
    for (const strand of [knot.left, knot.right]) rt.path(strand.map(rt.project), null, strandColor, knot.width)
    for (const idx of [14, 22]) {
      const pt = rt.project(knot.left[idx]), q = rt.project(knot.left[idx + 2])
      const size = 4.6 / Math.max(.1, len(pt, q)), dx = (q[0] - pt[0]) * size, dy = (q[1] - pt[1]) * size
      rt.path([[q[0] - dx - dy * .62, q[1] - dy + dx * .62], q, [q[0] - dx + dy * .62, q[1] - dy - dx * .62]], null, p.cycleDeep, knot.width)
    }
  }
  return incident.size > 0
}

function drawSimpleBridge(rt: RenderSurface, bridge: any, start: number[], control: number[], end: number[], stroke: string, sparse: boolean, temporal: boolean) {
  rt.path([start, control, end], null, stroke + (sparse ? '72' : 'c8'), sparse ? bridge.strokeWidth * .82 : bridge.strokeWidth, temporal ? [5, 4] : [], false, true)
  if (temporal || len(start, end) <= 24) return
  const mid = rt.project(bridge.at(.5)), ahead = rt.project(bridge.at(.55))
  const d2 = Math.max(.1, len(mid, ahead)), sz = sparse ? 4.2 : 5.2
  const dx = (ahead[0] - mid[0]) / d2 * sz, dy = (ahead[1] - mid[1]) / d2 * sz
  rt.path([[mid[0] - dx - dy * .58, mid[1] - dy + dx * .58], [mid[0] + dx * .7, mid[1] + dy * .7], [mid[0] - dx + dy * .58, mid[1] - dy - dx * .58]], stroke + (sparse ? 'b8' : 'e0'))
}

function drawViaductDeck(rt: RenderSurface, bridge: any, start: number[], control: number[], end: number[], stroke: string, sparse: boolean, isTypeOnly: boolean) {
  const { steps, at, strokeWidth: width, halfWidth, normal } = bridge
  const edgeLine = (side: number) => Array.from({ length: steps + 1 }, (_, j) => rt.project(at(j / steps, side)))
  const left = edgeLine(-1), right = edgeLine(1)
  rt.path([...left, ...right.slice().reverse()], stroke + (sparse ? '16' : '22'))
  for (const rail of [left, right]) rt.path(rail, null, stroke + (sparse ? '68' : 'e0'), width)
  for (let j = 2; j < steps; j += 2) {
    rt.path([left[j], right[j]], null, stroke + (sparse ? '42' : '88'), width * .68)
    if (!sparse && j % 4 === 0) {
      const pt = at(j / steps)
      rt.path([rt.project(pt), rt.project([pt[0], pt[1]])], null, stroke + '3c', width * .62, [3, 3])
    }
  }
  rt.path([start, control, end], null, stroke + (sparse ? '38' : '60'), width * .6, isTypeOnly ? [5, 4] : [], false, true)
  const [x, y, z] = at(.5), r = 2 * halfWidth
  const head = (along: number, side: number) => rt.project([x + r * (-normal[1] * along + normal[0] * side), y + r * (normal[0] * along + normal[1] * side), z])
  rt.path([head(-.5, -.65), head(1.38, 0), head(-.5, .65)], stroke + (sparse ? '96' : 'd8'))
}

function drawSingleConnection(
  rt: RenderSurface, p: any, edge: any, i: number, totalLinks: number,
  byId: Map<string, any>, shown: (b: any) => any,
  opts: { mode: string; key: any; temporal: boolean; isOverview: boolean }, trails: any[]
) {
  const a = byId.get(edge.from), b = byId.get(edge.to)
  const stroke = opts.temporal ? p.temporal : a.cycle.includes(edge.to) ? p.cycleDeep : opts.mode === 'selected' ? p.copper : p.conduit
  const bridge = viaduct(shown(a), shown(b), edge.index ?? i, edge.weight)
  const [start, control, end] = [bridge.start, bridge.control, bridge.end].map(rt.project)
  if (len(start, end) < 3) return
  const sparse = opts.isOverview || totalLinks > 45
  if (!opts.temporal && ((opts.isOverview && i < 14) || (opts.key && i < 24))) {
    trails.push({ start, end, control, color: (opts.key ? edge.from === opts.key : i % 2) ? p.copper : p.conduit, phase: i * .382 })
  }
  const simple = opts.temporal || rt.s * bridge.halfWidth < .7 || (opts.isOverview && rt.s * bridge.halfWidth < 1.35)
  if (simple) drawSimpleBridge(rt, bridge, start, control, end, stroke, sparse, opts.temporal)
  else drawViaductDeck(rt, bridge, start, control, end, stroke, sparse, !!edge.edges?.every((e: any) => e.type))
}

export function drawConnections(rt: RenderSurface, data: any, network: any, towers: any[], byId: Map<string, any>, selected: any, hover: any, settings: any) {
  const p = rt.pal(), mode = settings.links, trails: any[] = []
  if (mode === 'none') return trails
  const key = selected || hover?.id, temporal = mode === 'time', isOverview = !key && mode === 'selected'
  const visible = (e: any) => mode === 'all' || !key || e.from === key || e.to === key
  const shown = (b: any) => b.id === selected ? { ...b, h: b.h * Math.max(1, Math.round(settings.cut * b.files.length)) / b.files.length } : b
  if (key && mode === 'selected' && byId.get(key)?.cycle.length && drawCycleArcs(rt, data, towers, byId, key, visible, shown)) return trails
  const links = (temporal ? data.temporal : mode === 'all' ? data.links : network.bridges).filter(visible)
  const opts = { mode, key, temporal, isOverview }
  const limit = Math.min(links.length, 500)
  for (let i = 0; i < limit; i++) drawSingleConnection(rt, p, links[i], i, links.length, byId, shown, opts, trails)
  return trails
}

function drawLeaderCycleHubs(rt: RenderSurface, leaders: any[], byId: Map<string, any>) {
  const marked = new Set()
  for (const b of leaders) {
    if (!b.cycle.length || marked.has(b.cycle)) continue
    marked.add(b.cycle)
    const members = b.cycle.map((id: string) => byId.get(id)).filter(Boolean)
    if (!members.length) continue
    const x = members.reduce((a: number, t: any) => a + t.roof[0], 0) / members.length
    const y = Math.min(...members.map((t: any) => t.roof[1])) - 14
    if (y > 58) drawCycleHub(rt, x, y, members.length, false)
  }
}

function drawSingleLeader(rt: RenderSurface, p: any, b: any, i: number, top: number, repoName: string) {
  const [x, y] = b.roof
  const parts = (b.path || b.id).split('/').filter((pt: string) => !/^(services|packages|apps|src|features|sources|libsrc)$/i.test(pt))
  const title = (b.name === '.' ? repoName : parts.slice(-2).join('/') || b.name) + (b.split ? ' · ' + b.language : '')
  const w = Math.min(rt.W * .45, (rt.ctx.measureText ? (rt.ctx.font = '700 10px system-ui', rt.ctx.measureText(title).width) : title.length * 6) * .5 + 5)
  const u = clamp(x, w + 4, rt.W - w - 4), v = Math.max(64, top - 82) + i * 22
  if (v > y - 7) return
  rt.path([[x, y], [x, v], [u - w, v], [u + w, v]], null, p.line + 'bb', .58)
  diamond(rt, x, y, 2.5, p.selectWarn)
  rt.label(title, u, v - 7, p.ink, 10, 700)
}

function drawOverviewLeaders(rt: RenderSurface, ordered: any[], byId: Map<string, any>, settings: any, repoName: string) {
  const p = rt.pal()
  const leaders = ordered.filter(b => b.roof[0] > 0 && b.roof[0] < rt.W && b.roof[1] > 58 && b.roof[1] < rt.H)
    .sort((a, b) => b.rank - a.rank || b.h - a.h).slice(0, 3)
    .sort((a, b) => b.cycle.length - a.cycle.length || b.loc - a.loc)
  if (!leaders.length) return
  const top = Math.min(...leaders.map(b => b.roof[1]))
  if (settings.links !== 'none') drawLeaderCycleHubs(rt, leaders, byId)
  for (let i = 0; i < leaders.length; i++) drawSingleLeader(rt, p, leaders[i], i, top, repoName)
}

function drawCalloutRow(
  rt: RenderSurface, p: any, b: any, file: any, fileIdx: number, row: number,
  geom: { center: number[]; u: number; dir: number; anchor: number; right: boolean },
  active: any, hover: any, occupied: number[][], collectPicked: any[]
) {
  if (row < 0 || row > rt.H) return
  const text = file.path.split('/').pop() + ' · ' + file.loc + 'L'
  const width = (rt.ctx.measureText ? (rt.ctx.font = '500 9.3px system-ui, sans-serif', rt.ctx.measureText(text).width) : text.length * 6.1) + 10
  const x0 = geom.right ? geom.anchor - 5 : geom.anchor - width + 5
  const occluded = x0 < 0 || x0 + width > rt.W || row < 60 || row > rt.H - 82 || occupied.some(([l, r, y]) => x0 < r + 6 && x0 + width > l - 6 && Math.abs(row - y) < 21)
  if (!active && occluded) return
  occupied.push([x0, x0 + width, row])
  const pin = geom.u - geom.dir * 21
  rt.path([[geom.center[0] + geom.dir * 24, row + 4], [pin, row]], null, p.muted + '99', .54, [3, 3])
  rt.path([[pin, row], [geom.anchor - geom.dir * 5, row]], null, p.line + 'b8', .61)
  diamond(rt, pin, row, 2.75, p.muted + 'b0')
  rt.badge(text, geom.anchor, row, hover?.floor === fileIdx && hover.id === b.id ? p.selectWarn : p.ink, 500, geom.right)
  if (!rt.svg) collectPicked.push({ id: b.id, floor: fileIdx, ps: [[x0, row - 9], [x0 + width, row - 9], [x0 + width, row + 9], [x0, row + 9]], file: file.path })
}

function drawBuildingCalloutRows(rt: RenderSurface, b: any, active: any, hover: any, settings: any, occupied: number[][], collectPicked: any[]) {
  const p = rt.pal(), n = b.files.length
  if (rt.s * b.h <= 85) return
  const count = Math.max(1, Math.round(n * (active ? settings.cut : 1))), height = rt.s * b.h * rt.cosT / n
  const ends = corner(b).map(rt.project).sort((a, c) => a[0] - c[0])
  const right = rt.W - ends[3][0] > 175 || ends[0][0] < 170
  const [u] = right ? ends[3] : ends[0], dir = right ? 1 : -1, anchor = u + dir * 34
  const center = rt.project([b.x, b.y, .45 * b.h * count / n])
  const rows = fileOrder(b.files.slice(0, count)).slice(0, clamp(Math.ceil(height * count / 80), 1, 6))
  const geom = { center, u, dir, anchor, right }
  for (let index = 0; index < rows.length; index++) {
    const { file, i } = rows[index]
    const row = center[1] + height * count * 1.015 * (index - (rows.length - 1) / 2) / (rows.length + 1) - (index === 0 && rows.length > 1 ? 6 : 0)
    drawCalloutRow(rt, p, b, file, i, row, geom, active, hover, occupied, collectPicked)
  }
}

function drawFocusCallout(rt: RenderSurface, b: any, active: any, activeHubY: number | null, settings: any, repoName: string) {
  const p = rt.pal(), [x, y] = b.roof
  const title = (b.name === '.' ? repoName : b.name) + ' · ' + b.score.grade + ' ' + b.score.aai + ' · ' + b.files.length + 'F'
  const clearance = clamp((b.h / Math.hypot(b.w, b.d) - 1.65) * 18, 0, 26)
  const anchorY = activeHubY !== null && b === active ? Math.min(y - (b.w + b.d) * rt.s * .139, activeHubY - 24) : y - (b.w + b.d) * rt.s * .139
  const top = Math.max(48, Math.min(y - (b.w + b.d) * rt.s * .139 - 27 - clearance, anchorY - 20))
  const left = clamp(x + 36, 12, Math.max(16, rt.W - title.length * 7 - 16))
  rt.path([[x, anchorY], [left - 17, top], [left - 5, top]], null, tone(rt, b), .9)
  rt.badge(title, left, top, tone(rt, b), 750)
  if (!active && b.cycle.length && settings.links !== 'none') rt.label('CYC ×' + b.cycle.length, left, top - 16, p.cycleDeep, 9, 650, 'left')
}

export function drawStaticOverlay(rt: RenderSurface, opts: {
  data: any; network: any; towers: any[]; ordered: any[]; byId: Map<string, any>
  active: any; selected: any; hover: any; settings: any; repoName: string; collectPicked: any[]
}) {
  const { data, network, towers, ordered, byId, active, selected, hover, settings, repoName, collectPicked } = opts
  const hovered = hover && hover.id !== selected && byId.get(hover.id)
  if (hovered) drawHoverOutline(rt, hovered)
  if (active) drawSelection(rt, active, hover, settings)
  const trails = drawConnections(rt, data, network, towers, byId, selected, hover, settings)
  let activeHubY: number | null = null
  if (active && active.cycle.length && settings.links !== 'none') {
    const [rx, ry] = active.roof, hubY = ry - (active.w + active.d) * rt.s * .035 - 6
    if (hubY > 48) { drawCycleHub(rt, rx, hubY, active.cycle.length, true); activeHubY = hubY }
  }
  if (settings.names && !active) drawOverviewLeaders(rt, ordered, byId, settings, repoName)
  const focusTarget = active || hovered
  if (focusTarget) drawFocusCallout(rt, focusTarget, active, activeHubY, settings, repoName)
  const occupied: number[][] = []
  const candidates = active ? [active] : settings.names
    ? ordered.filter(b => b.h * rt.s > 210 && b.w * rt.s > 60 && b.roof[0] > 0 && b.roof[0] < rt.W && b.roof[1] < rt.H - 100).sort((a, b) => b.h - a.h).slice(0, 4)
    : []
  for (const b of candidates) drawBuildingCalloutRows(rt, b, active, hover, settings, occupied, collectPicked)
  return trails
}
