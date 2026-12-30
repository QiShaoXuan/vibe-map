import test from 'node:test'
import assert from 'node:assert/strict'
import {rgba,depthAt} from '../../src/render/renderer.ts'
import {fileOrder} from '../../src/city/architecture.ts'

test('立面深度以指针处的三角形插值为准',()=>{
  const a=[[0,0,1],[10,0,11],[10,10,11],[0,10,1]]
  const b=a.map(([x,y])=>[x,y,6])
  assert.ok(depthAt(a,8,2)>depthAt(b,8,2))
  assert.ok(depthAt(a,2,8)<depthAt(b,2,8))
  assert.equal(depthAt(a,5,5),6)
  assert.equal(depthAt(a,-1,7),-Infinity)
  assert.equal(depthAt([a[0],a[1],a[1]],5,0),-Infinity)
})

test('GPU 接受网格的十六进制和 rgba 色值',()=>{
  assert.deepEqual(rgba('#ff0000'),[1,0,0,1])
  assert.deepEqual(rgba('#00ff0080'),[0,1,0,128/255])
  assert.deepEqual(rgba('rgba(51,102,153,.32)'),[.2,.4,.6,.32])
})

test('文件标签保留 20 次以上的修改，字节折算上限和楼层索引',()=>{
  const order=fileOrder([{loc:20,edits:24},{loc:2000,weight:.25},{bytes:4800,loc:20},{loc:100},{bytes:500000}])
  assert.deepEqual(order.map(x=>x.i),[4,0,1,2,3])
  assert.equal(order[0].weight,Math.fround(262144/48))
  assert.equal(order[1].weight,620)
})
