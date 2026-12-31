// 左下仓库评分卡（平滑 270° SVG 弧环）与右下模块详情卡。
import { fileOrder } from '../city/architecture.ts'
import { formatNumber, styleName, t, translateIssue } from './i18n.ts'
import type { Building, CityModel, ScoreSummary } from '../shared/types.ts'

const tones: Record<string, string> = { S: '#087959', A: '#1e8154', B: '#3774ba', C: '#ce841a', D: '#ca413c' }
const basename = (p: string) => p.split('/').at(-1)!
const inspectors = new WeakMap<any, any>()
let compact = false

function node(tag: string, cls: string, ...content: any[]): any {
  const el = document.createElement(tag)
  el.className = cls
  el.append(...content)
  return el
}

function button(cls: string, label: any, action: () => void, title = ''): any {
  const b = node('button', cls, label)
  b.type = 'button'; b.onclick = action
  if (title) b.title = title
  return b
}

function jump(id: string, select: (id: string | null, fly?: boolean) => void) {
  return button('vm-cut vm-link', id === '.' ? t('rootDir') : id, () => select(id, true), t('locateInMap', { id }))
}

function meter(label: string, value: number) {
  const bar = node('div', 'vm-bar')
  bar.style.setProperty('--value', value + '%')
  return node('div', 'vm-meter', node('span', '', label), bar, node('b', '', value))
}

function moduleGroup(group: string[], select: (id: string | null, fly?: boolean) => void) {
  return node('div', 'vm-group', ...group.map(id => jump(id, select)))
}

function metrics({ aai, ind, inf }: ScoreSummary) {
  const ring = node('div', 'vm-ring', node('strong', '', aai), node('small', '', 'AAI'))
  if (typeof document !== 'undefined' && document.createElementNS) {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg')
    svg.setAttribute('viewBox', '0 0 64 64'); svg.setAttribute('aria-hidden', 'true')
    const r = 26, c = 2 * Math.PI * r, arc = c * 0.75, fill = arc * Math.max(0, Math.min(100, aai)) / 100
    for (const [len, stroke, cls] of [[arc, 'var(--line)', 'track'], [fill, 'var(--tone)', 'fill']] as const) {
      const circle = document.createElementNS(ns, 'circle')
      circle.setAttribute('cx', '32'); circle.setAttribute('cy', '32'); circle.setAttribute('r', String(r))
      circle.setAttribute('fill', 'none'); circle.setAttribute('stroke', stroke); circle.setAttribute('stroke-width', '4.2')
      circle.setAttribute('stroke-linecap', 'round'); circle.setAttribute('stroke-dasharray', `${len.toFixed(2)} ${c.toFixed(2)}`)
      circle.setAttribute('transform', 'rotate(135 32 32)')
      if (cls === 'fill' && !fill) circle.setAttribute('opacity', '0')
      svg.append(circle)
    }
    ring.prepend(svg)
  }
  return node('div', 'vm-row vm-summary', ring, node('div', 'vm-stats', meter(t('indLabel'), ind), meter(t('infLabel'), inf)))
}

function overview(card: any, data: CityModel, repo: string, select: (id: string | null, fly?: boolean) => void) {
  const { grade } = data.score
  card.style.setProperty('--tone', tones[grade])
  const cycles = node('div', 'vm-cycles vm-scroll')
  const count = button('vm-loop', t('cyclesBtn', { n: data.cycles }), () => {
    cycles.hidden = !cycles.hidden; count.setAttribute('aria-expanded', String(!cycles.hidden))
  }, t('cyclesTitle'))
  cycles.hidden = card.querySelector('.vm-cycles')?.hidden ?? true
  count.setAttribute('aria-expanded', String(!cycles.hidden))
  const toggle = button('vm-row vm-toggle', node('b', 'vm-grade', grade), () => {
    compact = !compact; card.dataset.compact = String(compact); toggle.setAttribute('aria-expanded', String(!compact))
  }, t('repoScoreTitle', { repo }))
  toggle.append(node('span', 'vm-cut', t('repoScore')))
  toggle.setAttribute('aria-expanded', String(!compact))
  card.dataset.compact = String(compact)
  if (data.cycles) {
    const groups = new Set(data.buildings.map(b => b.cycle).filter(ids => ids.length))
    cycles.append(...Array.from(groups, (ids, i) => node('section', '', node('small', '', t('cycleGroup', { i: i + 1, n: ids.length })), moduleGroup(ids, select))))
  } else {
    count.classList.add('vm-clear'); cycles.append(node('small', '', t('noCycles')))
  }
  card.replaceChildren(node('div', 'vm-row vm-top', toggle, count), metrics(data.score), cycles)
}

function fileRow(file: any, choose: (file: any, row: any, explicit?: boolean) => void, openFile: any) {
  const row = button('vm-row vm-file', node('span', 'vm-cut', basename(file.path)), () => choose(file, row), file.path)
  row.append(node('small', '', formatNumber(file.loc)))
  row.ondblclick = () => openFile(file.path)
  if (file.status) row.prepend(node('b', 'vm-status', file.status))
  return row
}

function relation(link: any, selected: string, select: any, openFile: any) {
  const target = link.from === selected ? link.to : link.from
  if (!link.edges) return node('div', 'vm-row vm-file', jump(target, select), node('small', '', t('cochangedTimes', { n: link.weight })))
  const row = node('div', 'vm-relation', node('div', 'vm-row', jump(target, select), node('small', '', t('refsCount', { n: link.weight }))))
  for (const { from, line, to, type } of link.edges) {
    const text = basename(from) + ':' + line + ' → ' + basename(to) + (type ? t('typeTag') : '')
    row.append(button('vm-edge', text, () => openFile(from, false, line), from + ':' + line + ' → ' + to))
  }
  return row
}

function buildDiagnosis(card: any, data: CityModel, b: Building, refreshing: boolean, select: any) {
  const diagnosis = node('div', 'vm-diagnosis')
  const issues = (b.issues || []).map(translateIssue)
  if (!b.metrics?.primary && !issues.length && !b.cycle.length) {
    diagnosis.append(node('small', '', t('noIssues')))
    return diagnosis
  }
  const cross = b.cycle.length && data.buildings.some(other => other.cycle === b.cycle && other.district !== b.district)
  const label = b.metrics?.primary || (b.cycle.length ? (cross ? 'Cross' : 'Intra') + '-district SCC (' + b.cycle.length + ')' : issues[0])
  const details = node('details', '', node('summary', '', label))
  if (refreshing) details.open = card.querySelector('details')?.open ?? false
  if (b.cycle.length) details.append(moduleGroup(b.cycle.filter(id => id !== b.id), select))
  for (const issue of issues.slice(b.cycle.length || b.metrics?.primary ? 0 : 1)) details.append(node('div', '', issue))
  diagnosis.append(b.cycle.length || (b.metrics?.primary && issues.length) || issues.length > 1 ? details : label)
  return diagnosis
}

function resolveCardState(card: any, b: Building, repo: string) {
  let state = inspectors.get(card)
  const refreshing = state?.repo === repo && card.dataset.module === b.id
  if (!state || state.repo !== repo) { state = { repo, paths: new Map() }; inspectors.set(card, state) }
  if (refreshing) state.tops[state.active] = card.querySelector('.vm-list').scrollTop
  else { state.active = 0; state.tops = [] }
  const scrollTop = refreshing ? card.querySelector('.vm-scroll').scrollTop : 0
  const selected = state.paths.get(b.id)
  if (selected && !b.files.some(file => file.path === selected)) { state.paths.delete(b.id); state.tops[0] = 0 }
  return { state, refreshing, scrollTop }
}

function buildModuleTabs(b: Building, data: CityModel, state: any, path: any, select: any, openFile: any, refreshing: boolean, card: any) {
  const groups: Array<[string, any[], string]> = [
    [t('tabFiles'), fileOrder(b.files).map(entry => entry.file), t('tabFilesTitle')],
    [t('tabImports'), data.links.filter(l => l.from === b.id), t('tabImportsTitle')],
    [t('tabImportedBy'), data.links.filter(l => l.to === b.id), t('tabImportedByTitle')],
    [t('tabCochange'), data.temporal.filter(l => l.to === b.id || l.from === b.id), t('tabCochangeTitle')],
  ]
  const tabs = node('div', 'vm-row vm-tabs'), list = node('div', 'vm-list'), actions = node('div', 'vm-row vm-actions')
  const choose = (file: any, row: any, explicit = true) => {
    if (explicit) { state.paths.set(b.id, file.path); path.textContent = path.title = file.path }
    list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
    row.setAttribute('aria-pressed', 'true')
    actions.replaceChildren(
      button('vm-open', t('openBtn'), () => openFile(file.path), t('openTitle', { p: file.path })),
      button('vm-diff', t('diffBtn'), () => openFile(file.path, true), t('diffTitle', { p: file.path })))
  }
  const show = (index: number) => {
    if (list.children.length) state.tops[state.active] = list.scrollTop
    state.active = index
    for (const [i, tab] of Array.from(tabs.children).entries()) (tab as HTMLElement).setAttribute('aria-pressed', String(i === index))
    const [label, rows] = groups[index]
    if (index) rows.sort((a, c) => c.weight - a.weight)
    list.replaceChildren(...rows.map(row => (index ? relation(row, b.id, select, openFile) : fileRow(row, choose, openFile))))
    if (index || !rows.length) actions.replaceChildren()
    else { const initial = Math.max(0, rows.findIndex(f => f.path === state.paths.get(b.id))); choose(rows[initial], list.children[initial], false) }
    if (!rows.length) list.append(node('small', 'vm-empty', t('noTabRecords', { label })))
    list.scrollTop = state.tops[index] ?? 0
  }
  const more = button('vm-more', '⋯', () => {
    tabs.hidden = !tabs.hidden; more.setAttribute('aria-expanded', String(!tabs.hidden))
    if (tabs.hidden) show(0)
  }, t('moreTitle'))
  tabs.hidden = refreshing ? card.querySelector('.vm-tabs').hidden : true
  more.setAttribute('aria-expanded', String(!tabs.hidden))
  groups.forEach(([label, rows, title], i) => tabs.append(button('', label + ' ' + rows.length, () => show(i), title)))
  return { tabs, list, actions, more, show }
}

function moduleInfo(card: any, data: CityModel, b: Building, select: any, openFile: any, repo: string) {
  const { grade } = b.score
  const { state, refreshing, scrollTop } = resolveCardState(card, b, repo)
  card.dataset.module = b.id
  card.style.setProperty('--tone', tones[grade])
  const path = node('div', 'vm-path', b.path?.split('/').slice(0, -1).join('/') || repo)
  path.title = (b.path || repo) + ' · ' + styleName(b.language)
  if (state.paths.has(b.id)) path.textContent = path.title = state.paths.get(b.id)
  const header = node('div', 'vm-row vm-heading', node('strong', 'vm-cut', b.name === '.' ? t('rootDir') : b.name), button('vm-grade', grade + ' ' + b.score.aai, () => select(null), t('closeModuleTitle')))
  const facts = node('div', 'vm-facts', t('moduleFacts', { lang: b.language, loc: b.loc, files: b.files.length, cycles: b.cycle.length }))
  const stats = node('div', 'vm-row vm-stats', meter(t('indLabel'), b.score.ind), meter(t('infLabel'), b.score.inf))
  const diagnosis = buildDiagnosis(card, data, b, refreshing, select)
  const { tabs, list, actions, more, show } = buildModuleTabs(b, data, state, path, select, openFile, refreshing, card)
  const scroll = node('div', 'vm-scroll', path, stats, facts, diagnosis, tabs, list)
  card.replaceChildren(header, scroll, node('div', 'vm-row vm-footer', actions, more))
  show(state.active)
  scroll.scrollTop = scrollTop
}

export interface InspectOptions {
  data: CityModel
  selected: string | null
  select?: (id: string | null, fly?: boolean) => void
  openFile: (path: string, diff?: boolean, line?: number) => void
  repo: string
}

export function inspect({ data, selected, select = () => {}, openFile, repo }: InspectOptions): void {
  const score = document.getElementById('score')!, card = document.getElementById('inspector')!
  score.classList.add('panel'); card.classList.add('panel')
  const b = data.buildings.find(item => item.id === selected)
  card.hidden = !b; score.classList.toggle('vm-selected', !!b)
  overview(score, data, repo, select)
  if (b) moduleInfo(card, data, b, select, openFile, repo)
  else { card.replaceChildren(); delete card.dataset.module }
}
