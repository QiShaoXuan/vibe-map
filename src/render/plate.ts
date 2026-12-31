// 横向 A1（841 × 594 mm）建筑图纸生成器。
// 支持浅色 ARCHIVAL RAG / 深色 DEEP CYANOTYPE 双主题、八度细网格、风格图例与 AAI 指标框，
// 可输出独立双文件（buildPlateFiles -> svgText + pdfBytes）供服务端直接落盘，或打包 ZIP（exportPlate）。
import type { PlateExportOptions } from '../shared/types.ts'

const mm = 72 / 25.4, W = 841, H = 594
const n = (x: number) => String(+x.toFixed(6))
const utf8 = (s: string) => new TextEncoder().encode(s)
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const decode = (s: string) => s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')

const palettes = {
  light: { bg: '#fafafa', grid: '#d6d7d5', subgrid: '#e6e5e1', ink: '#393938', muted: '#6e6a62', accent: '#ac5730', card: 'rgba(250,250,250,0.92)', name: 'ARCHIVAL RAG' },
  dark: { bg: '#0b121d', grid: '#1f334d', subgrid: '#162539', ink: '#d8e6f5', muted: '#8ab8e6', accent: '#e6a96c', card: 'rgba(14,23,36,0.92)', name: 'DEEP CYANOTYPE' },
}

interface PlatePen {
  elements: string[]
  pal: typeof palettes.light
}

function addRect(pen: PlatePen, rx: number, ry: number, rw: number, rh: number, fill = 'none', stroke = 'none', width = .25) {
  pen.elements.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`)
}

function addLine(pen: PlatePen, x1: number, y1: number, u: number, v: number, c = pen.pal.ink, width = .25) {
  pen.elements.push(`<path d="M${x1} ${y1} L${u} ${v}" fill="none" stroke="${c}" stroke-width="${width}"/>`)
}

function addLabel(pen: PlatePen, t: string | number, lx: number, ly: number, sz: number, bold = false, c = pen.pal.ink, anchor = 'middle', limit = 60) {
  const chars = Array.from(String(t).replace(/[\x00-\x1f]/g, ' '))
  const text = chars.length > limit ? chars.slice(0, limit - 1).join('') + '…' : chars.join('')
  pen.elements.push(`<text x="${lx}" y="${ly}" fill="${c}" text-anchor="${anchor}" dominant-baseline="central" style="font:${bold ? 700 : 500} ${sz}px system-ui, sans-serif">${escape(text)}</text>`)
}

function buildPlateGrid(pen: PlatePen) {
  addRect(pen, 0, 0, W, H, pen.pal.bg)
  for (let i = 1; i < 16; i++) if (i % 2) addLine(pen, 20 + i * 50.0625, 20, 20 + i * 50.0625, 544, pen.pal.subgrid, .1)
  for (let i = 1; i < 12; i++) if (i % 2) addLine(pen, 20, 20 + i * 524 / 12, 821, 20 + i * 524 / 12, pen.pal.subgrid, .1)
  for (let i = 1; i < 8; i++) addLine(pen, 20 + i * 100.125, 20, 20 + i * 100.125, 544, pen.pal.grid, .17)
  for (let i = 1; i < 6; i++) addLine(pen, 20, 20 + i * 524 / 6, 821, 20 + i * 524 / 6, pen.pal.grid, .17)
}

function buildPlateBorderAndLegend(pen: PlatePen, legend?: PlateExportOptions['legend']) {
  const { pal } = pen
  addRect(pen, 12, 12, 817, 570, 'none', pal.ink, .55)
  addRect(pen, 20, 20, 801, 524, 'none', pal.ink, .35)
  for (const [cx, cy] of [[12, 12], [829, 12], [12, 582], [829, 582]]) {
    addLine(pen, cx - 3, cy, cx + 3, cy, pal.ink, .28); addLine(pen, cx, cy - 3, cx, cy + 3, pal.ink, .28)
  }
  for (const gy of [16, 548]) for (let i = 0; i < 8; i++) {
    const gx = 20 + i * 100.125
    if (i) addLine(pen, gx, gy - 4, gx, gy + 4)
    addLabel(pen, String.fromCharCode(65 + i), gx + 50.0625, gy, 3.2, true)
  }
  for (const gx of [16, 825]) for (let i = 0; i < 6; i++) {
    const gy = 20 + i * 524 / 6
    if (i) addLine(pen, gx - 4, gy, gx + 4, gy)
    addLabel(pen, i + 1, gx, gy + 524 / 12, 3.2, true)
  }
  if (!Array.isArray(legend) || !legend.length) return
  const items = legend.slice(0, 6)
  addRect(pen, 24, 528, Math.min(480, 18 + items.length * 62), 12, pal.card, pal.grid, .25)
  addLabel(pen, 'TYPOLOGY', 28, 534, 2.8, true, pal.accent, 'start')
  items.forEach((item, i) => {
    const ix = 56 + i * 60
    addRect(pen, ix, 532.3, 3.4, 3.4, item.color || pal.accent, pal.ink, .18)
    addLabel(pen, `${item.language} (${item.count})`, ix + 5, 534, 2.9, false, pal.ink, 'start', 16)
  })
}

function buildPlateTitleBlock(pen: PlatePen, { repo, rev, score, stats }: PlateExportOptions) {
  const { pal } = pen
  addLine(pen, 12, 552, 829, 552, pal.ink, .45)
  for (const lx of [118, 348, 472, 598, 732]) addLine(pen, lx, 552, lx, 582)
  addLabel(pen, 'VIBEMAP', 20, 564, 10, true, pal.accent, 'start')
  addLabel(pen, 'REPOSITORY   /   AXONOMETRIC', 20, 575.5, 3.2, true, pal.ink, 'start')
  addLabel(pen, 'PROJECT', 125, 559.5, 3.4, true, pal.accent, 'start')
  addLabel(pen, repo || 'local', 125, 571.5, 6.8, true, pal.ink, 'start', 32)
  addLabel(pen, 'REVISION', 355, 559.5, 3.4, true, pal.accent, 'start')
  addLabel(pen, rev || 'WORKTREE', 355, 571.5, 4.8, false, pal.ink, 'start', 18)
  addLabel(pen, 'ARCHITECTURAL INDEX', 479, 559.5, 3.4, true, pal.accent, 'start')
  if (score) {
    addLabel(pen, `${score.grade} ${score.aai}  ·  IND ${score.ind}  ·  INF ${score.inf}`, 479, 569.2, 4.4, true, pal.ink, 'start', 28)
    if (stats) addLabel(pen, `${stats.buildings || 0} MODULES · ${stats.files || 0} FILES · ${stats.cycles || 0} CYCLES`, 479, 576.5, 2.9, false, pal.muted, 'start', 34)
  } else {
    addLabel(pen, pal.name, 479, 571.5, 4.4, false, pal.muted, 'start', 24)
  }
  addLabel(pen, 'PRINT CHECK   /   100 mm', 612, 559.5, 3.4, true, pal.accent, 'start')
  for (let i = 0; i < 10; i++) addRect(pen, 612 + i * 10, 567.5, 10, 3, i % 2 ? 'none' : pal.ink, pal.ink)
  for (const i of [0, 50, 100]) addLabel(pen, i, 612 + i, 575.5, 3.2)
  addLabel(pen, 'SHEET   /   01', 739, 559.5, 3.4, true, pal.accent, 'start')
  addLabel(pen, 'A1   841 x 594 mm', 739, 569.5, 5.6, true, pal.ink, 'start')
  addLabel(pen, pal.name, 739, 576.8, 2.9, false, pal.muted, 'start')
}

function drawing(svg: string, opts: PlateExportOptions = {}) {
  const size = /^<svg [^>]*viewBox="0 0 ([\d.]+) ([\d.]+)"[^>]*>/.exec(svg)
  if (!size || !(+size[1] > 0 && +size[2] > 0)) throw new Error('地图尺寸无效')
  const pal = palettes[opts.theme === 'dark' ? 'dark' : 'light']
  const w = +size[1], h = +size[2], scale = Math.min(801 / w, 524 / h)
  const x = (W - w * scale) / 2, y = (564 - h * scale) / 2
  const body = svg.slice(size[0].length, -6).replace(/^<rect width="100%" height="100%"[^>]*\/>/, '')
  const pen: PlatePen = { elements: [], pal }
  buildPlateGrid(pen)
  const background = pen.elements.join('')
  pen.elements.length = 0
  buildPlateBorderAndLegend(pen, opts.legend)
  buildPlateTitleBlock(pen, opts)
  const frame = pen.elements.join('')
  const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="841mm" height="594mm" viewBox="0 0 841 594" stroke-linejoin="round">${background}<svg x="${x}" y="${y}" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}" overflow="hidden">${body}</svg>${frame}</svg>`
  return { sheet, background, frame, body, x, y, w, h, scale }
}

function pathData(d: string): string {
  if (!d.includes('Q')) return d.replace(/([ML])([\d.-]+) ([\d.-]+)/g, (_, op, x, y) => x + ' ' + y + ' ' + op.toLowerCase()).replaceAll('Z', ' h')
  const [x, y, u, v, a, b] = d.match(/-?[\d.]+/g)!.map(Number)
  return `${x} ${y} m ${n((x + 2 * u) / 3)} ${n((y + 2 * v) / 3)} ${n((a + 2 * u) / 3)} ${n((b + 2 * v) / 3)} ${a} ${b} c`
}

function rectangle({ x, y, width, height, rx }: Record<string, string>): string {
  if (!rx) return [x, y, width, height, 're'].join(' ')
  const l = +x, t = +y, r = l + (+width), b = t + (+height), s = +rx, k = s * (1 - .55228475)
  return `${l + s} ${t} m ${r - s} ${t} l ${r - k} ${t} ${r} ${t + k} ${r} ${t + s} c
${r} ${b - s} l ${r} ${b - k} ${r - k} ${b} ${r - s} ${b} c
${l + s} ${b} l ${l + k} ${b} ${l} ${b - k} ${l} ${b - s} c
${l} ${t + s} l ${l} ${t + k} ${l + k} ${t} ${l + s} ${t} c h`
}

function circlePath({ cx, cy, r }: Record<string, string>): string {
  const x = +cx, y = +cy, rad = +r, k = rad * .55228475
  return `${n(x + rad)} ${n(y)} m ${n(x + rad)} ${n(y + k)} ${n(x + k)} ${n(y + rad)} ${n(x)} ${n(y + rad)} c
${n(x - k)} ${n(y + rad)} ${n(x - rad)} ${n(y + k)} ${n(x - rad)} ${n(y)} c
${n(x - rad)} ${n(y - k)} ${n(x - k)} ${n(y - rad)} ${n(x)} ${n(y - rad)} c
${n(x + k)} ${n(y - rad)} ${n(x + rad)} ${n(y - k)} ${n(x + rad)} ${n(y)} c h`
}

function color(value?: string): [string | null, number] {
  if (!value || value === 'none') return [null, 1]
  const [r, g, b, a = 1] = value.startsWith('#')
    ? value.slice(1).match(/../g)!.map(s => parseInt(s, 16)).map((v, i) => (i === 3 ? v / 255 : v))
    : value.slice(value.indexOf('(') + 1, -1).split(',').map(Number)
  return [[r, g, b].map(c => n(c / 255)).join(' '), Math.min(1, a)]
}

const hex16 = (s: string) => s.split('').map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')

function stencil(canvas: HTMLCanvasElement, text: string, size: number, weight: string) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const font = weight + ' 96px system-ui, sans-serif'
  ctx.font = font
  const width = ctx.measureText(text).width
  canvas.width = Math.ceil((width + 32) / 8) * 8
  canvas.height = 144
  ctx.font = font; ctx.textBaseline = 'middle'; ctx.fillText(text, 16, 72)
  const alpha = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  let bits = ''
  for (let i = 3; i < alpha.length; i += 16) {
    let byte = 0
    for (let j = 0; j < 4; j++) byte = byte * 2 + Number(alpha[i + j * 4] >= 100)
    bits += byte.toString(16)
  }
  return {
    width: width * size / 96,
    draw: `q ${canvas.width * size / 96} 0 0 ${-144 * size / 96} ${-16 * size / 96} ${72 * size / 96} cm
BI /W ${canvas.width} /H 144 /IM true /D [1 0] /BPC 1 /F /AHx ID
${bits}>
EI Q`,
  }
}

function charAdvance(c: string, cjk: boolean): number {
  if (cjk) return 1
  if (/[ilI., ·]/.test(c)) return .26
  if (/[MWmw]/.test(c)) return .82
  return /[A-Z]/.test(c) ? .68 : .53
}

function formatPdfText(a: Record<string, string>, rawText: string, stroke: string | null, canvas?: HTMLCanvasElement): string {
  const value = decode(rawText)
  const [weight, px] = a.font.split(' '), size = parseFloat(px)
  const anchor = ({ middle: .5, end: 1, start: 0 } as Record<string, number>)[a['text-anchor']]
  if (canvas && /[^\x20-\x7e\xa0-\xff]/.test(value)) {
    const { width, draw: maskDraw } = stencil(canvas, value, size, weight)
    return `/Span << /ActualText <FEFF${hex16(value)}> >> BDC q 1 0 0 1 ${n(+a.x - anchor * width)} ${n(+a.y)} cm ${maskDraw} Q EMC`
  }
  const runs = value.match(/[\x20-\x7e\xa0-\xff]+|[^\x20-\x7e\xa0-\xff]+/g) || []
  let width = 0
  const glyphs = runs.map(run => {
    const cjk = run.charCodeAt(0) > 255
    const font = cjk ? 'CJK' : +weight >= 600 ? 'Bold' : 'Regular'
    for (const c of run) width += size * charAdvance(c, cjk)
    const data = cjk ? hex16(run) : run.split('').map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
    return `/${font} ${size} Tf <${data}> Tj`
  }).join(' ')
  const show = `1 0 0 -1 ${n(+a.x - anchor * width)} ${n(+a.y + .34 * size)} Tm ${glyphs}`
  return `BT ${stroke ? '1 Tr ' + show + ' ' : ''}0 Tr ${show} ET`
}

function pdfStyleFor(a: Record<string, string>, alphaFactor: number, states: Map<string, string>) {
  const [fill, fa] = color(a.fill), [stroke, sa] = color(a.stroke)
  const key = '/ca ' + n(fa * alphaFactor) + ' /CA ' + n(sa * alphaFactor)
  if (!states.has(key)) states.set(key, 'A' + states.size)
  const dash = a['stroke-dasharray']
  const dashStr = dash && dash !== 'none' ? dash.split(' ').map(x => n(+x)).join(' ') : ''
  const style = '/' + states.get(key) + ' gs' + (fill ? ' ' + fill + ' rg' : '') +
    (stroke ? ' ' + stroke + ' RG ' + n(+a['stroke-width']) + ' w [' + dashStr + '] 0 d' : '')
  return { fill, stroke, style }
}

function emitSvgToPdf(svg: string, states: Map<string, string>, commands: string[], canvas?: HTMLCanvasElement) {
  const opacity = [1]
  let prev: string | undefined
  for (const [, tag, attrs, text] of svg.matchAll(/<(path|rect|circle|text|g|\/g)\b([^>]*?)>(?:([^<]*)<\/text>)?/g)) {
    const a: Record<string, string> = Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]))
    if (tag === 'g') { opacity.push(opacity.at(-1)! * (+a.opacity)); continue }
    if (tag === '/g') { opacity.pop(); continue }
    if (a.style) Object.assign(a, Object.fromEntries(a.style.split(';').map(s => s.split(':'))))
    const { fill, stroke, style } = pdfStyleFor(a, opacity.at(-1)!, states)
    if (prev !== style) commands.push(style)
    prev = style
    if (tag === 'text') {
      commands.push(formatPdfText(a, text || '', stroke, canvas))
      continue
    }
    const op = fill ? (stroke && +a['stroke-width'] ? 'B' : 'f') : 'S'
    commands.push(tag === 'path' ? pathData(a.d) : tag === 'circle' ? circlePath(a) : rectangle(a), op)
  }
}

async function compress(bytes: Uint8Array, format: CompressionFormat): Promise<Uint8Array> {
  if (!globalThis.CompressionStream) return bytes
  try {
    const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(new CompressionStream(format))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  } catch { return bytes }
}

async function pdf({ background, frame, body, x, y, w, h, scale }: ReturnType<typeof drawing>): Promise<Blob> {
  const states = new Map<string, string>(), commands: string[] = []
  const canvas = globalThis.document?.createElement('canvas')
  commands.push(`${n(mm)} 0 0 -${n(mm)} 0 ${n(H * mm)} cm 1 j`)
  emitSvgToPdf(background, states, commands, canvas)
  commands.push(`q ${n(scale)} 0 0 ${n(scale)} ${n(x)} ${n(y)} cm 0 0 ${w} ${h} re W n`)
  emitSvgToPdf(body, states, commands, canvas)
  commands.push('Q')
  emitSvgToPdf(frame, states, commands, canvas)
  const data = utf8(commands.join('\n') + '\n'), content = await compress(data, 'deflate')
  const alpha = Array.from(states, ([key, name]) => '/' + name + ' << ' + key + ' >>').join(' ')
  const fonts = '/Regular << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> /Bold << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  const cjk = '/CJK << /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> >>] >>'
  const objects: Array<string | Blob> = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(W * mm)} ${n(H * mm)}] /Resources << /ExtGState << ${alpha} >> /Font << ${fonts} ${commands.some(c => c.includes('/CJK ')) ? cjk : ''} >> >> /Contents 4 0 R >>`,
    new Blob([`<< /Length ${content.length} ${content === data ? '' : '/Filter /FlateDecode'} >>\nstream\n`, content as unknown as BlobPart, '\nendstream']),
  ]
  const parts = [new Blob(['%PDF-1.7\n%âãÏÓ\n'])]
  let offset = parts[0].size, xref = 'xref\n0 5\n0000000000 65535 f \n'
  for (const [i, obj] of objects.entries()) {
    xref += String(offset).padStart(10, '0') + ' 00000 n \n'
    const part = new Blob([i + 1 + ' 0 obj\n', obj, '\nendobj\n'])
    parts.push(part); offset += part.size
  }
  return new Blob([...parts, xref, `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`])
}

const crcTable = Uint32Array.from({ length: 256 }, (_, c) => {
  for (let i = 0; i < 8; i++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0)
  return c
})

async function zip(files: Array<[string, Uint8Array]>): Promise<Blob> {
  const parts: Array<BlobPart> = [], directory: Array<BlobPart> = []
  let offset = 0
  for (const [name, bytes] of files) {
    const payload = name.endsWith('.svg') ? await compress(bytes, 'deflate-raw') : bytes
    let crc = -1
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
    const header = new DataView(new ArrayBuffer(30)), now = new Date()
    header.setUint32(0, 0x04034b50, true); header.setUint16(4, 20, true); header.setUint16(8, payload === bytes ? 0 : 8, true)
    header.setUint16(10, (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), true)
    header.setUint16(12, ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(), true)
    header.setUint32(14, ~crc, true); header.setUint32(18, payload.length, true); header.setUint32(22, bytes.length, true); header.setUint16(26, name.length, true)
    parts.push(header as unknown as BlobPart, name, payload as unknown as BlobPart)
    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true)
    new Uint8Array(entry.buffer).set(new Uint8Array(header.buffer, 4), 6)
    entry.setUint32(42, offset, true)
    directory.push(entry as unknown as BlobPart, name)
    offset += 30 + name.length + payload.length
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true)
  end.setUint32(12, new Blob(directory).size, true); end.setUint32(16, offset, true)
  return new Blob([...parts, ...directory, end as unknown as BlobPart], { type: 'application/zip' })
}

export async function buildPlateFiles(svg: string, options: PlateExportOptions = {}) {
  const page = drawing(svg, options)
  const doc = await pdf(page)
  return { svgText: page.sheet, pdfBytes: new Uint8Array(await doc.arrayBuffer()) }
}

export async function exportPlate(svg: string, options: PlateExportOptions = {}): Promise<Blob> {
  const { svgText, pdfBytes } = await buildPlateFiles(svg, options)
  return zip([['vibemap-A1.svg', utf8(svgText)], ['vibemap-A1.pdf', pdfBytes]])
}
