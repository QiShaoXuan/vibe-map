// 虚拟滚动源码与统一 Diff 阅读弹窗。
import { formatNumber, t } from './i18n.ts'
let current: HTMLDialogElement | null = null
let stylesReady: Promise<unknown> | undefined
const rowHeight = 22

function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, value?: string | number) {
  const el = document.createElement(tag)
  el.className = cls
  if (value != null) el.textContent = String(value)
  return el
}

function diffLineNumbers(rows: string[]): Array<[string | number, string | number, string]> {
  let a: number | undefined, b: number | undefined
  return rows.map(row => {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row)
    if (hunk) { a = Number(hunk[1]); b = Number(hunk[2]); return ['', '', 'hunk'] }
    if (a != null && b != null) {
      if (row.startsWith('+')) return ['', b++, 'added']
      if (row.startsWith('-')) return [a++, '', 'removed']
      if (row.startsWith(' ')) return [a++, b++, '']
    }
    return ['', '', 'meta']
  })
}

interface ReaderState {
  dialog: HTMLDialogElement
  fileTab: HTMLButtonElement; diffTab: HTMLButtonElement
  prev: HTMLButtonElement; next: HTMLButtonElement; copy: HTMLButtonElement
  view: HTMLElement; page: HTMLElement; status: HTMLElement
  search: HTMLInputElement; counter: HTMLOutputElement; jump: HTMLInputElement
  diff: boolean; line: number; source: string; rows: string[]
  numbers: Array<[string | number, string | number, string]> | null
  target: number; matches: Array<{ row: number; from: number; to: number }>; active: number
  first: number; copyTimer: any; timer: any; frame: number
}

function paintReaderRows(st: ReaderState, force = false) {
  if (!st.rows.length) return
  const start = Math.max(0, Math.floor(st.view.scrollTop / rowHeight) - 10)
  if (!force && Math.abs(start - st.first) < 5) return
  st.first = start
  const end = Math.min(st.rows.length, start + Math.ceil(st.view.clientHeight / rowHeight) + 22)
  const fragment = document.createDocumentFragment()
  let m = 0
  while (m < st.matches.length && st.matches[m].row < start) m++
  for (let i = start; i < end; i++) {
    const [old, num, kind] = st.numbers?.[i] ?? ['', i + 1, '']
    const row = element('div', 'vr-row ' + kind + (i === st.target ? ' vr-target' : ''))
    row.style.top = i * rowHeight + 'px'
    const gutter = element('span', 'vr-gutter')
    if (st.numbers) gutter.append(element('span', '', old))
    gutter.append(element('span', '', num))
    const code = element('span', 'vr-code')
    let offset = 0
    while (st.matches[m]?.row === i) {
      const { from, to } = st.matches[m]
      code.append(st.rows[i].slice(offset, from), element('mark', m === st.active ? 'vr-active' : '', st.rows[i].slice(from, to)))
      offset = to; m++
    }
    code.append(st.rows[i].slice(offset))
    row.append(gutter, code)
    fragment.append(row)
  }
  st.page.replaceChildren(fragment)
}

function revealReaderRow(st: ReaderState, i: number) {
  st.target = i
  st.view.scrollTop = (i + .5) * rowHeight - st.view.clientHeight / 2
  paintReaderRows(st, true)
  const selected = st.dialog.querySelector<HTMLElement>('.vr-active')
  if (!selected) { st.view.scrollLeft = 0; return }
  const x = selected.getBoundingClientRect().left - st.view.getBoundingClientRect().left
  const margin = (st.dialog.querySelector<HTMLElement>('.vr-gutter')?.offsetWidth ?? 0) + 10
  if (x < margin || x + selected.offsetWidth > st.view.clientWidth) {
    st.view.scrollLeft += x - Math.max(margin, (st.view.clientWidth - selected.offsetWidth) / 2)
  }
}

function updateReaderCount(st: ReaderState) {
  st.prev.disabled = st.next.disabled = !st.matches.length
  st.counter.textContent = !st.search.value ? '' : !st.matches.length ? t('readerNoMatch') :
    (st.active + 1) + ' / ' + st.matches.length + (st.matches.length === 10000 ? '+' : '')
}

function stepReaderMatch(st: ReaderState, delta: number) {
  if (!st.matches.length) return
  st.active = st.active < 0 ? (delta > 0 ? 0 : st.matches.length - 1) : (st.active + delta + st.matches.length) % st.matches.length
  updateReaderCount(st)
  revealReaderRow(st, st.matches[st.active].row)
}

function runReaderFind(st: ReaderState) {
  clearTimeout(st.timer); st.timer = null
  st.matches = []; st.active = -1
  if (st.search.value) {
    const pattern = new RegExp(st.search.value.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&'), 'giu')
    scan: for (let i = 0; i < st.rows.length; i++) {
      for (const hit of st.rows[i].matchAll(pattern)) {
        st.matches.push({ row: i, from: hit.index!, to: hit.index! + hit[0].length })
        if (st.matches.length === 10000) break scan
      }
    }
  }
  updateReaderCount(st)
  if (st.matches.length) stepReaderMatch(st, 1)
  else paintReaderRows(st, true)
}

function jumpReaderLine(st: ReaderState, n: number) {
  if (!st.rows.length || !Number.isSafeInteger(n) || n < 1) return
  const i = st.numbers ? st.numbers.findIndex(([, num]) => num === n) : n - 1
  if (i < 0 || i >= st.rows.length) { st.status.textContent = t(st.numbers ? 'readerLineNotInDiff' : 'readerLineOutOfRange'); return }
  st.active = -1; updateReaderCount(st)
  st.status.textContent = t('readerLineAt', { n })
  revealReaderRow(st, i)
}

function showReaderData(st: ReaderState, data: { text: string; diff: string }, changes: boolean) {
  clearTimeout(st.copyTimer); st.copy.textContent = t('copy'); st.diff = changes
  st.fileTab.setAttribute('aria-pressed', String(!st.diff))
  st.diffTab.setAttribute('aria-pressed', String(st.diff))
  st.source = st.diff ? data.diff : data.text
  st.rows = st.source ? st.source.replace(/\r?\n$/, '').split(/\r?\n/) : []
  st.numbers = st.diff ? diffLineNumbers(st.rows) : null
  st.view.scrollTop = st.view.scrollLeft = 0; st.first = st.target = -1
  st.page.style.height = st.rows.length ? st.rows.length * rowHeight + 'px' : '100%'
  st.page.style.setProperty('--digits', String(Math.max(3, String(st.rows.length).length, st.diff ? 5 : 0)))
  st.page.replaceChildren()
  st.search.disabled = st.copy.disabled = st.jump.disabled = !st.rows.length
  st.jump.value = ''
  if (st.diff && st.numbers) {
    const added = st.numbers.filter(row => row[2] === 'added').length
    const removed = st.numbers.filter(row => row[2] === 'removed').length
    st.status.textContent = t('readerDiffStats', { a: added, r: removed })
  } else st.status.textContent = t('readerLines', { n: formatNumber(st.rows.length) })
  if (!st.rows.length) st.page.append(element('div', 'vr-empty', t(st.diff ? 'readerNoDiff' : 'readerEmptyFile')))
  runReaderFind(st)
  if (!st.search.value && st.line > 0) jumpReaderLine(st, Number(st.line))
}

function handleReaderKeydown(st: ReaderState, event: KeyboardEvent) {
  event.stopPropagation()
  if (event.isComposing) return
  const key = event.key.toLowerCase()
  if ((event.metaKey || event.ctrlKey) && (key === 'f' || key === 'g')) {
    event.preventDefault()
    const input = key === 'f' ? st.search : st.jump
    input.focus(); input.select()
  } else if (key === 'f3' || (key === 'enter' && event.target === st.search)) {
    event.preventDefault()
    if (st.timer) runReaderFind(st)
    else stepReaderMatch(st, event.shiftKey ? -1 : 1)
  } else if (key === 'enter' && event.target === st.jump) {
    event.preventDefault(); jumpReaderLine(st, Number(st.jump.value))
  }
}

function buildReaderDialog(path: string, rev: string, diff: boolean, line: number): ReaderState {
  const dialog = element('dialog', 'vm-reader')
  dialog.setAttribute('aria-label', t('readerAria', { path }))
  dialog.innerHTML = [
    '<div class="vr-head">',
    '<svg width="20" height="22" viewBox="0 0 20 22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M4 1.5h7l6 6v13H3v-19zM11 2v6h6M6 12h8M6 16h5"/></svg>',
    '<bdi class="vr-name"></bdi><span class="vr-rev"></span>',
    `<button class="vr-copy" disabled>${t('copy')}</button><button class="vr-close" title="${t('closeEsc')}" aria-label="${t('closeAria')}">×</button>`,
    `</div><div class="vr-bar"><div class="vr-mode"><button disabled>${t('readerFileTab')}</button><button disabled>${t('readerDiffTab')}</button></div>`,
    '<div class="vr-find"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="6.5" cy="6.5" r="5"/><path d="M10 10l4 4"/></svg>',
    `<input type="search" aria-label="${t('readerFindPlaceholder')}" placeholder="${t('readerFindPlaceholder')}" spellcheck="false" disabled><output></output>`,
    `<button title="${t('readerPrevTitle')}" aria-label="${t('readerPrevAria')}" disabled>↑</button><button title="${t('readerNextTitle')}" aria-label="${t('readerNextAria')}" disabled>↓</button>`,
    `</div></div><div class="vr-scroll" tabindex="0" aria-label="${t('readerContentAria')}"><div class="vr-page"></div></div>`,
    `<div class="vr-bottom"><span role="status">${t('readerLoading')}</span><label>${t('readerJumpPrefix')}<input inputmode="numeric" aria-label="${t('readerLinePlaceholder')}" placeholder="${t('readerLinePlaceholder')}" disabled>${t('readerJumpSuffix')}</label></div>`,
  ].join('')
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => dialog.querySelector(s) as T
  const [fileTab, diffTab] = dialog.querySelectorAll<HTMLButtonElement>('.vr-mode button')
  const [prev, next] = dialog.querySelectorAll<HTMLButtonElement>('.vr-find button')
  $('.vr-name').textContent = $('.vr-name').title = path
  $('.vr-rev').textContent = rev === 'live' ? t('readerWorkspace') : String(rev).slice(0, 8)
  return {
    dialog, fileTab, diffTab, prev, next, copy: $<HTMLButtonElement>('.vr-copy'),
    view: $('.vr-scroll'), page: $('.vr-page'), status: $('[role=status]'),
    search: $<HTMLInputElement>('input[type=search]'), counter: $<HTMLOutputElement>('output'),
    jump: $<HTMLInputElement>('.vr-bottom input'),
    diff, line, source: '', rows: [], numbers: null, target: -1, matches: [], active: -1,
    first: -1, copyTimer: null, timer: null, frame: 0,
  }
}

export async function readFile(path: string, diff = false, line = 0, rev = 'live'): Promise<void> {
  current?.close()
  if (!document.querySelector('link[data-vm-reader]')) {
    const link = element('link', '')
    link.rel = 'stylesheet'; link.href = new URL('./reader.css', import.meta.url).href; link.dataset.vmReader = ''
    stylesReady = new Promise(resolve => { link.onload = link.onerror = resolve })
    document.head.append(link)
  }
  const st = buildReaderDialog(path, rev, diff, line)
  current = st.dialog
  const controller = new AbortController()
  const resize = new ResizeObserver(() => paintReaderRows(st, true))
  st.dialog.onclose = () => {
    if (current === st.dialog) current = null
    controller.abort(); resize.disconnect(); clearTimeout(st.copyTimer); clearTimeout(st.timer); cancelAnimationFrame(st.frame); st.dialog.remove()
  }
  st.dialog.onclick = e => { if (e.target === st.dialog) st.dialog.close() }
  st.dialog.querySelector<HTMLElement>('.vr-close')!.onclick = () => st.dialog.close()
  st.view.onscroll = () => { if (!st.frame) st.frame = requestAnimationFrame(() => { st.frame = 0; paintReaderRows(st) }) }
  st.search.oninput = () => { clearTimeout(st.timer); st.timer = setTimeout(() => runReaderFind(st), 80) }
  st.prev.onclick = () => (st.timer ? runReaderFind(st) : stepReaderMatch(st, -1))
  st.next.onclick = () => (st.timer ? runReaderFind(st) : stepReaderMatch(st, 1))
  st.dialog.onkeydown = e => handleReaderKeydown(st, e)
  st.copy.onclick = async () => {
    const value = st.source
    try { await navigator.clipboard.writeText(value); if (st.source === value) st.copy.textContent = t('copied') }
    catch { st.copy.textContent = t('copyFailed') }
    clearTimeout(st.copyTimer); st.copyTimer = setTimeout(() => { st.copy.textContent = t('copy') }, 1600)
  }
  document.body.append(st.dialog); st.dialog.showModal()
  try {
    const response = await fetch('/api/file?' + new URLSearchParams({ rev, path }), { headers: { 'X-VibeMap': 'local' }, signal: controller.signal })
    const data = await response.json()
    await stylesReady
    if (!st.dialog.open) return
    if (!response.ok || data.error || typeof data.text !== 'string' || typeof data.diff !== 'string') throw new Error(data.error || t('readerCannotRead'))
    st.fileTab.disabled = st.diffTab.disabled = false
    st.fileTab.onclick = () => { if (st.diff) showReaderData(st, data, false) }
    st.diffTab.onclick = () => { if (!st.diff) showReaderData(st, data, true) }
    resize.observe(st.view); showReaderData(st, data, diff)
  } catch (error: any) {
    if (!st.dialog.open) return
    st.status.textContent = t('readerReadFailed'); st.page.replaceChildren(element('div', 'vr-empty', error.message))
  }
}
