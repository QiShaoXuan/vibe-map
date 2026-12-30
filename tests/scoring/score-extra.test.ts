import test from 'node:test'
import assert from 'node:assert/strict'
import { model } from '../../src/scoring/model.ts'

const file = (path, props) => ({path, language:'TypeScript', loc:10, ...props})
const connect = (a,b,kind,weight) => ({from:a.path, to:b.path, kind, weight})
const approx = (a,b) => assert.ok(Math.abs(a-b) < 1e-9, a+' vs '+b)
function focus(files, edges=[]) {
  return model({files,edges}).buildings.find(b => b.files.some(f => f.path === files[0].path)).metrics
}

test('state ratio weighs only outgoing links and keeps the greater of edge share and leak density',()=>{
  const files = ['a/i.ts','b/i.ts','c/i.ts','d/i.ts'].map(path => file(path))
  const [a,b,c,d] = files
  const edges = [connect(a,b,0),connect(a,c,1),connect(a,d,2),connect(b,a,3)]
  const m = focus(files,edges)
  approx(m.stateRatio,1/1.85)
  approx(m.propagation,0.4 + 0.3/1.85)
  approx(m.share,0.25/1.85)
  assert.equal(m.reciprocal,true)
  assert.equal(m.primary,'Cross-district SCC (2)')
  a.leaks = 8
  const m2 = focus(files,[connect(a,b,0,4),connect(a,c,3)])
  approx(m2.stateRatio,1.25/5.25)
  approx(m2.state,(8-1.5)/8)
  assert.equal(m2.primary,'Mutable state leak')
})

test('a weak link in a large SCC escapes the cap unless there is a reciprocal edge',()=>{
  const files = Array.from({length:10},(_,i)=>file('core/'+i+'/i.ts'))
  const edges = files.slice(0,9).map((f,i)=>connect(f,files[(i+1)%9],i===0?0:1))
  edges.push(connect(files[0],files[9],2))
  const m = focus(files,edges)
  approx(m.share,0.2)
  approx(m.knot,0.1+0.22*0.2)
  assert.equal(m.ceiling,100)
  const strong = focus(files,[...edges,connect(files[1],files[0])])
  assert.equal(strong.ceiling,77)
  assert.equal(strong.primary,'Intra-district SCC (9)')
})

test('cohesion excludes category 2+ as bridges and takes half of normalized entropy',()=>{
  const files = Array.from({length:6},(_,i)=>file('lib/'+i+(i===5?'.test.ts':'.ts')))
  const edges = files.slice(0,5).map(f=>connect(f,files[5]))
  const m = focus(files,edges)
  approx(m.fracture,3/4)
  approx(m.cohesion,3/8)
  assert.equal(m.primary,'Cohesion fracture')
  const targets = Array.from({length:5},(_,i)=>file('out/'+i+'/i.ts'))
  const expanded = [...files,...targets]
  const links = targets.map(t=>connect(files[0],t,1))
  approx(focus(expanded,links).dispersion,0.1)
  links[0].kind = 3
  const p = 1.25/(1.25+4*.6), q = (1-p)/4
  approx(focus(expanded,links).dispersion,-(p*Math.log(p)+4*q*Math.log(q))/Math.log(5)/10)
})

test('no internal edges and main-sequence drift use their own size cutoffs',()=>{
  const files = Array.from({length:18},(_,i)=>file('lib/'+i+'.ts'))
  approx(focus(files).fracture,8/18)
  assert.equal(focus(files.slice(0,11)).fracture,0)
  assert.equal(focus(files).primary,'Balanced axiomatic module')
  const [a,b,c,d] = ['a','b','c','d'].map(x=>file(x+'/i.ts'))
  a.abstracts = 5
  a.declarations = 5
  const m = focus([a,b,c,d],[connect(a,b),connect(a,c),connect(d,a)])
  approx(m.abstraction,1)
  approx(m.instability,2/3)
  approx(m.distance,2/3)
  approx(m.drift,.75*(2/3-.32)/.68)
  assert.equal(m.primary,'Main-sequence drift')
})

test('the adjusted cognitive score drives P95 and the oversized-file cutoff',()=>{
  const files = [file('lib/one.ts',{loc:2000,cognitivePeak:30,cognitive:40,cognitiveTotal:130})]
  const edge = focus(files)
  assert.equal(edge.p95,40)
  assert.equal(edge.ceiling,100)
  files[0].cognitive++
  const over = focus(files)
  assert.equal(over.ceiling,68)
  assert.match(over.primary,/^God-file /)
})

test('historical paths count toward both co-change limits before projecting to current modules',()=>{
  const paths = ['a/live.ts','b/live.ts']
  const files = paths.map(path=>file(path))
  const deleted = Array.from({length:39}, (_,i)=>'gone/'+i+'.ts')
  const five = paths => Array.from({length:5},()=>({paths}))
  const penalty = history => model({files,edges:[]},history).buildings[0].metrics.temporal
  assert.equal(penalty(five([...paths,...deleted])),0)
  assert.equal(penalty(five([...paths,...deleted.slice(0,38)])),.55)
  // 33 historical files with six shared commits occupy all 512 slots.
  const archived = Array.from({length:6},()=>({paths:deleted.slice(0,33)}))
  assert.equal(penalty([...archived,...five(paths)]),0)
  assert.equal(penalty([...archived.map(c=>({paths:c.paths.slice(0,32)})),...five(paths)]),.55)
})

test('the last co-change slot breaks ties in UTF-8 path order',()=>{
  const paths = ['Ａ/one.ts','Ｂ/two.ts']
  const files = paths.map(path=>file(path))
  const commits = (n,paths)=>Array.from({length:n},()=>({paths}))
  const batch = n => commits(6,Array.from({length:n},(_,i)=>'old/'+n+'/'+i+'.ts'))
  // 496 + 15 stronger pairs leave one slot. Plain JS sorting puts emoji first.
  const history = [...batch(32),...batch(6),...commits(5,['🌵/one.ts','🌿/two.ts']),...commits(5,paths)]
  assert.equal(model({files,edges:[]},history).buildings[0].metrics.temporal,.55)
})

test('同一文件的类型和值导入只计算一次依赖强度，详情仍保留两行',()=>{
  const files=['a/i.ts','b/i.ts','c/i.ts'].map(path=>file(path))
  const [a,b,c]=files
  const edges=[{...connect(a,b,1),type:true,line:1},{...connect(a,b,1),line:2},connect(a,c,2)]
  const data=model({files,edges})
  approx(focus(files,edges).stateRatio,1/1.6)
  assert.deepEqual(data.links.find(l=>l.to==='b').edges.map(e=>e.line),[1,2])
})
