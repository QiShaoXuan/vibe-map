import test from 'node:test'
import assert from 'node:assert/strict'
import { layout, heightFor, measure } from '../../src/city/layout.ts'

function sample(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: i ? 'src/' + i : '.',
    district: '分区' + (i % 11),
    files: Array(i % 29).fill({}),
    loc: (i * 821) % 9000,
  }))
}

function checkSpacing(rects, gap) {
  rects.forEach((a, i) => {
    for (const b of rects.slice(i + 1)) {
      assert.ok(Math.abs(a.x - b.x) + 1e-8 >= (a.w + b.w) / 2 + gap ||
        Math.abs(a.y - b.y) + 1e-8 >= (a.d + b.d) / 2 + gap)
    }
  })
}

function checkCity(city, buildings) {
  const { lots, districts } = city
  assert.equal(lots.size, buildings.length)
  checkSpacing(districts, 3.25)
  checkSpacing([...lots.values(), ...city.plazas], 1.38)
  for (const { id, district } of buildings) {
    const lot = lots.get(id)
    const size = Math.sqrt(lot.w * lot.d)
    assert.ok(size >= 2.6 && size <= 11.4 + 1e-8)
    assert.ok(lot.h >= 1.65 && lot.h <= 40)
    assert.ok(districts.some(r => r.name === district &&
      Math.abs(lot.x - r.x) + lot.w / 2 <= r.w / 2 - 1.08 + 1e-8 &&
      Math.abs(lot.y - r.y) + lot.d / 2 <= r.d / 2 - 1.08 + 1e-8))
  }
}

function testEmptyAndOrigin() {
  assert.deepEqual(layout([]), { lots: new Map(), districts: [], plazas: [], roads: [] })
  const root = {...sample(1)[0], district:'.'}
  assert.equal(layout([root], null, 'example').districts[0].name, 'example')
  const {x, y, w, d} = layout(sample(1)).lots.get('.')
  assert.ok(Math.hypot(x, y) < 1e-8)
  assert.ok(Math.abs(Math.sqrt(w * d) - 7.4) < 1e-8)
}

function testOrderIndependent() {
  const buildings = sample(371)
  const city = layout(buildings)
  checkCity(city, buildings)
  assert.equal(city.districts.length, 11)
  assert.deepEqual(layout(buildings.reverse()), city)
}

function testNormalFootprints() {
  function size(files, bytes) {
    const buildings = sample(4)
    buildings[0] = { ...buildings[0], files: Array(files), bytes }
    const {w,d} = layout(buildings).lots.get('.')
    return Math.sqrt(w*d)
  }
  assert.ok(size(12, 10) > size(1, 10))
  assert.ok(size(1, 16384) > size(1, 10))
  assert.ok(Math.abs(size(1, 0) - (2.75 + 0.68 + 0.42*Math.log1p(512/16384))) < 1e-8)
  assert.ok(Math.abs(size(5000, 1e6) - 11.4) < 1e-8)
}

function testHeightCurves() {
  const b = { language:'TypeScript', w:5, d:5, files:[{}] }
  assert.equal(heightFor(b), 22.5)
  assert.ok(Math.abs(heightFor({ ...b, language:'Markdown' }) - 8.35) < 1e-8)
  assert.equal(heightFor({ ...b, w:11, d:11 }), 40)
  assert.equal(heightFor({ ...b, w:11, d:11 }, 1, true), 28)
  const buildings = sample(6).map(item => ({...item, files:[{loc:100}], language:b.language}))
  const city = layout(buildings)
  const next = layout([{ ...buildings[0], fanIn:100 }, ...buildings.slice(1)], city)
  assert.ok(next.lots.get('src/1').h < city.lots.get('src/1').h)
  assert.deepEqual(next.lots.get('.'), city.lots.get('.'))
}

function testCommitStability() {
  const buildings = sample(100)
  let city = layout(buildings.slice(0, 25))
  for (let i = 25; i < buildings.length; i += 5) {
    const saved = structuredClone(city)
    const next = layout([...buildings.slice(i, i + 5), { ...buildings[0], loc: 80000 }], city)
    assert.deepEqual(city, saved)
    assert.deepEqual(next.roads.slice(0, city.roads.length), city.roads)
    assert.deepEqual(next.districts.slice(0, city.districts.length), city.districts)
    for (const [id, lot] of city.lots) {
      assert.deepEqual({ ...next.lots.get(id), h:lot.h }, lot)
      if (!buildings.slice(i,i+5).some(b => b.id === id) && id !== '.') {
        assert.equal(next.lots.get(id).h, lot.h)
      }
    }
    checkCity(next, buildings.slice(0, i + 5))
    city = next
  }
  const restored = layout(buildings, layout([], city))
  assert.deepEqual(restored.districts, city.districts)
  assert.deepEqual(layout(buildings, restored), restored)
}

function testSingleDirAdditions() {
  const buildings = sample(100).map(b => ({ ...b, files: [], loc: 0 }))
  let city
  for (const building of buildings) city = layout([building], city)
  checkCity(city, buildings)
  for (const lot of city.lots.values()) {
    assert.ok(Math.abs(lot.x) < 140 && Math.abs(lot.y) < 140)
  }
}

function testMonorepoPlazas() {
  const buildings = sample(15).map((b,i) => ({
    ...b, district:'services', id:'services/' + (i < 8 ? 'one' : 'two') + '/' + i
  }))
  const city = layout(buildings)
  assert.deepEqual(city.districts.map(d => d.name).sort(), ['one', 'two'])
  assert.equal(city.plazas.length, 3)
  checkSpacing([...city.lots.values(), ...city.plazas], 1.38)
  assert.ok(buildings.every(b => b.district === 'services'))
  assert.deepEqual(layout([], city), city)
}

function testHeightWeights() {
  const b = { language:'TypeScript', w:5, d:5, files:[{loc:68}] }
  const height = patch => heightFor({...b, ...patch}, 100)
  assert.ok(Math.abs(height() - 5*(0.9+3.6*Math.sqrt(0.1))) < 1e-8)
  assert.equal(height({files:[{loc:0, bytes:68*46}]}),height())
  assert.equal(height({files:[{loc:680, codeLines:68}]}),height())
  assert.equal(height({files:[{loc:90000}]}),height({files:[{loc:5000}]}))
  assert.equal(height({files:[{loc:68, weight:0.25}]}),height({moduleCount:4}))
  assert.equal(height({files:[...b.files, ...b.files], moduleCount:2}),height())
  assert.ok(height({files:[...b.files, ...b.files]}) > height())
}

function testFootprintWeights() {
  function size(weight, bytes, sidecar = true) {
    const b = {...sample(1)[0], files:[{weight, bytes}], sidecar}
    const {w, d} = layout([b, ...sample(4).slice(1)]).lots.get(b.id)
    return Math.sqrt(w*d)
  }
  assert.equal(size(1, 999999), size(1, 262144))
  assert.equal(size(1, 16384, false), size(0.5, 32768))
  assert.ok(Math.abs(size(0.25, 65536) / size(1, 16384) - 0.84) < 1e-8)
}

function testLanguageSplit() {
  function districtLots(district, suffix) {
    const buildings = ['Go','JS','Swift','TS'].map(language => ({
      path:'src/x', name:'x · ' + language, id:'src/x' + suffix + language,
      language, district, files:[{loc:17,bytes:90}]
    }))
    const city = layout(buildings)
    assert.deepEqual(city.districts.map(r=>r.name),[district.split('/').at(-1)])
    return buildings.map(b=>city.lots.get(b.id))
  }
  const even = districtLots('apps/pay','|')
  const odd = districtLots('b','|')
  assert.deepEqual(even, districtLots('apps/pay','@'))
  for (const [index,aspect] of [1.19,1.11,1,0.91].entries()) {
    assert.ok(Math.abs(Math.sqrt(odd[index].w/odd[index].d) - aspect) < 1e-8)
    assert.equal(even[index].w, odd[index].d)
    assert.equal(even[index].d, odd[index].w)
  }
}

function testDistrictPriority() {
  const buildings = sample(4).map((b,i)=>({
    ...b, files:Array([1,2,9,16][i]).fill({bytes:[65536,200,1024,10][i]}),
    fanIn:i===1 ? 500 : 0
  }))
  const city = layout(buildings)
  assert.deepEqual(city.districts.slice(0,2).map(d=>d.name),['分区0','分区2'])
}

function testRepoRootHash() {
  function pair(district) {
    return layout(['.', 'src'].map(id => ({
      district, path:id === '.' ? district : id, id, name:'Demo', files:[{loc:1}]
    })), null, 'Demo')
  }
  assert.deepEqual(pair('.'), pair(''))
  const {roads:[horizontal], districts:[block], lots} = pair('b')
  assert.equal(horizontal.major, true)
  assert.equal(horizontal.y1, horizontal.y2)
  assert.ok(Math.abs(horizontal.y1 - (block.y + block.d/2 - 2.2)) < 1e-8)
  assert.ok(Math.abs(horizontal.x1 - Math.min(...[...lots.values()].map(r => r.x-r.w/2))) < 1e-8)
  assert.ok(Math.abs(horizontal.x2 - Math.max(...[...lots.values()].map(r => r.x+r.w/2))) < 1e-8)
  const {roads:[vertical]} = pair('a')
  assert.equal(vertical.x1, vertical.x2)
  assert.notEqual(vertical.y1, vertical.y2)
}

function testStreetsAvoidObstacles() {
  const city = layout(sample(371))
  const obstacles = [...city.lots.values(), ...city.plazas]
  assert.equal(city.roads.filter(r => r.major).length, 7)
  for (const {x1,y1,x2,y2} of city.roads) {
    assert.ok([x1,y1,x2,y2].every(Number.isFinite))
    assert.ok((x1 === x2) !== (y1 === y2))
    for (const r of obstacles) {
      assert.ok(Math.max(x1,x2) <= r.x-r.w/2 || Math.min(x1,x2) >= r.x+r.w/2 ||
        Math.max(y1,y2) <= r.y-r.d/2 || Math.min(y1,y2) >= r.y+r.d/2)
    }
  }
}

function testMergedFootprints() {
  const f = {bytes:8192, loc:46, weight:0.5}
  const one = measure({files:[f]})
  const merged = measure({files:[f,f,f], moduleCount:3})
  assert.deepEqual(merged, one)
  assert.equal(measure({files:Array(25).fill({weight:0.1})}).count, 2.499999761581421)
}

function testNativeDistrictScores() {
  const city = layout(['a','🍊','金','Ａ'].map((district, i) => ({
    id:district, district, districtLabel:i===2 ? '金/SRC' : undefined, districtPriority:i ? 2 : 1, files:Array(9-i).fill({loc:100})
  })))
  assert.deepEqual(city.districts.slice(0,2).map(r=>r.name), ['金/SRC','Ａ'])
}

function testWeightedSkyline() {
  const b = {files:[{loc:68, weight:1}], fanIn:4, fanOut:8, heat:.75}
  const expected = 10 * (1 + .48*Math.log(5) + .22*Math.log(9)) * (1 + .24*.75)
  assert.ok(Math.abs(measure(b).weight - expected) < 1e-8)
  assert.ok(measure({...b,fanIn:8,fanOut:4}).weight > expected)
}

test('empty city and single lot at the origin', testEmptyAndOrigin)
test('independent of traversal order, streets remain open', testOrderIndependent)
test('normal footprints use source bytes, number of files and a capped area', testNormalFootprints)
test('styles have different height curves, shared city peak changes without moving lots', testHeightCurves)
test('commits reserve removed lots and never mutate or reflow previous snapshots', testCommitStability)
test('single-directory additions fill adjacent streets without sprawling', testSingleDirAdditions)
test('monorepo boundaries and dedicated plazas are independent from graph groups', testMonorepoPlazas)
test('height uses weighted lines, limits individual files and normalizes merged modules', testHeightWeights)
test('footprints weight file sizes independently and shrink only below half a file', testFootprintWeights)
test('language split uses the real path and display name for shape, full district path for orientation', testLanguageSplit)
test('district priority combines file and byte weights, and ignores graph connectivity', testDistrictPriority)
test('the repo root hashes as an empty string and both orientations reserve a street', testRepoRootHash)
test('streets connect rows and avoid lots and plazas', testStreetsAvoidObstacles)
test('merged module footprints use average file count and bytes', testMergedFootprints)
test('native district scores override post-merge totals and tie on UTF-8 paths', testNativeDistrictScores)
test('weighted skyline treats incoming and outgoing module counts asymmetrically', testWeightedSkyline)
