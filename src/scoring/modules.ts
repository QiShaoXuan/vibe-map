// 目录到建筑模块与街区的分区、拆楼与压缩合并逻辑。
import { family } from '../city/architecture.ts'
import type { ArchFamily, FileFact } from '../shared/types.ts'

export interface ClassifiedFile extends FileFact {
  category: number
  weight: number
}

export interface PartitionedModule {
  id: string
  path: string
  name: string
  language: string
  files: ClassifiedFile[]
  sidecar: boolean
  district: string
  districtPriority?: number
  districtLabel?: string
  priority: number
  split: boolean
  moduleCount: number
}

const dir = (filePath: string) => (filePath.includes('/') ? filePath.slice(0, filePath.lastIndexOf('/')) : '.')
const manifest = /^(?:package\.json|Cargo\.toml|go\.mod|Package\.swift|pyproject\.toml|pom\.xml|build\.gradle(?:\.kts)?|.+\.[cf]sproj)$/
const weights = [1, 1, .065, .04, .52, .4, .001, .001]

function classify(f: FileFact): ClassifiedFile {
  const filePath = f.path
  const language = /\.tsx$/i.test(filePath) ? 'TSX' : /\.scss$/i.test(filePath) ? 'SCSS' : f.language || 'Unknown'
  const category = /(?:^|\/)(?:tests|__tests__)\//.test(filePath) || /(?:_test\.|\.test\.|\.spec\.|_tests\.rs$)[^/]*$/.test(filePath) ? 4 :
    /^(JSON|TOML|YAML|XML|INI)$/.test(language) ? 2 :
    /^(Markdown|Text|AsciiDoc)$/.test(language) ? 3 :
    /^(Shell|Dockerfile|Makefile|SQL)$/.test(language) ? 5 :
    /^(HTML|CSS|SCSS|Vue|Svelte|Sass|Less)$/.test(language) ? 1 :
    /^(Unknown|SVG|Other)$/.test(language) ? 7 : 0
  const weight = (/(?:\.lock|\.svg)$|(?:^|\/)package-lock\.json$/i.test(filePath) ? .001 : weights[category]) *
    (/(?:^|\/)(vendor|third_party|third-party)\//.test(filePath) ? .035 : 1)
  return { ...f, language, category, weight }
}

const size = (f: FileFact) => Math.min(f.bytes ?? (f.loc || 0) * 46, 262144)
const round = Math.fround

function priority(lists: ClassifiedFile[][]): number {
  let w = 0, bytes = 0
  for (const files of lists) {
    let count = 0, sizeSum = 0
    for (const f of files) {
      const weight = round(f.weight)
      count = round(count + weight)
      sizeSum = round(sizeSum + round(weight * size(f)))
    }
    w = round(w + count)
    bytes = round(bytes + sizeSum)
  }
  const modules = lists.length
  return round(2 * round(Math.sqrt(round(w / modules))) + round(Math.sqrt(round(bytes / modules) / 1024)))
}

function compare(a: string, b: string): number {
  for (let i = 0; i < a.length && i < b.length; i++) {
    const x = a.codePointAt(i)!, y = b.codePointAt(i)!
    if (x !== y) return x - y
    if (x > 65535) i++
  }
  return a.length - b.length
}

const rawPath = (p: string) => (p === '.' ? '' : p)
const basename = (p: string, project: string) => {
  const base = rawPath(p).replace(/\/src$/, '')
  return !base || base === 'src' ? project : base.split('/').at(-1)!
}
const containers = new Set(['apps', 'crates', 'packages', 'services'])
const wrappers = new Set(['src', 'source', 'lib', 'internal'])

function boundaries(filePath: string, roots: Set<string>): [string, string] {
  let primary = '', secondary = '', prefix = '', container = false
  for (const part of filePath.split('/')) {
    prefix = prefix ? prefix + '/' + part : part
    if (/^(vendor|third_party|third-party)$/.test(part)) return [prefix, prefix]
    if (container || roots.has(prefix)) {
      primary = prefix
      secondary = ''
    } else if (!secondary && !wrappers.has(part)) secondary = prefix
    container = containers.has(part)
  }
  primary ||= secondary || filePath
  return [primary, secondary || primary]
}

function increment(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) || 0) + 1)
}

function districtKeys(folders: Map<string, ClassifiedFile[]>, roots: Set<string>): Map<string, string> {
  const pairs = new Map<string, [string, string]>(), parents = new Map<string, number>(), children = new Map<string, number>()
  for (const p of folders.keys()) {
    const pair = boundaries(p, roots)
    pairs.set(p, pair)
    increment(parents, pair[0])
    increment(children, pair[1])
  }
  const keys = new Map<string, string>()
  for (const [p, [parent, sub]] of pairs) {
    keys.set(p, (parents.get(parent) ?? 0) > 32 && (children.get(sub) ?? 0) >= 8 ? sub : parent)
  }
  return keys
}

const styleNames: Record<ArchFamily, string> = {
  glass: 'SKIN', bauhaus: 'BAUHAUS', cyber: 'CYBERPUNK', deco: 'ART DECO',
  pagoda: 'DOUGONG', sukiya: 'SUKIYA', helix: 'HELIX', dome: 'GEODESIC', future: 'FUTURIST',
  gothic: 'GOTHIC', rotunda: 'ROTUNDA', meru: 'MERU',
}

const byBuilding = (a: PartitionedModule, b: PartitionedModule) =>
  b.priority - a.priority || compare(rawPath(a.path), rawPath(b.path)) || compare(a.name, b.name)

interface DistrictBucket {
  id: string
  items: PartitionedModule[]
  priority: number
  label?: string
}

function districtsFor(all: PartitionedModule[], project: string, limit: boolean): DistrictBucket[] {
  const districts = new Map<string, DistrictBucket>()
  for (const b of all) {
    const id = b.district
    if (!districts.has(id)) districts.set(id, { id, items: [], priority: 0 })
    districts.get(id)!.items.push(b)
  }
  const ordered = [...districts.values()]
  for (const d of ordered) {
    d.items.sort((a, b) => compare(rawPath(a.path), rawPath(b.path)))
    for (const b of d.items) d.priority = round(d.priority + b.priority)
  }
  ordered.sort((a, b) => b.priority - a.priority || compare(rawPath(a.id), rawPath(b.id)))
  if (limit && ordered.length > 40) {
    const rest = ordered.splice(40)
    let root = ordered.find(d => d.id === '.')
    if (!root) {
      root = { id: '.', items: [], priority: 0 }
      ordered.push(root)
    }
    for (const d of rest) for (const b of d.items) root.items.push(b)
  }
  const counts = new Map<string, number>()
  for (const d of ordered) {
    d.label = basename(d.id, project).toUpperCase()
    increment(counts, d.label)
  }
  for (const d of ordered) {
    if ((counts.get(d.label!) ?? 0) > 1) d.label = rawPath(d.id).toUpperCase() || '/'
    for (const b of d.items) {
      b.district = d.id
      b.districtPriority = d.priority
      b.districtLabel = d.label
    }
  }
  return ordered
}

function compact(all: PartitionedModule[], districts: DistrictBucket[]): PartitionedModule[] {
  if (all.length <= 208) return all
  const keep = new Set<PartitionedModule>(), candidates: PartitionedModule[] = [], result: PartitionedModule[] = []
  for (const d of districts) {
    d.items.sort(byBuilding)
    keep.add(d.items[0])
    for (let i = 1; i < d.items.length; i++) candidates.push(d.items[i])
  }
  candidates.sort((a, b) => b.priority - a.priority)
  for (const b of candidates) {
    if (keep.size === 208) break
    keep.add(b)
  }
  for (const d of districts) {
    const groups = new Map<string, PartitionedModule[]>()
    const items = d.items.filter(b => keep.has(b))
    for (const b of d.items) {
      if (keep.has(b)) continue
      const style = styleNames[family(b.language)]
      if (!groups.has(style)) groups.set(style, [])
      groups.get(style)!.push(b)
    }
    for (const [style, group] of groups) {
      const first = group[0], moduleCount = group.length
      if (moduleCount === 1) { items.push(first); continue }
      const files = group.flatMap(b => b.files)
      items.push({
        ...first, id: d.id + ' · ' + style + ' · …', path: d.id, files, moduleCount,
        name: d.label + ' · ' + style + ' ×' + moduleCount, priority: priority(group.map(b => b.files)),
      })
    }
    for (const b of items.sort(byBuilding)) result.push(b)
  }
  return result
}

export function partition(files: FileFact[], project = '.', limit = true): PartitionedModule[] {
  const folders = new Map<string, ClassifiedFile[]>(), roots = new Set<string>(), all: PartitionedModule[] = []
  for (const raw of files) {
    const p = dir(raw.path)
    if (manifest.test(raw.path.split('/').at(-1)!)) roots.add(p)
    if (!folders.has(p)) folders.set(p, [])
    folders.get(p)!.push(classify(raw))
  }
  const keys = districtKeys(folders, roots)
  for (const [p, list] of folders) {
    const langs = new Map<string, ClassifiedFile[]>(), extra: ClassifiedFile[] = []
    for (const f of list) {
      if (!(0x33 & (1 << f.category))) { extra.push(f); continue }
      if (!langs.has(f.language)) langs.set(f.language, [])
      langs.get(f.language)!.push(f)
    }
    const sidecar = !langs.size
    const representative = sidecar
      ? extra.reduce((a, b) => (a.weight * (size(a) + 1024) >= b.weight * (size(b) + 1024) ? a : b))
      : null
    if (sidecar && representative) langs.set(representative.language, [])
    const sorted = [...langs].map(([lang, listFiles]) => [lang, listFiles, priority([listFiles])] as const)
      .sort((a, b) => b[2] - a[2] || compare(a[0], b[0]))
    sorted[0][1].push(...extra)
    const split = sorted.length > 1
    for (const [language, listFiles] of sorted) {
      const file = representative?.path.split('/').pop()
      const suffix = split ? ' · ' + language : file && manifest.test(file) ? ' · ' + file : ''
      all.push({
        id: split ? p + suffix : p, path: p, name: basename(p, project) + suffix, language,
        files: listFiles, sidecar, district: keys.get(p)!, priority: priority([listFiles]), split, moduleCount: 1,
      })
    }
  }
  const districts = districtsFor(all, project, limit)
  const result = limit ? compact(all, districts) : all
  const used = new Set<string>()
  for (const b of result) {
    while (used.has(b.id) || (b.id !== b.path && folders.has(b.id))) b.id += ' ·'
    used.add(b.id)
  }
  return result
}
