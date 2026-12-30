import test from 'node:test'
import assert from 'node:assert/strict'
import {model} from '../../src/scoring/model.ts'
import {partition} from '../../src/scoring/modules.ts'

test('多语言拆楼后独立计分，按文件映射环路与共同修改',()=>{
  const files=[['a.ts','TypeScript',8000],['b.js','JavaScript',3000],['notes.md','Markdown',70000],['c.json','JSON',500]]
    .map(([name,language,bytes],i)=>({path:'services/foo/test/'+name,language,bytes,loc:i+1}))
  const [a,b,c]=files.map(f=>f.path)
  const edges=[{from:a,to:b},{from:b,to:c,type:true}]
  const history=Array.from({length:5},()=>({paths:[a,b,c]}))
  const data=model({files,edges},history)
  const [ts,js]=data.buildings
  assert.equal(ts.name,'test · TypeScript')
  assert.equal(ts.district,'services/foo')
  assert.equal(ts.files.length,3)
  assert.equal(js.files.length,1)
  assert.equal(js.name,'test · JavaScript')
  assert.equal(data.byPath.get(c),ts.id)
  assert.equal(data.byPath.get(b),js.id)
  assert.equal(data.cycles,1)
  assert.equal(data.temporal[0].weight,5)
  assert.equal(model({files,edges},history,false).cycles,0)
})
test('纯配置楼、测试语言、真实名称碰撞与历史变动',()=>{
  const files=[{path:'x/package.json',language:'JSON',bytes:5000},{path:'x/notes.md',language:'Markdown'},
    {path:'x/src/z.tsx',language:'TypeScript'},{path:'x/src/y.ts',language:'TypeScript'},
    {path:'x/src · TSX/z.ts',language:'TypeScript'},{path:'tests/a.json',language:'JSON'}]
  const groups=partition(files)
  assert.equal(groups[0].name,'x · package.json')
  assert.equal(groups[0].sidecar,true)
  assert.equal(groups[1].district,'x')
  assert.equal(groups[4].files[0].weight,.52)
  assert.equal(groups[4].sidecar,false)
  assert.equal(new Set(groups.map(b=>b.id)).size,groups.length)
})
test('大仓库先保留每个街区首楼，聚合时不丢文件',()=>{
  const files=Array.from({length:600},(_,i)=>({path:'packages/pkg'+(i%50)+'/'+i+'/index.ts',language:'TypeScript',loc:i+1}))
  const groups=partition(files)
  assert.ok(groups.length<=249)
  assert.equal(new Set(groups.map(b=>b.district)).size,41)
  assert.equal(new Set(groups.flatMap(b=>b.files.map(f=>f.path))).size,600)
  assert.equal(groups.reduce((s,b)=>s+b.moduleCount,0),600)
})

const source=(path,language='TypeScript',bytes=1024)=>({path,language,bytes})
test('目录、包清单与供应商边界以完整相对路径分区，重名标签回退为大写路径',()=>{
  const groups=partition([
    source('app.ts'),source('src/lib/internal/source/cache/a.ts'),
    source('apps/cache/a.ts'),source('apps/cache/tools/go.mod','Text'),
    source('apps/cache/tools/src/nested/b.ts'),source('services/worker/vendor/x/package.json','JSON'),
    source('services/worker/vendor/y/lib/a.ts'),source('src/lib/index.ts')
  ],'demo')
  assert.deepEqual(groups.map(b=>[b.district,b.districtLabel]),[
    ['.','DEMO'],['src/lib/internal/source/cache','SRC/LIB/INTERNAL/SOURCE/CACHE'],
    ['apps/cache','APPS/CACHE'],['apps/cache/tools','TOOLS'],['apps/cache/tools','TOOLS'],
    ['services/worker/vendor','VENDOR'],['services/worker/vendor','VENDOR'],['src/lib','LIB']
  ])
})

test('超过 32 个直接目录且子区至少有 8 个目录才拆分，语言数量不影响阈值',()=>{
  function divide(total,part){
    const files=Array.from({length:total},(_,i)=>source('packages/p/src/'+(i<part?'ui':'other')+'/'+i+'/a.ts'))
    files.push(source('packages/p/src/ui/0/a.js','JavaScript'))
    return partition(files).find(b=>b.path==='packages/p/src/ui/0').district
  }
  assert.equal(divide(32,8),'packages/p')
  assert.equal(divide(33,7),'packages/p')
  assert.equal(divide(33,8),'packages/p/src/ui')
})

test('40 区以外的楼并入根区，根区保留原排序权重，不存在时以零分追加',()=>{
  const files=Array.from({length:42},(_,i)=>source('d'+String(i).padStart(2,'0')+'/a.ts'))
  const groups=partition(files.slice().reverse())
  const spill=groups.filter(b=>b.district==='.')
  assert.deepEqual(spill.map(b=>b.path).sort(),['d40','d41'])
  assert.ok(spill.every(b=>b.districtPriority===0))
  const root=partition([source('main.ts'),...files]).filter(b=>b.district==='.')
  assert.equal(root.length,4)
  assert.ok(root.every(b=>b.districtPriority===3))
  assert.equal(new Set(partition(files,'demo',false).map(b=>b.district)).size,42)
})

test('第 208 栋后按建筑风格合并，单独一栋保留身份，多栋按平均规模排序',()=>{
  const large=Array.from({length:208},(_,i)=>source('services/p/mod'+i+'/a.ts','TypeScript',4096))
  const small=[source('services/p/mini/a.ts'),source('services/p/static/a.css','CSS'),source('services/p/single/a.go','Go')]
  const groups=partition([...small,...large])
  const combined=groups.find(b=>b.moduleCount===2)
  assert.equal(groups.length,210)
  assert.equal(combined.name,'P · SKIN ×2')
  assert.equal(combined.path,'services/p')
  assert.equal(combined.priority,3)
  assert.equal(combined.districtPriority,208*4+3*3)
  assert.deepEqual(combined.files.map(f=>f.path),small.slice(0,2).map(f=>f.path))
  assert.ok(groups.some(b=>b.id==='services/p/single'&&b.name==='single'))
})
