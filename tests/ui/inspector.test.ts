import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspect } from '../../src/ui/inspector.ts'

// Only the DOM operations used by the inspector. Exercise real click handlers
// and redraws with a fresh document per test, without a browser dependency.
class Element {
  constructor(tag) { this.tag = tag }
  className = ''
  dataset = {}
  children = []
  scrollTop = 0
  style = { setProperty() {} }
  classList = { add() {}, toggle() {} }
  append(...items) { this.children.push(...items.filter(item => item instanceof Element)) }
  prepend(item) { this.children.unshift(item) }
  replaceChildren(...items) { this.children = []; this.append(...items) }
  setAttribute(key, value) { this[key] = value }
  querySelector(selector) {
    for (const child of this.children) {
      if (selector === child.tag ||
          (selector === '[aria-pressed=true]' && child['aria-pressed'] === 'true') ||
          (selector.startsWith('.') && child.className.split(' ').includes(selector.slice(1)))) return child
      const found = child.querySelector(selector)
      if (found) return found
    }
    return null
  }
}

function setup(t) {
  const prev = globalThis.document
  const elements = { inspector: new Element(), score: new Element() }
  globalThis.document = {
    createElement: tag => new Element(tag),
    createElementNS: (_, tag) => new Element(tag),
    getElementById: id => elements[id]
  }
  t.after(() => {
    if (prev === undefined) delete globalThis.document
    else globalThis.document = prev
  })
  const calls = []
  const score = { grade: 'A', aai: 85, ind: 90, inf: 80 }
  function draw(id, paths, repo = 'repo') {
    const files = paths.map((path, index) => ({ path, loc: paths.length - index }))
    const b = { id, name: id, language: 'JS', score, files, issues: ['a', 'b'], cycle: [] }
    const data = { buildings: [b], links: [], temporal: [], score, cycles: 0 }
    inspect({ data, selected: id, openFile: (...args) => calls.push(args), repo })
  }
  const get = name => elements.inspector.querySelector('.vm-' + name)
  function verify(path) {
    assert.equal(get('list').querySelector('[aria-pressed=true]').title, path)
    get('open').onclick()
    get('diff').onclick()
    assert.deepEqual(calls.splice(0), [[path], [path, true]])
  }
  return { draw, get, verify, elements }
}

test('仓库评分卡使用平滑 270 度 SVG 弧环而非刻度虚线', t => {
  const { draw, elements } = setup(t)
  draw('a', ['a.js'])
  const ring = elements.score.querySelector('.vm-ring')
  assert.ok(ring)
  const svg = ring.querySelector('svg')
  assert.ok(svg)
  assert.equal(svg.viewBox, '0 0 64 64')
  assert.equal(svg.children.length, 2)
  assert.equal(svg.children[0]['stroke-linecap'], 'round')
  assert.equal(svg.children[1]['stroke-linecap'], 'round')
})

test('refresh keeps the chosen full path after reordering, including with duplicate basenames', t => {
  const { draw, get, verify } = setup(t)
  draw('a', ['one/index.js', 'two/index.js'])
  get('list').children[1].onclick()
  get('more').onclick()
  get('scroll').scrollTop = 45
  get('list').scrollTop = 23
  draw('a', ['three.js', 'one/index.js', 'two/index.js'])
  assert.equal(get('path').textContent, 'two/index.js')
  assert.equal(get('scroll').scrollTop, 45)
  assert.equal(get('list').scrollTop, 23)
  assert.equal(get('tabs').hidden, false)
  verify('two/index.js')
  get('tabs').children[1].onclick()
  draw('a', ['one/index.js', 'two/index.js'])
  assert.equal(get('open'), null)
  get('tabs').children[0].onclick()
  assert.equal(get('list').scrollTop, 23)
  verify('two/index.js')
})

test('choices are scoped by repository and module, and removed paths fall back safely', t => {
  const { draw, get, verify } = setup(t)
  const paths = ['first.js', 'second.js']
  draw('a', paths)
  get('list').children[1].onclick()
  draw('b', paths)
  verify('first.js')
  draw('a', paths)
  verify('second.js')
  draw('a', ['next.js'])
  verify('next.js')
  assert.doesNotMatch(get('path').title, /second.js/)
  draw('a', paths)
  verify('first.js')
  get('list').children[1].onclick()
  draw('a', paths, 'other')
  verify('first.js')
  draw('a', [])
  assert.equal(get('open'), null)
  assert.equal(get('diff'), null)
})
