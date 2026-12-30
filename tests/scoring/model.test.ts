import test from 'node:test'
import assert from 'node:assert/strict'
import { model } from '../../src/scoring/model.ts'

const file = (path, props) => ({path, loc: 20, language: 'TypeScript', complexity: 1, mutable: 0, ...props})
const edge = (from, to, type = false) => ({ from, to, type, line: 1 })

test('per-language aggregation, same-directory links, explicit root, unresolved and local imports', () => {
  const files = [file('index.ts'), file('src/lib/a.ts'), file('src/lib/b.js',{language:'JavaScript',loc:40})]
  const edges = [edge('index.ts','src/lib/a.ts'),edge('index.ts','src/lib/b.js'),
    edge('src/lib/a.ts','src/lib/b.js'),edge('src/lib/b.js','missing.ts')]
  const input = {files,edges}
  const before = structuredClone(input)
  const { buildings, links, cycles } = model(input)
  assert.deepEqual(input, before)
  assert.equal(buildings.length, 3)
  assert.equal(buildings[1].district, 'src/lib')
  assert.equal(buildings[1].language, 'JavaScript')
  assert.equal(buildings[1].loc, 40)
  assert.deepEqual(links.map(e=>[e.from,e.to,e.weight]), [
    ['.','src/lib · TypeScript',1],['.','src/lib · JavaScript',1],
    ['src/lib · TypeScript','src/lib · JavaScript',1]])
  assert.equal(cycles, 0)
})

test('package entry modes are mutually exclusive and respect the type filter', () => {
  const files = ['a/main.ts','b/index.ts','c/entry.ts'].map(p=>file(p))
  const edges = [{...edge(files[0].path,files[1].path),manifestEntry:false},
    {...edge(files[0].path,files[2].path),manifestEntry:true},edge(files[1].path,files[0].path,true)]
  const input = {files,edges}
  const plain = model(input), extended = model(input,[],true,{manifestEntries:true})
  assert.deepEqual([plain.links[0].to,plain.cycles,plain.edgeCount],['b',1,2])
  assert.deepEqual([extended.links[0].to,extended.cycles,extended.edgeCount],['c',0,2])
  assert.equal(model(input,[],false).edgeCount,1)
})

test('a type-only back edge closes a 13-module cycle without merging its one-way neighbor', () => {
  const files = Array.from({length:15}, (_,i) => file('features/' + i + '/index.ts'))
  const edges = files.slice(1).map((f,i) => edge(files[i].path, f.path))
  edges.push(edge(files[12].path, files[0].path, true),edge(files[14].path, files[13].path))
  const full = model({ files, edges })
  assert.equal(full.cycles, 2)
  for (const b of full.buildings.slice(0,13)) {
    assert.equal(b.cycle.length, 13)
    assert.ok(b.cycle.includes(b.id))
    assert.match(b.issues.join(' '), /区内循环/)
  }
  assert.deepEqual(full.buildings[14].cycle, ['features/13','features/14'])
  const runtime = model({ files, edges }, [], false)
  assert.equal(runtime.cycles, 1)
  assert.deepEqual(runtime.buildings[12].cycle, [])
  assert.ok(runtime.score.ind > full.score.ind)
  assert.equal(runtime.score.inf, full.score.inf)
})

test('timeline compression preserves separate edits and true joint commits', () => {
  const paths=['a/x','b/y','c/z']
  const files=paths.map(p=>file(p))
  const batches=Array.from({length:5},()=>[[0,1],[2]]).flat()
  const data=model({files,edges:[]},[{paths,batches}])
  assert.deepEqual(data.temporal,[{from:'a',to:'b',weight:5}])
  assert.deepEqual(data.buildings.map(b=>b.files[0].edits),[5,5,5])
  assert.equal(data.buildings.find(b=>b.id==='c').metrics.temporal,0)
  const original=model({files,edges:[]},batches.map(ids=>({paths:ids.map(i=>paths[i])})))
  assert.deepEqual(data.buildings.map(b=>b.heat),original.buildings.map(b=>b.heat))
  assert.ok(data.buildings[0].heat < data.buildings[2].heat)
})

test('co-change counts a directory once per commit and diagnoses only unlinked pairs', () => {
  const files = ['a/x','a/y','b/z'].map(p=>file(p))
  const history = Array.from({length:5}, () => ({paths:['a/x','b/z','a/y','a/y','gone']}))
  assert.equal(model({files,edges:[]},history.slice(1)).buildings[0].metrics.temporal,0)
  const result = model({files,edges:[]},history)
  assert.deepEqual(result.temporal, [{from:'a',to:'b',weight:5}])
  assert.equal(result.buildings[0].churn, 5)
  assert.match(result.buildings[0].issues.join(' '), /隐性耦合/)
  const linked = model({files,edges:[edge('b/z','a/x')]},history)
  assert.deepEqual(linked.buildings[0].issues, [])
  const many = Array.from({length:41}, (_,i)=>file(i+'/index.ts'))
  const bulk = model({files:many,edges:[]},[{paths:many.map(f=>f.path)}])
  assert.deepEqual(bulk.temporal, [])
  assert.equal(bulk.buildings[0].churn, 1)
})

test('file size and complexity affect INF, history adds a hotspot and scores combine geometrically', () => {
  const files = [file('lib/big.ts', {loc:2500, cognitive:10, cognitiveTotal:100, leaks:150})]
  const result = model({files,edges:[]}, Array.from({length:18}, () => ({paths:[files[0].path]})))
  const {issues,score} = result.buildings[0]
  assert.match(issues.join(' '), /可变状态.*复杂度长尾.*超大文件.*热点/)
  assert.equal(score.inf, 26)
  assert.equal(score.ind, 96)
  assert.equal(score.aai, Math.round(96.22**0.58 * 26.24**0.42))
  assert.equal(score.grade, 'C')
  assert.deepEqual(result.score,score)
})

test('repository uses a weighted blend of arithmetic and harmonic means', () => {
  const files = [file('a/x', {loc:400}),file('b/y', {loc:100, complexity:100})]
  const {score, buildings} = model({files,edges:[]})
  const [a,b] = buildings.map(x=>x.score.inf)
  assert.equal(score.inf, Math.round(0.6 * (2*a+b)/3 + 0.4 * 3/(2/a+1/b)))
  assert.deepEqual(model({files:[],edges:[]}).score, {aai:0, ind:0, inf:0, grade:'D'})
})

test('hidden coupling uses the strongest pair, not a sum over files in a directory', () => {
  const files = ['a/u','a/v','b/z'].map(path => file(path))
  const history = Array.from({length:5}, () => ({paths:['a/u','a/v','b/z']}))
  history.push({paths:['a/u','a/v']},{paths:['a/v']})
  const {buildings} = model({files,edges:[]},history)
  assert.equal(buildings[0].metrics.temporal, 0.55 * (5/6))
  assert.equal(buildings[1].metrics.temporal, buildings[0].metrics.temporal)
})

test('module SCC flags and caps distinguish cross-district and local cycles', () => {
  for (const [other,limit] of [['feature/y',77],['other/y',61]]) {
    const files = [file('feature/x/a'),file(other+'/b')]
    const edges = [edge(files[0].path,files[1].path),edge(files[1].path,files[0].path)]
    const {buildings,score} = model({files,edges})
    assert.equal(buildings[0].metrics.ceiling,limit)
    assert.ok(buildings[0].score.aai <= limit)
    assert.ok(score.aai <= limit)
    assert.equal(buildings[0].reach,1)
  }
})

test('diamond descendants count once, internal SCCs do not create module cycles', () => {
  const files = ['a/u','a/v','b/u','c/u','d/u'].map(path => file(path))
  const edges = [['a/u','a/v'],['a/v','a/u'],['a/u','b/u'],['a/v','c/u'],['b/u','d/u'],['c/u','d/u']]
    .map(([a,b]) => edge(a,b))
  const {buildings,cycles} = model({files,edges})
  assert.equal(cycles,0)
  assert.equal(buildings[0].metrics.knot,0.28)
  assert.equal(buildings[0].reach,1)
  assert.equal(buildings[1].reach,1/3)
})

test('deep import chains avoid recursive stack limits', () => {
  const files = Array.from({length:12000}, (_,i) => file(i + '/index.ts'))
  const edges = files.slice(1).map((f,i) => edge(files[i].path, f.path))
  assert.equal(model({files,edges},[],true,{compact:false}).cycles, 0)
})
test('同改使用 Jaccard 系数，按文件数过滤大提交', () => {
  const files = Array.from({length:41},(_,i)=>file(i?'b/'+i:'a/u'))
  const paths = files.map(f=>f.path)
  const history = Array.from({length:5},()=>({paths}))
  assert.equal(model({files,edges:[]},history).buildings[0].metrics.temporal,0)
  const pairs = Array.from({length:5},()=>({paths:paths.slice(0,2)}))
  const extra = Array.from({length:10},()=>({paths:paths.slice(0,1)}))
  assert.equal(model({files,edges:[]},[...pairs,...extra]).buildings[0].metrics.temporal,0)
  assert.equal(model({files,edges:[]},[...pairs,...extra.slice(1)]).buildings[0].metrics.temporal,.55*(5/14))
})
test('文件热度取对数频率与最近修改位置的平方，历史切换不污染原快照',()=>{
  const files = [file('a/x'),file('b/z')]
  const {buildings} = model({files,edges:[]},[{paths:['a/x','b/z']},{paths:['b/z']}])
  assert.equal(buildings[0].heat,.62*Math.log(2)/Math.log1p(2)+.38*.25)
  assert.equal(buildings[1].heat,1)
  assert.equal(files[0].temperature,undefined)
})
