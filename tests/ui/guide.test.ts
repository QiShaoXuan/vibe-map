import test from 'node:test'
import assert from 'node:assert/strict'
import { ARCH_CATALOG, DIAGNOSTIC_CATALOG, openGuide, renderAircraftSvg, renderArchSvg, renderPedestrianSvg, renderVehicleSvg } from '../../src/ui/guide.ts'
import { AIRCRAFT_KINDS, VEHICLE_KINDS } from '../../src/city/ambient.ts'

class MockNode {
  tag: string
  className = ''
  textContent = ''
  innerHTML = ''
  dataset: Record<string, string> = {}
  attrs: Record<string, string> = {}
  children: any[] = []
  style = { setProperty() {}, whiteSpace: '' }
  open = false
  scrollTop = 0
  onclick?: (e?: any) => void
  onclose?: () => void
  onkeydown?: (e?: any) => void
  constructor(tag: string) { this.tag = tag }
  setAttribute(k: string, v: string) { this.attrs[k] = v }
  append(...items: any[]) { this.children.push(...items) }
  replaceChildren(...items: any[]) { this.children = [...items] }
  showModal() { this.open = true }
  close() { this.open = false; this.onclose?.() }
  remove() {}
  querySelector(sel: string): any {
    for (const c of this.children) {
      if (!(c instanceof MockNode)) continue
      if (sel === c.tag || (sel.startsWith('.') && c.className.split(' ').includes(sel.slice(1)))) return c
      const found = c.querySelector(sel)
      if (found) return found
    }
    return null
  }
  allText(): string {
    return this.textContent + this.children.map(c => (c instanceof MockNode ? c.allText() : String(c?.textContent ?? c ?? ''))).join(' ')
  }
}

test('说明弹窗包含全部 12 种建筑、11 项诊断提示并支持 5 个分区切换与动态统计', t => {
  assert.equal(ARCH_CATALOG.length, 12)
  assert.equal(DIAGNOSTIC_CATALOG.length, 11)

  const prevDoc = globalThis.document
  const head = new MockNode('head')
  const body = new MockNode('body')
  globalThis.document = {
    head,
    body,
    createElement: (tag: string) => new MockNode(tag),
    createTextNode: (text: string) => ({ textContent: text }),
    querySelector: () => null,
  } as any
  t.after(() => {
    if (prevDoc === undefined) delete (globalThis as any).document
    else globalThis.document = prevDoc
  })

  const mockData: any = {
    buildings: [
      { id: 'src/a', language: 'TypeScript' },
      { id: 'src/b', language: 'TypeScript' },
      { id: 'src/c', language: 'Python' },
    ],
  }
  const dialog = openGuide({ data: mockData, theme: 'dark', repo: 'demo-repo', statsText: '3 个模块' }) as any
  assert.equal(dialog.open, true)
  const tabs = dialog.querySelector('.vg-tabs').children
  assert.equal(tabs.length, 5)
  // 默认第一个分区为综合评分 AAI / IND / INF
  assert.match(dialog.querySelector('.vg-body').allText(), /IND \^ 0\.58/)
  assert.match(dialog.querySelector('.vg-body').allText(), /46%/)

  // 切换到第 2 分区：12 种建筑图鉴 + 当前仓库栋数统计
  tabs[1].onclick()
  const archText = dialog.querySelector('.vg-body').allText()
  assert.match(archText, /12 种建筑造型/)
  assert.match(archText, /2 栋/)
  assert.match(archText, /1 栋/)
  assert.match(archText, /玻璃幕墙/)
  assert.match(archText, /柱廊圆顶/)

  // 切换到第 3 分区：建筑提示与诊断
  tabs[2].onclick()
  const diagText = dialog.querySelector('.vg-body').allText()
  assert.match(diagText, /Cross-district SCC/)
  assert.match(diagText, /Cohesion fracture/)
  assert.match(diagText, /CYC ×N/)

  // 切换到第 4、5 分区并关闭
  tabs[3].onclick()
  assert.match(dialog.querySelector('.vg-body').allText(), /\[READ\]/)
  tabs[4].onclick()
  assert.match(dialog.querySelector('.vg-body').allText(), /跟随 AI/)

  dialog.close()
  assert.equal(dialog.open, false)
})

test('12 种建筑图鉴、5 种汽车与 4 种飞行器在浅/深双主题下均生成有效矢量 SVG', () => {
  for (const theme of ['light', 'dark'] as const) {
    for (const item of ARCH_CATALOG) {
      const svg = renderArchSvg(item, theme)
      assert.match(svg, /^<svg[^>]+viewBox="[^"]+"/)
      assert.match(svg, /<path d="M/)
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
    }
    for (const kind of VEHICLE_KINDS) {
      const svg = renderVehicleSvg(kind, theme)
      assert.match(svg, /^<svg[^>]+viewBox="[^"]+"/)
      assert.match(svg, /<path d="M/)
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
    }
    for (const kind of AIRCRAFT_KINDS) {
      const svg = renderAircraftSvg(kind, theme)
      assert.match(svg, /^<svg[^>]+viewBox="[^"]+"/)
      assert.match(svg, /<path d="M/)
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
    }
    for (const role of ['porter', 'wanderer'] as const) {
      const svg = renderPedestrianSvg(role, theme)
      assert.match(svg, /^<svg[^>]+viewBox="[^"]+"/)
      assert.match(svg, /<path d="M/)
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
    }
  }
  // 深浅双主题配色应有明确区分，送货员与闲散人等图形不同。
  assert.notEqual(renderPedestrianSvg('porter', 'light'), renderPedestrianSvg('wanderer', 'light'))
  assert.notEqual(renderPedestrianSvg('porter', 'light'), renderPedestrianSvg('porter', 'dark'))
  assert.notEqual(renderAircraftSvg('jet', 'light'), renderAircraftSvg('jet', 'dark'))
  assert.notEqual(renderVehicleSvg('suv', 'light'), renderVehicleSvg('suv', 'dark'))
  assert.notEqual(renderVehicleSvg('delivery', 'light'), renderVehicleSvg('delivery', 'dark'))
})
