// 架构公理化评分模型（IND / INF / AAI、强连通分量、可达比例与隐性耦合）。
import type {
  Building, CityModel, CommitFrame, FileEdge, ModuleLink, RepoSnapshot, ScoreSummary, TemporalLink,
} from '../shared/types.ts'
import { partition, type ClassifiedFile } from './modules.ts'

const clamp = (x: number) => Math.min(100, Math.max(0, x))
const ramp = (value: number, lo: number, hi: number) => clamp(100 * (value - lo) / (hi - lo)) / 100
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
const unit = (x: number) => Math.min(1, Math.max(0, x))

function score(ind: number, inf: number, ceiling = 100): ScoreSummary {
  const aai = Math.min(ceiling, clamp(ind ** 0.58 * inf ** 0.42))
  const grade = aai >= 88 ? 'S' : aai >= 78 ? 'A' : aai >= 62 ? 'B' : aai >= 42 ? 'C' : 'D'
  return { aai: Math.round(aai), ind: Math.round(ind), inf: Math.round(inf), grade }
}

function finishOrder(nodes: Map<string, any>, out: Map<string, Map<string, any> | Set<string>>) {
  const visited = new Set<string>(), order: string[] = []
  for (const start of nodes.keys()) {
    if (visited.has(start)) continue
    const stack: Array<[string, Iterator<string>]> = [[start, out.get(start)!.keys()]]
    visited.add(start)
    while (stack.length) {
      const [id, it] = stack[stack.length - 1]
      const { done, value } = it.next()
      if (done) { order.push(id); stack.pop() }
      else if (!visited.has(value)) { visited.add(value); stack.push([value, out.get(value)!.keys()]) }
    }
  }
  return { visited, order }
}

function components(nodes: Map<string, any>, out: Map<string, Map<string, any> | Set<string>>, incoming: Map<string, Set<string>>) {
  const { visited, order } = finishOrder(nodes, out)
  let cycles = 0
  const crossDistrict = new Set<string[]>(), groups: string[][] = []
  while (order.length) {
    const root = order.pop()!
    if (!visited.delete(root)) continue
    const group = [root]
    for (let i = 0; i < group.length; i++) for (const id of incoming.get(group[i])!) if (visited.delete(id)) group.push(id)
    groups.push(group)
    if (group.length > 1) {
      cycles++; group.sort()
      if (group.some(id => nodes.get(id).district !== nodes.get(root).district)) crossDistrict.add(group)
      for (const id of group) nodes.get(id).cycle = group
    }
  }
  return { cycles, crossDistrict, groups }
}

function popcount32(word: number): number {
  let x = word - ((word >>> 1) & 0x55555555)
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333)
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24
}

function reachability(nodes: Map<string, any>, groups: string[][], out: Map<string, Map<string, any>>): number {
  const index = new Map([...nodes.keys()].map((id, i) => [id, i]))
  const closures = new Map<string, Uint32Array>(), width = Math.ceil(nodes.size / 32)
  let total = 0
  for (let i = groups.length - 1; i >= 0; i--) {
    const group = groups[i], bits = new Uint32Array(width)
    for (const id of group) {
      const j = index.get(id)!
      bits[j >>> 5] |= 1 << (j & 31)
      for (const to of out.get(id)!.keys()) {
        const other = closures.get(to)
        if (other) for (let k = 0; k < width; k++) bits[k] |= other[k]
      }
    }
    let count = -1
    for (const word of bits) count += popcount32(word)
    for (const id of group) {
      closures.set(id, bits)
      nodes.get(id).reach = count / Math.max(1, nodes.size - 1)
      total += nodes.get(id).reach
    }
  }
  return total / Math.max(1, nodes.size)
}

function cochanges(history: Array<{ paths: string[] }>, nodes: Map<string, any>, byPath: Map<string, string>): TemporalLink[] {
  const pairs = new Map<string, Map<string, number>>()
  for (const { paths } of history) {
    const ids = new Set<string>()
    for (const p of paths) if (byPath.has(p)) ids.add(byPath.get(p)!)
    for (const id of ids) nodes.get(id).churn++
    if (ids.size > 40) continue
    const sorted = [...ids].sort()
    sorted.forEach((from, i) => {
      if (!pairs.has(from)) pairs.set(from, new Map())
      const targets = pairs.get(from)!
      for (let j = i + 1; j < sorted.length; j++) targets.set(sorted[j], (targets.get(sorted[j]) || 0) + 1)
    })
  }
  const result: TemporalLink[] = []
  for (const [from, targets] of pairs) for (const [to, weight] of targets) result.push({ from, to, weight })
  return result
}

function comparePaths(a: string, b: string): number {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) if (a.charCodeAt(i) !== b.charCodeAt(i)) return a.codePointAt(i)! - b.codePointAt(i)!
  return a.length - b.length
}

function countCochangePairs(history: Array<{ paths: string[] }>) {
  const counts = new Map<string, Map<string, number>>(), changes = new Map<string, number>(), frames: string[][] = []
  for (const { paths } of history) {
    const frame = [...new Set(paths)]
    if (frame.length > 40) continue
    frames.push(frame)
    for (const p of frame) changes.set(p, (changes.get(p) || 0) + 1)
  }
  for (const frame of frames) {
    const files = frame.filter(p => (changes.get(p) ?? 0) >= 5).sort(comparePaths)
    for (let i = 0; i < files.length; i++) {
      const a = files[i]
      if (!counts.has(a)) counts.set(a, new Map())
      const targets = counts.get(a)!
      for (let j = i + 1; j < files.length; j++) targets.set(files[j], (targets.get(files[j]) || 0) + 1)
    }
  }
  return { counts, changes }
}

function hiddenCoupling(history: Array<{ paths: string[] }>, byPath: Map<string, string>, out: Map<string, Map<string, ModuleLink>>) {
  const { counts, changes } = countCochangePairs(history)
  const candidates: Array<{ a: string; b: string; shared: number; similarity: number }> = []
  for (const [a, targets] of counts) for (const [b, shared] of targets) {
    const similarity = shared / (changes.get(a)! + changes.get(b)! - shared)
    if (shared >= 5 && similarity >= 0.35) candidates.push({ a, b, shared, similarity })
  }
  candidates.sort((x, y) => y.similarity - x.similarity || y.shared - x.shared || comparePaths(x.a, y.a) || comparePaths(x.b, y.b))
  const strongest = new Map<string, { from: string; to: string; similarity: number }>()
  for (const { a, b, similarity } of candidates.slice(0, 512)) {
    if (!byPath.has(a) || !byPath.has(b)) continue
    const [from, to] = [byPath.get(a)!, byPath.get(b)!].sort()
    if (from === to || out.get(from)!.has(to) || out.get(to)!.has(from)) continue
    const key = from + '\0' + to
    if ((strongest.get(key)?.similarity || 0) < similarity) strongest.set(key, { from, to, similarity })
  }
  const hidden = new Map<string, { count: number; strength: number }>()
  for (const { from, to, similarity } of strongest.values()) {
    for (const id of [from, to]) {
      const h = hidden.get(id) || { count: 0, strength: 0 }
      h.count++; h.strength += similarity; hidden.set(id, h)
    }
  }
  return hidden
}

function internal(files: ClassifiedFile[], edges: FileEdge[]) {
  const count = files.length
  const excluded = new Set(files.filter(f => f.category >= 2).map(f => f.path))
  const eligible = count - excluded.size
  if (!edges.length) return { local: 0, fracture: eligible > 11 ? Math.min(0.55, (eligible - 10) / 18) : 0 }
  const nodes = new Map<string, any>(), out = new Map<string, Set<string>>(), incoming = new Map<string, Set<string>>()
  for (const { path: p } of files) { nodes.set(p, {}); out.set(p, new Set()); incoming.set(p, new Set()) }
  for (const { from, to } of edges) { out.get(from)!.add(to); incoming.get(to)!.add(from) }
  const { groups } = components(nodes, out, incoming)
  const local = sum(groups.map(g => (g.length > 1 ? g.length : 0))) / count
  if (eligible < 5) return { local, fracture: 0 }
  let parts = 0
  const seen = excluded
  for (const id of nodes.keys()) {
    if (seen.has(id)) continue
    parts++
    const stack = [id]
    while (stack.length) {
      const current = stack.pop()!
      if (seen.has(current)) continue
      seen.add(current)
      for (const neighbor of out.get(current)!) stack.push(neighbor)
      for (const neighbor of incoming.get(current)!) stack.push(neighbor)
    }
  }
  return { local, fracture: ramp(parts, 2, eligible + 1) }
}

const kindWeight = [0.25, 0.6, 1, 1.25]
function coupling(out: Map<string, ModuleLink>) {
  const weights = new Map<string, number>()
  let total = 0, stateful = 0
  for (const [id, link] of out) {
    let strength = 0
    const seen = new Set<string>()
    for (const edge of link.edges) {
      const key = edge.from + '\0' + edge.to
      if (seen.has(key)) continue
      seen.add(key)
      const w = (edge as any).weight > 0 ? (edge as any).weight : kindWeight[edge.kind ?? 1] ?? 0.6
      strength += w
      if ((edge.kind ?? 0) >= 2) stateful += w
    }
    weights.set(id, strength); total += strength
  }
  const stateRatio = total ? unit(stateful / total) : 0
  let dispersion = 0
  if (weights.size >= 5) {
    let entropy = 0
    for (const weight of weights.values()) {
      const p = Math.max(weight / Math.max(1e-5, total), 1e-6)
      entropy -= p * Math.log(p)
    }
    dispersion = unit(entropy / Math.log(weights.size)) * ramp(weights.size, 4, 14)
  }
  return { weights, total, stateRatio, dispersion }
}

function information(files: ClassifiedFile[], dispersion: number, fracture: number, heat: number) {
  const values = files.map(f => (f.cognitivePeak != null ? f.cognitive ?? f.cognitivePeak : f.cognitiveTotal ?? f.cognitive ?? f.complexity ?? 0)).sort((a, b) => a - b)
  const p95 = values[Math.ceil(0.95 * values.length) - 1]
  const cost = (x: number) => ramp(x, 20, 75)
  const tail = 0.55 * cost(p95) + 0.45 * sum(values.map(cost)) / values.length
  const sizes = files.map(f => f.loc || 0).sort((a, b) => a - b)
  const max = sizes.at(-1) ?? 0, n = sizes.length
  const gini = sum(sizes.map((x, i) => (2 * i + 1 - n) * x)) / Math.max(1, n * sum(sizes))
  const size = 0.76 * ramp(max, 800, 2500) + 0.24 * ramp(gini, 0.48, 0.9) * ramp(max, 600, 1500)
  const cohesion = (fracture + dispersion) / 2
  const hotspot = unit(tail + 0.25 * size) * unit(heat)
  const inf = clamp(100 * (1 - 0.38 * tail - 0.26 * size - 0.20 * cohesion - 0.16 * hotspot))
  return { inf, tail, size, cohesion, hotspot, p95, max }
}

function primaryIssue(m: any, cycleSize: number): string {
  if (m.flags & 1) return 'Cross-district SCC (' + cycleSize + ')'
  if (m.flags & 2) return 'Intra-district SCC (' + cycleSize + ')'
  const large = 'God-file ' + (m.max / 1000).toFixed(1) + 'K SLOC'
  if (m.flags & 4) return large
  const candidates: Array<[number, string]> = [
    [m.tail, 'Cognitive tail P95=' + m.p95], [m.size, large], [m.temporal, 'Hidden temporal coupling'],
    [m.propagation, m.state >= 0.35 ? 'Mutable state leak' : 'High propagation fan-out'],
    [m.cohesion, 'Cohesion fracture'], [m.hotspot, 'Churn complexity hotspot'], [m.drift, 'Main-sequence drift'],
  ]
  const [value, label] = candidates.reduce((a, b) => (a[0] > b[0] ? a : b))
  return value >= 0.25 ? label : 'Balanced axiomatic module'
}

function computeCyclePenalty(cycle: string[], cross: boolean, local: number, nodes: Map<string, any>, weights: Map<string, number>, total: number, incoming: Set<string>, issues: string[]) {
  if (!cycle.length) return { knot: 0.28 * local, flags: 0, share: 0, reciprocal: false }
  let inside = 0, reciprocal = false
  for (const [id, weight] of weights) {
    if (nodes.get(id).cycle === cycle) inside += weight
    if (incoming.has(id)) reciprocal = true
  }
  const share = total ? inside / total : 1
  let knot: number, flags = 0
  if (!reciprocal && cycle.length >= 9 && share < 0.55) knot = Math.min(0.32, 0.1 + 0.22 * share)
  else {
    const base = reciprocal ? 0.56 : 0.42
    knot = unit(Math.min(base + 0.14 * Math.log(cycle.length), reciprocal ? 0.92 : 0.86) + (cross ? 0.16 : 0) + 0.14 * share)
    flags = cross ? 1 : 2
  }
  issues.push((cross ? '跨区' : '区内') + '循环依赖 · ' + cycle.length + ' 个模块互相可达')
  return { knot, flags, share, reciprocal }
}

function appendModuleIssues(issues: string[], p: {
  fanOut: number; fanIn: number; hiddenCount: number; state: number; stateRatio: number
  mutable: number; p95: number; max: number; hotspot: number; churn: number; cohesion: number; drift: number
}) {
  if (p.fanOut >= 6) issues.push('依赖面过宽 · 直接引用 ' + p.fanOut + ' 个模块')
  if (p.fanIn >= 6) issues.push('变更影响面大 · ' + p.fanIn + ' 个模块直接引用此处')
  if (p.hiddenCount) issues.push('隐性耦合 · 与 ' + p.hiddenCount + ' 个无直接依赖的模块频繁同改')
  if (p.state >= 0.35) issues.push(p.stateRatio >= 0.35 ? '可变状态依赖 · 占对外依赖权重的 ' + Math.round(100 * p.stateRatio) + '%' : '可变状态密集 · 共 ' + p.mutable + ' 处可变声明')
  if (p.p95 >= 30) issues.push('复杂度长尾 · 文件复杂度 P95 为 ' + p.p95)
  if (p.max >= 800) issues.push('超大文件 · 文件最大行数为 ' + p.max)
  if (p.hotspot >= 0.25) issues.push('高复杂度热点 · 近期有 ' + p.churn + ' 次提交改动')
  if (p.cohesion >= 0.25) issues.push('内聚性偏低 · 文件分组或对外依赖分散')
  if (p.drift >= 0.25) issues.push('主序列偏离 · 抽象度与依赖方向失衡')
}

function summarizeFiles(files: ClassifiedFile[]) {
  const languages = new Map<string, number>()
  let mutable = 0, abstracts = 0, declarations = 0
  for (const f of files) {
    mutable += f.leaks ?? f.mutable ?? 0
    abstracts += f.abstracts ?? 0
    declarations += f.declarations ?? f.symbols ?? 0
    const lang = f.language || 'Unknown'
    languages.set(lang, (languages.get(lang) || 0) + Math.max(1, f.loc))
  }
  const primaryLang = [...languages].sort((a, c) => c[1] - a[1])[0][0]
  return { mutable, abstracts, declarations, primaryLang }
}

function evaluate(
  b: any, cross: boolean, nodes: Map<string, any>, out: Map<string, ModuleLink>, incoming: Set<string>,
  hidden: { count: number; strength: number }, localEdges: FileEdge[], heat: number
) {
  const { files, cycle, churn, issues } = b
  const fanOut = out.size, fanIn = incoming.size
  Object.assign(b, { fanOut, fanIn, heat })
  const { mutable, abstracts, declarations, primaryLang } = summarizeFiles(files)
  b.language ??= primaryLang
  const { local, fracture } = internal(files, localEdges)
  const { weights, total, stateRatio, dispersion } = coupling(out)
  const { inf, tail, size, cohesion, hotspot, max, p95 } = information(files, dispersion, fracture, heat)
  const cyc = computeCyclePenalty(cycle, cross, local, nodes, weights, total, incoming, issues)
  const scale = nodes.size < 4 ? 0.45 : 1
  const product = unit(Math.log1p(Math.max(0, fanIn * fanOut - 4) ** 0.65) / 5.2)
  const state = Math.max(stateRatio, ramp(mutable / files.length, 1.5, 9.5))
  const propagation = scale * (0.4 * ramp(b.reach, 0.24, 0.89) + 0.3 * product + 0.3 * state)
  const instability = fanOut / Math.max(1, fanOut + fanIn)
  const abstraction = declarations ? unit(abstracts / declarations) : 0
  const distance = Math.abs(instability + abstraction - 1)
  const drift = scale * ramp(distance, 0.32, 1) * (!fanIn && !fanOut ? 0 : fanIn && fanOut ? 0.75 : 0.2)
  const temporal = unit(hidden.strength * 0.55)
  const ind = clamp(100 * (1 - 0.46 * cyc.knot - 0.28 * propagation - 0.11 * drift - 0.15 * temporal))
  const flags = cyc.flags | (max >= 2000 && p95 > 40 ? 4 : 0)
  const ceiling = Math.min(flags & 1 ? 61 : flags & 2 ? 77 : 100, flags & 4 ? 68 : 100)
  appendModuleIssues(issues, { fanOut, fanIn, hiddenCount: hidden.count, state, stateRatio, mutable, p95, max, hotspot, churn, cohesion, drift })
  b.metrics = {
    ind, inf, knot: cyc.knot, propagation, drift, temporal, tail, size, cohesion, hotspot, flags, ceiling,
    local, share: cyc.share, reciprocal: cyc.reciprocal, stateRatio, state, instability, abstraction, distance, fracture, dispersion, p95, max,
  }
  b.metrics.primary = primaryIssue(b.metrics, cycle.length)
  b.score = score(ind, inf, ceiling)
}

function repositoryScore(buildings: Building[], reach: number): ScoreSummary {
  if (!buildings.length) return score(0, 0)
  const weights = buildings.map(b => Math.sqrt(Math.max(10, b.loc)))
  const total = sum(weights)
  const share = (bit: number) => sum(buildings.map((b, i) => ((b.metrics.flags ?? 0) & bit ? weights[i] : 0))) / total
  const cross = share(1), within = share(2), large = share(4)
  const ceiling = Math.min(
    cross >= 0.35 ? 61 : Math.max(62, 100 - 95 * cross),
    within >= 0.4 ? 77 : Math.max(78, 100 - 55 * within),
    large >= 0.4 ? 72 : Math.max(73, 100 - 65 * large),
    cross >= 0.5 && large >= 0.5 ? 39 : 100
  )
  const aggregate = (key: 'ind' | 'inf') =>
    0.6 * sum(buildings.map((b, i) => weights[i] * (b.metrics[key] ?? 0))) / total +
    0.4 * total / sum(buildings.map((b, i) => weights[i] / Math.max(5, b.metrics[key] ?? 0)))
  return score(clamp(aggregate('ind') - Math.min(20, 24 * Math.max(0, reach - 0.42))), clamp(aggregate('inf')), ceiling)
}

function collectHistoryCommits(history: CommitFrame[]) {
  const changes = new Map<string, number>(), lastChange = new Map<string, number>()
  const commits: Array<{ paths: string[] }> = []
  let peak = 1
  for (const { paths = [], batches } of history) {
    const batchGroups = batches ? batches.map(ids => ids.map(i => paths[i])) : [paths]
    for (const group of batchGroups) {
      commits.push({ paths: group })
      for (const p of new Set(group)) {
        const count = (changes.get(p) || 0) + 1
        changes.set(p, count); lastChange.set(p, commits.length)
        peak = Math.max(peak, count)
      }
    }
  }
  return { commits, changes, lastChange, norm: Math.max(1, Math.log1p(peak)) }
}

export interface ModelOptions {
  compact?: boolean
  manifestEntries?: boolean
}

export function model(
  snapshot: RepoSnapshot, history: CommitFrame[] = [], includeTypes = true,
  { compact = true, manifestEntries = false }: ModelOptions = {}
): CityModel {
  const localEdges = new Map<string, FileEdge[]>(), nodes = new Map<string, any>(), byPath = new Map<string, string>()
  const out = new Map<string, Map<string, ModuleLink>>(), incoming = new Map<string, Set<string>>()
  for (const group of partition(snapshot.files, snapshot.name, compact)) {
    const { id, files } = group
    nodes.set(id, { ...group, loc: files.reduce((n, f) => n + (f.loc || 0), 0), cycle: [], issues: [], churn: 0 })
    out.set(id, new Map()); incoming.set(id, new Set()); localEdges.set(id, [])
    for (const f of files) byPath.set(f.path, id)
  }
  const links: ModuleLink[] = []
  let edgeCount = 0
  for (const e of snapshot.edges) {
    if ((!includeTypes && e.type) || (e.manifestEntry !== undefined && e.manifestEntry !== manifestEntries)) continue
    const from = byPath.get(e.from), to = byPath.get(e.to)
    if (!from || !to) continue
    edgeCount++
    if (from === to) { if (e.from !== e.to) localEdges.get(from)!.push(e); continue }
    const targets = out.get(from)!
    if (!targets.has(to)) {
      const link: ModuleLink = { from, to, weight: 0, edges: [] }
      targets.set(to, link); incoming.get(to)!.add(from); links.push(link)
    }
    targets.get(to)!.edges.push(e); targets.get(to)!.weight++
  }
  const { cycles, crossDistrict, groups } = components(nodes, out, incoming)
  const reach = reachability(nodes, groups, out)
  const { commits, changes, lastChange, norm } = collectHistoryCommits(history)
  const temporal = cochanges(commits, nodes, byPath)
  const hidden = hiddenCoupling(commits, byPath, out)
  const buildings: Building[] = [...nodes.values()]
  for (const b of buildings) {
    let heat = 0
    b.files = b.files.map((file: any) => {
      const edits = changes.get(file.path) || 0
      const recency = (lastChange.get(file.path) || 0) / Math.max(1, commits.length)
      const temperature = .62 * Math.log1p(edits) / norm + .38 * recency ** 2
      heat = Math.max(heat, temperature)
      return { ...file, edits, temperature }
    })
    evaluate(b, crossDistrict.has(b.cycle), nodes, out.get(b.id)!, incoming.get(b.id)!, hidden.get(b.id) || { count: 0, strength: 0 }, localEdges.get(b.id)!, heat)
  }
  return { buildings, links, edgeCount, temporal, cycles, byPath, score: repositoryScore(buildings, reach) }
}
