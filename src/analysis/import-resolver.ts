// 跨文件导入路径解析与依赖强度分类：纯基于内存快照，不访问宿主文件系统。
import { posix as path } from 'node:path'
import type { FileAnalysis, FileEdge } from '../shared/types.ts'

const webExt = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.json']
const extByLanguage: Record<string, string[]> = {
  Python: ['.py', '.pyi'], Java: ['.java'], Kotlin: ['.kt', '.java'], Scala: ['.scala', '.java'],
  Swift: ['.swift'], Rust: ['.rs'], Ruby: ['.rb'], CSS: ['.css', '.scss', '.less'],
  Lua: ['.lua'], 'C#': ['.cs'], Shell: ['.sh'], PHP: ['.php'], Dart: ['.dart'],
}
const commonNames = new Set(['types', 'utils', 'error', 'proto', 'common', 'config', 'errors', 'tokens', 'camera', 'schema', 'constants', 'palette', 'i18n'])
const ignoredReceivers = new Set(['mod', 'lib', 'api', 'main', 'test', 'index', 'types', 'utils', 'state', 'store', 'hooks', 'tests', 'config', 'client', 'common', 'shared', 'errors', 'helpers', 'constants'])

type ResolvedTarget = string | { to: string; manifestEntry: true; index?: string } | undefined

interface RepoIndex {
  files: Map<string, FileAnalysis>
  modules: Map<string, { dir: string; entries: Record<string, string | undefined> }>
  aliases: Map<string, Array<[string, Array<[string, string[]]>]>>
  swift: Map<string, string>
  suffixes: Map<string, string>
  packageMembers: Map<string, string | null>
}

function ancestors(dir: string): string[] {
  const dirs: string[] = []
  for (;;) { dirs.push(dir); const next = path.dirname(dir); if (next === dir) return dirs; dir = next }
}

function matchAlias(ref: string, pattern: string): string | undefined {
  const i = pattern.indexOf('*')
  if (i < 0) return pattern === ref ? '' : undefined
  const head = pattern.slice(0, i), tail = pattern.slice(i + 1)
  if (ref.startsWith(head) && ref.endsWith(tail)) return ref.slice(i, ref.length - tail.length)
}

function indexSuffixes(suffixes: Map<string, string>, file: string, key: string) {
  for (let index = 0; index >= 0;) {
    const suffix = key.slice(index), old = suffixes.get(suffix)
    if (!old || file < old) suffixes.set(suffix, file)
    const sep = key.indexOf('/', index)
    index = sep < 0 ? -1 : sep + 1
  }
}

const suffixLanguages = new Set(['Java', 'Scala', 'Kotlin', 'Go', 'C', 'C++', 'Objective-C', 'C#', 'PHP', 'Ruby'])

function indexSingleFile(idx: RepoIndex, file: string, analysis: FileAnalysis) {
  const { config, language, packageName, packageSymbols } = analysis, dir = path.dirname(file)
  if (packageName) for (const name of packageSymbols || []) {
    const key = packageName + '.' + name
    idx.packageMembers.set(key, idx.packageMembers.has(key) ? null : file)
  }
  if (config?.name) idx.modules.set(config.name, { dir, entries: config.entries || {} })
  if (config?.aliases) {
    if (!idx.aliases.has(dir)) idx.aliases.set(dir, [])
    idx.aliases.get(dir)!.push([path.join(dir, config.base || '.'), Object.entries(config.aliases).sort((a, b) => b[0].length - a[0].length)])
  }
  if (language === 'Swift') {
    const name = file.match(/(?:^|\/)Sources\/([^/]+)\//)?.[1], old = name ? idx.swift.get(name) : undefined
    if (name && (!old || file.split('/').length < old.split('/').length || (file.split('/').length === old.split('/').length && file < old))) idx.swift.set(name, file)
  }
  if (suffixLanguages.has(language)) indexSuffixes(idx.suffixes, file, language === 'Go' ? dir : file)
}

function buildIndex(files: Map<string, FileAnalysis>): RepoIndex {
  const idx: RepoIndex = { files, modules: new Map(), aliases: new Map(), swift: new Map(), suffixes: new Map(), packageMembers: new Map() }
  for (const [file, analysis] of files) indexSingleFile(idx, file, analysis)
  return idx
}

function lookupCandidate(files: Map<string, FileAnalysis>, language: string, candidate: string): string | undefined {
  const ext = extByLanguage[language] || webExt, key = path.normalize(candidate)
  if (files.has(key)) return key
  if (/\.[cm]?jsx?$/.test(key)) {
    const tsKey = key.replace(/\.([cm]?)js(x?)$/, '.$1ts$2')
    if (files.has(tsKey)) return tsKey
    if (files.has(tsKey + 'x')) return tsKey + 'x'
  }
  for (const s of ext) if (files.has(key + s)) return key + s
  const entry = language === 'Python' ? '__init__' : language === 'Rust' ? 'mod' : 'index'
  for (const s of ext) { const index = path.join(key, entry + s); if (files.has(index)) return index }
}

function resolvePython(idx: RepoIndex, ref: string, dirs: string[]): ResolvedTarget {
  const depth = ref.match(/^\.+/)?.[0].length || 0, parts = ref.slice(depth).split('.')
  for (const root of depth ? [dirs[depth - 1]] : ['.', 'src', dirs[0]]) {
    if (!root) continue
    const key = path.join(root, ...parts)
    const found = lookupCandidate(idx.files, 'Python', key) || (parts.length > 1 ? lookupCandidate(idx.files, 'Python', path.dirname(key)) : undefined)
    if (found) return found
  }
}

function resolveRust(idx: RepoIndex, from: string, ref: string, dirs: string[]): ResolvedTarget {
  const parts = ref.split('::'), filename = path.basename(from, '.rs'), dir = dirs[0]
  let root = ['main', 'lib', 'mod'].includes(filename) ? dir : path.join(dir, filename)
  if (parts[0] === 'crate') { parts.shift(); root = dirs.find(d => path.basename(d) === 'src') || '.' }
  else if (parts[0] === 'self') parts.shift()
  else if (parts[0] === 'super') { while (parts[0] === 'super') { parts.shift(); root = path.dirname(root) } }
  else root = dirs.find(d => path.basename(d) === 'src') || dir
  while (parts.length) {
    const found = lookupCandidate(idx.files, 'Rust', path.join(root, ...parts))
    if (found) return found
    parts.pop()
  }
}

function resolveJvmOrCSharp(idx: RepoIndex, language: string, ref: string): ResolvedTarget {
  const ext = extByLanguage[language] || webExt, parts = ref.split('.')
  while (parts.length) {
    if (language !== 'Scala' && idx.packageMembers.has(parts.join('.'))) return idx.packageMembers.get(parts.join('.')) ?? undefined
    const key = parts.join('/')
    for (const s of ext) if (idx.suffixes.has(key + s)) return idx.suffixes.get(key + s)
    parts.pop()
  }
}

function resolveNonWebRef(idx: RepoIndex, from: string, language: string, ref: string, dirs: string[]): { handled: boolean; target?: ResolvedTarget } {
  if (language === 'Swift') return { handled: true, target: idx.swift.get(ref.split('.')[0]) }
  if (language === 'Python') return { handled: true, target: resolvePython(idx, ref, dirs) }
  if (language === 'Rust') return { handled: true, target: resolveRust(idx, from, ref, dirs) }
  if (language === 'Go') {
    const parts = ref.split('/')
    while (parts.length) { const found = idx.suffixes.get(parts.join('/')); if (found?.endsWith('.go')) return { handled: true, target: found }; parts.shift() }
    return { handled: true }
  }
  if (['Java', 'Kotlin', 'Scala', 'C#'].includes(language)) return { handled: true, target: resolveJvmOrCSharp(idx, language, ref) }
  if (['C', 'C++', 'Objective-C'].includes(language)) return { handled: true, target: lookupCandidate(idx.files, language, path.join(dirs[0], ref)) || idx.suffixes.get(ref) }
  return { handled: false }
}

function tryAliasTargets(idx: RepoIndex, language: string, base: string, targets: unknown, value: string): string | undefined {
  if (!Array.isArray(targets)) return
  for (const target of targets) {
    if (typeof target !== 'string') continue
    const found = lookupCandidate(idx.files, language, path.join(base, target.replace('*', () => value)))
    if (found) return found
  }
}

function resolveAliasTarget(idx: RepoIndex, language: string, ref: string, dirs: string[]): string | undefined {
  for (const d of dirs) for (const [base, patterns] of idx.aliases.get(d) || []) for (const [pattern, targets] of patterns) {
    const value = matchAlias(ref, pattern)
    const found = value === undefined ? undefined : tryAliasTargets(idx, language, base, targets, value)
    if (found) return found
  }
}

function resolvePackageEntries(lookup: (c: string) => string | undefined, pkg: { dir: string; entries: Record<string, string | undefined> }, sub: string): ResolvedTarget {
  for (const [pattern, target] of Object.entries(pkg.entries)) {
    const star = target ? matchAlias(sub ? './' + sub : '.', pattern) : undefined
    const found = star !== undefined ? lookup(path.join(pkg.dir, target!.replace('*', () => star))) : undefined
    if (!found) continue
    if (!sub && !/^index\.[cm]?[jt]sx?$/.test(path.basename(found))) {
      return { to: found, manifestEntry: true, index: lookup(path.join(pkg.dir, 'src/index')) || lookup(path.join(pkg.dir, 'index')) }
    }
    return found
  }
}

function resolvePackageAndAlias(idx: RepoIndex, language: string, ref: string, dirs: string[]): ResolvedTarget {
  const lookup = (c: string) => lookupCandidate(idx.files, language, c)
  const aliased = resolveAliasTarget(idx, language, ref, dirs)
  if (aliased) return aliased
  if (/^(?:@|~|src)\//.test(ref)) {
    const local = ref.slice(ref.indexOf('/') + 1)
    for (const d of dirs) { const found = lookup(path.join(d, 'src', local)); if (found) return found }
    return lookup(local)
  }
  const tokens = ref.split('/'), name = tokens.splice(0, ref.startsWith('@') ? 2 : 1).join('/')
  const pkg = idx.modules.get(name), sub = tokens.join('/')
  const matched = pkg ? resolvePackageEntries(lookup, pkg, sub) : undefined
  if (matched) return matched
  const base = name.split('/').at(-1)!
  for (const root of pkg ? [pkg.dir] : ['packages/' + base, 'libs/' + base, 'apps/' + base]) {
    const found = lookup(path.join(root, 'src', sub)) || lookup(path.join(root, sub))
    if (found) return found
  }
}

function resolveRef(idx: RepoIndex, from: string, language: string, ref: string, dirs: string[]): ResolvedTarget {
  const nonWeb = resolveNonWebRef(idx, from, language, ref, dirs)
  if (nonWeb.handled) return nonWeb.target
  const dir = dirs[0], ext = extByLanguage[language] || webExt
  const lookup = (c: string) => lookupCandidate(idx.files, language, c)
  if (ref.startsWith('.')) return lookup(path.join(dir, ref))
  if (ref.startsWith('/')) return lookup(ref.slice(1))
  if (language === 'PHP' || language === 'Ruby') {
    const direct = lookup(path.join(dir, ref)) || lookup(ref) || lookup(path.join('lib', ref)) || lookup(path.join('src', ref))
    if (direct) return direct
    const parts = ref.split('/')
    while (parts.length) {
      const key = parts.join('/')
      for (const s of ext) if (idx.suffixes.has(key + s)) return idx.suffixes.get(key + s)
      parts.shift()
    }
    return
  }
  if (['Shell', 'Zig', 'Dart', 'Lua', 'CSS'].includes(language)) return lookup(path.join(dir, ref)) || lookup(ref)
  return resolvePackageAndAlias(idx, language, ref, dirs)
}

function countSymbolMatches(names: Set<string> | undefined, stem: string, definitions?: Set<string>): number {
  let count = 0
  for (const name of names ?? []) {
    const parts = name.replace(/!$/, '').split(/::|\./)
    if (definitions?.has(parts.at(-1)!) || (parts.at(-2) === stem && stem.length >= 3 && !ignoredReceivers.has(stem))) count++
  }
  return count
}

function classifyReference(from: string, to: string, ref: string, source: FileAnalysis, target: FileAnalysis) {
  const stem = path.basename(to, path.extname(to)), common = commonNames.has(stem.toLowerCase())
  const internal = !common && path.dirname(from) !== path.dirname(to) && /super::super::|\/(?:internal|private)\//.test(ref)
  const calls = countSymbolMatches(source.calls, stem, target.definitions)
  const writes = countSymbolMatches(source.writes, stem, target.definitions)
  const kind = internal ? 3 : writes ? 2 : calls ? (target.leaks >= 4 ? 2 : 1) : common || (target.declarations && target.abstracts / target.declarations >= 0.35) ? 0 : 1
  return { kind, calls, writes, common }
}

function recordResolvedTargets(
  from: string, ref: string, type: boolean, line: number, resolved: ResolvedTarget, source: FileAnalysis,
  files: Map<string, FileAnalysis>, evidence: Map<string, any>, incoming: Map<string, number>, edges: FileEdge[]
) {
  const targets = typeof resolved === 'object' && resolved?.manifestEntry ? [resolved.to, resolved.index] : [typeof resolved === 'string' ? resolved : undefined]
  for (const to of targets) {
    if (!to || to === from) continue
    const pairKey = from + '\0' + to
    let pair = evidence.get(pairKey)
    if (!pair) {
      pair = { ...classifyReference(from, to, ref, source, files.get(to)!), from, to, refs: [] }
      evidence.set(pairKey, pair)
      incoming.set(to, (incoming.get(to) ?? 0) + 1)
    }
    const edge: FileEdge = { from, to, type, line, kind: pair.kind }
    if (typeof resolved === 'object' && resolved?.manifestEntry) edge.manifestEntry = to === resolved.to
    pair.refs.push(edge); edges.push(edge)
  }
}

function finalizeEdgeEvidence(evidence: Map<string, any>, incoming: Map<string, number>) {
  for (const { from, to, refs, calls, writes, common } of evidence.values()) {
    const external = path.dirname(from) !== path.dirname(to), total = 2 * refs.length + calls + writes
    const secondary = !external || (calls <= 1 && (common || (incoming.get(to) ?? 0) > 5))
    const strong = writes > 0 || calls > 2 || total > 3 || (external && calls > 0)
    const representative = refs.find((edge: FileEdge) => !edge.type) ?? refs[0]
    for (const edge of refs) Object.assign(edge, { routeWeight: 2 + (edge === representative ? calls + writes : 0), secondary, strong })
  }
}

export function resolveImports(files: Map<string, FileAnalysis>): FileEdge[] {
  const idx = buildIndex(files), edges: FileEdge[] = []
  const evidence = new Map<string, any>(), incoming = new Map<string, number>(), memo = new Map<string, ResolvedTarget>()
  for (const [from, source] of files) {
    if (!source.imports?.length) continue
    const dirs = ancestors(path.dirname(from))
    for (const { ref, type, line } of source.imports) {
      if (!ref || ref.length > 2048 || ref.includes('\0') || (ref.match(/\//g)?.length || 0) > 128) continue
      const key = source.language + '\0' + (source.language === 'Rust' ? from : dirs[0]) + '\0' + ref
      if (!memo.has(key)) memo.set(key, resolveRef(idx, from, source.language, ref, dirs))
      recordResolvedTargets(from, ref, type, line, memo.get(key), source, files, evidence, incoming, edges)
    }
  }
  finalizeEdgeEvidence(evidence, incoming)
  return edges
}
