import test from 'node:test'
import assert from 'node:assert/strict'
import { building, family } from '../../src/city/architecture.ts'

const lot = { w: 1, d: 1, h: 1.85 * 18, detail: 2, files: Array(18) }
const close = (x: number, y: number) => Math.abs(x - y) < 1e-8
const verticalAt = (lines: any[], lo: number, hi: number) => lines.filter(({ p }) => p.length === 2 &&
  close(p[0][0], p[1][0]) && close(p[0][1], p[1][1]) &&
  close(p[0][2], lot.h * lo) && close(p[1][2], lot.h * hi))

function verifyLeanMesh(mesh: any, leaned: any) {
  for (const key of ['faces', 'lines']) {
    for (const [i, { p }] of mesh[key].entries()) {
      for (const [j, [x, y, z]] of p.entries()) {
        const actual = leaned[key][i].p[j]
        assert.ok(close(actual[0], x + (.13 * .45) * (z / lot.h - .5)))
        assert.deepEqual(actual.slice(1), [y, z])
      }
    }
  }
}

function verifyCutFloorBounds(language: string, cut: number) {
  const { faces } = building({ ...lot, language, selected: true, cut })
  const indices = new Set()
  for (const { p, floor } of faces) {
    const z = p.map((v: number[]) => v[2] / lot.h)
    if (close(Math.min(...z), Math.max(...z))) continue
    assert.ok(Math.min(...z) >= floor / 18 - 1e-8, language)
    assert.ok(Math.max(...z) <= Math.min(cut, (floor + 1) / 18) + 1e-8, language)
    indices.add(floor)
  }
  assert.equal(indices.size, Math.ceil(18 * cut), language)
}

function testAliases() {
  const groups = {
    gothic: ['Ruby', 'Lua'], bauhaus: ['JavaScript', 'Dart'], future: ['C', 'ASM', 'Assembly'],
    dome: ['Python', 'Metal', '.wgsl', 'Shader'], meru: ['Shell', 'HCL', 'Terraform', 'Nix'],
    rotunda: ['JSON', 'proto', 'protobuf', 'SQL', 'Markdown', 'CSV'],
  }
  for (const [kind, languages] of Object.entries(groups)) {
    for (const language of languages) assert.equal(family(language), kind, language)
  }
}

function testBauhaus() {
  const { lines, faces } = building({ ...lot, language: 'JavaScript' })
  const panels = faces.filter(f => f.p.every((p: number[]) => close(p[1], .401 * .92)))
  assert.deepEqual(new Set(panels.map(f => f.fill)), new Set([
    'rgba(194,109,104,0.35)', 'rgba(207,163,84,0.35)', 'rgba(91,126,166,0.35)', 'rgba(91,126,166,0.38)',
  ]))
  assert.equal(verticalAt(lines, .015, .11).length, 4)
  for (let i = 0; i < 3; i++) {
    const z = .11 + i * .285
    assert.ok(lines.some(l => l.p.length === 5 && l.p.every((p: number[]) => close(p[2], (z + .145) * lot.h))))
    assert.ok(faces.some(f => f.p.every((p: number[]) => close(p[2], (z + .165) * lot.h))))
    const windows = verticalAt(lines, z + .042, z + .126)
    assert.equal(windows.length, 10)
    for (const [k, { p }] of windows.entries()) {
      assert.ok(close(p[0][0], .92 * ((i === 1 ? .02 : .18) - .5 + .26 + k * .49 / 9)))
      assert.ok(close(p[0][1], .92 * .4))
    }
  }
}

function testGlassPath() {
  const project = 'services/agent-seat/'
  for (const path of [project + 'src/features/agent', project + 'src/lib', '主楼/模块']) {
    const { lines } = building({ ...lot, language: 'TypeScript', path })
    const crown = verticalAt(lines, .78, 1)
    assert.ok(crown.length >= 4)
    assert.ok(crown.every(({ p }) => Math.abs(p[0][0]) <= .92 * .88 * .26 + 1e-8 && Math.abs(p[0][1]) <= .92 * .78 * .38 + 1e-8))
    assert.ok(lines.some(({ p }) => close(p[0][2], lot.h * .30) && close(p[1][2], lot.h * .78) && close(p[0][0], .92 * .88 * .49) && close(p[1][0], .92 * .88 * .26)))
    for (let k = 0; k < 6; k++) {
      assert.ok(verticalAt(lines, .08 + .045 * k, .76 - .035 * k).some(({ p }) => close(p[0][0], .92 * (.087 * k - .25)) && close(p[0][1], .92 * .42)))
    }
  }
  const { lines } = building({ ...lot, language: 'TypeScript', path: project + 'test' })
  assert.equal(verticalAt(lines, .78, 1).length, 0)
  assert.ok(lines.some(l => l.stroke === 'rgba(27,84,86,.62)'))
}

function testTierThreshold() {
  const glass = (h: number, n: number, cut = 1) => building({ ...lot, language: 'TypeScript', path: 'c', h, files: Array(n), selected: true, cut })
  const hasPipe = (mesh: any) => mesh.faces.some((f: any) => f.fill === 'rgba(194,109,104,0.4)')
  assert.equal(hasPipe(glass(4.49 * 1.85, 72)), false)
  assert.equal(hasPipe(glass(4.51 * 1.85, 1)), true)
  for (const path of ['a', 'b', 'c', 'd']) for (const cut of [.002, .012, .04, .38, .78, .94, .99, 1]) {
    const { faces, lines } = building({ ...lot, language: 'TypeScript', path, selected: true, cut, files: Array(115) })
    const sides = faces.filter(f => !close(f.p[0][2], f.p[2][2]))
    assert.equal(new Set(sides.map(f => f.floor)).size, Math.ceil(115 * cut))
    assert.ok([...lines, ...faces].every(f => f.p.every((p: number[]) => p[2] <= cut * lot.h + 1e-8)))
  }
}

function testLeanBase() {
  for (const [language, path] of [['TypeScript', 'b'], ['TypeScript', 'c'], ['JavaScript', 'd']]) {
    const options = { ...lot, language, path }
    const mesh = building(options), leaned = building({ ...options, metrics: { knot: 1 }, score: { aai: 25 } })
    const base = mesh.faces.find(f => f.p.every((p: number[]) => close(p[2], .008 * lot.h)))
    assert.ok(base.p.every(([x, y]: number[]) => close(Math.abs(x), .48 * .92) && close(Math.abs(y), .48 * .92)))
    assert.ok(mesh.lines.some(l => l.p.length === 5 && l.p.every((p: number[]) => close(p[2], .015 * lot.h))))
    for (let k = 0; k < 7; k++) {
      assert.ok(mesh.lines.some(({ p: [a, b] }) => close(a[0], -.17 * .92) && close(b[0], .17 * .92) && close(a[1], .92 * (.5 - .019 * k)) && close(a[2], lot.h * (.002 + .00475 * k))))
    }
    assert.equal(mesh.lines.filter(l => l.stroke === 'rgba(27,84,86,.62)').length, path === 'b' ? 24 : 0)
    verifyLeanMesh(mesh, leaned)
  }
}

function testRotundaHelix() {
  assert.equal(verticalAt(building({ ...lot, language: 'JSON' }).lines, .08, .53).length, 16)
  const helix = building({ ...lot, language: 'Swift' })
  assert.equal(verticalAt(helix.lines, 0, 1).length, 4)
  const rings = helix.lines.filter(({ p }) => p.length === 5 && p[0][2] >= .04 * lot.h && p[0][2] < .98 * lot.h)
  assert.equal(rings.length, 20)
  assert.ok(rings.map(({ p }) => Math.atan2(p[0][1], p[0][0])).every((angle, i) => close(angle, 2.42 * i / 20)))
  const radii = rings.map(({ p }) => Math.hypot(p[0][0], p[0][1]))
  assert.ok(close(radii[0], .469) && close(radii[10], .351))
}

function testPagoda() {
  for (const [n, expected] of [[1, 2], [6, 2], [7, 3], [10, 4], [15, 5], [50, 5]]) {
    const h = 1.85 * n
    const far = building({ ...lot, h, language: 'Java', detail: 0 })
    const near = building({ ...lot, h, language: 'Java', detail: 2 })
    assert.deepEqual(far.faces.map(f => f.p), near.faces.map(f => f.p))
    const eaves = new Set()
    for (const { p } of near.faces) {
      const [a, b, c] = p
      if (!close(a[2], c[2]) && Math.abs(c[0]) > Math.abs(b[0]) && Math.abs(c[1]) > Math.abs(b[1])) {
        eaves.add(Math.floor(expected * (a[2] / h - .062) / (.94 - .062)))
      }
    }
    assert.equal(eaves.size, expected)
  }
}

function testCutaway() {
  const langs = ['TypeScript', 'JavaScript', 'Rust', 'Java', 'C++', 'Python', 'Ruby', 'C', 'JSON', 'Swift', 'Shell', 'Go']
  for (const language of langs) for (const cut of [.11, .275, .42, .54, .62, .75, .98, 1]) verifyCutFloorBounds(language, cut)
}

function testStressBounds() {
  const quiet = building({ ...lot, language: 'Go', detail: 2, score: { aai: 88 }, metrics: { ind: 90, inf: 86 } })
  const stressed = building({ ...lot, language: 'Go', detail: 2, score: { aai: 36 }, metrics: { ind: 32, inf: 44, knot: .9, flags: 1 } })
  assert.ok(stressed.lines.length > quiet.lines.length)
  for (const language of ['Rust', 'Go', 'Shell', 'C++', 'Python', 'C', 'Ruby']) {
    const mesh = building({ ...lot, language, detail: 2, selected: true, score: { aai: 38 }, metrics: { ind: 35, inf: 42, knot: .85, flags: 1 } })
    assert.ok(mesh.lines.length > 20, language)
    for (const item of [...mesh.faces, ...mesh.lines]) {
      for (const [x, y, z] of item.p) assert.ok(Math.abs(x) <= lot.w / 2 + .02 && Math.abs(y) <= lot.d / 2 + .02 && z >= 0 && z <= lot.h + .001, language)
    }
  }
}

test('语言别名和数据文件映射到各自的建筑类型', testAliases)
test('包豪斯三层悬挑错开，横窗分九格，底部四柱', testBauhaus)
test('玻璃塔按完整路径选择轮廓，agent 和 lib 的腰部收分，塔冠占 22%', testGlassPath)
test('五层阈值取决于实际高度，剖切和文件数量不改变外形', testTierThreshold)
test('双层基座和七级踏步随塔楼一起倾斜，斜撑只出现在对应造型上', testLeanBase)
test('圆亭有十六根廊柱，网塔有固定核心和旋转方形楼板', testRotundaHelix)
test('斗拱木塔每三层一檐，最少两檐最多五檐，缩放保持轮廓', testPagoda)
test('剖切保留全部可见层的侧面，每块侧面只对应一个文件', testCutaway)
test('高风险建筑叠加构造应力网，12 种风格的细部构件保持在包裹边界内', testStressBounds)
