import test from 'node:test'
import assert from 'node:assert/strict'
import {viaduct,routes,conduit,cycleKnot} from '../../src/city/viaduct.ts'
import {overview,framing,zoomPitch} from '../../src/render/camera.ts'

test('取景以投影边界中心为准，卡片按实际尺寸留白',()=>{
  const view=overview(1000,500,{left:-10,right:40,top:-40,bottom:60})
  assert.deepEqual(view,{x:440,y:226,scale:4})
  assert.equal(overview(40,40,{left:1,right:1,top:1,bottom:1}).scale,90)
  assert.equal(overview(400,400,{left:-10000,right:10000,top:0,bottom:0}).scale,.06)
  const {x}=framing(704,856,{w:6,d:8,h:14},.62,292/326)
  assert.ok(Math.abs(x-198)<1)
})
test('高架连接高度、道路边缘和采样数量',()=>{
  const v=viaduct({x:0,y:0,h:1},{x:48,y:0,h:80})
  assert.deepEqual(v.at(0),[0,0,.9])
  assert.deepEqual(v.at(1),[48,0,1.6])
  assert.equal(v.steps,10)
  for(let i=0;i<=v.steps;i++){
    const a=v.at(i/v.steps,1),b=v.at(i/v.steps,-1)
    assert.ok(Math.abs(Math.hypot(a[0]-b[0],a[1]-b[1])-2*v.halfWidth)<1e-6)
    assert.equal(a[2],b[2])
  }
  const w=viaduct({x:0,y:0,h:100},{x:300,y:0,h:100},2,1e5)
  assert.equal(w.steps,14)
  assert.equal(w.halfWidth,.36)
  assert.equal(w.strokeWidth,1.06)
  assert.deepEqual(w.control,[150,-18,16.2])
})
test('高架向外弯曲，穿过原点时交错避让',()=>{
  const a={x:-8,y:0,h:10},b={...a,x:8}
  assert.ok(viaduct(a,b,0).control[1]<0)
  assert.ok(viaduct(a,b,1).control[1]>0)
  assert.ok(viaduct({...a,y:1},{...b,y:1},0).control[1]>1)
})
test('缩放俯角按相对倍率渐变，远近两端钳位',()=>{
  assert.equal(zoomPitch(2,2),Math.atan(Math.SQRT1_2))
  assert.equal(zoomPitch(12,2),.44)
  assert.equal(zoomPitch(.1,2),.82)
  assert.ok(Math.abs(zoomPitch(Math.exp(.825),1)-(.44+Math.atan(Math.SQRT1_2))/2)<1e-10)
})
const link=(from,to,weight=1)=>({from,to,weight,edges:[{kind:1}]})
test('双向合并保留主方向，优先跨区，单楼最多四条高架',()=>{
  const buildings=Array.from({length:6},(_,id)=>({id,district:id>1?1:0}))
  const {bridges,conduits}=routes(buildings,[link(0,1,50),link(0,2),link(2,0,4),link(0,3),link(0,4),link(0,5)])
  assert.deepEqual(bridges.map(b=>[b.from,b.to,b.weight]),[[2,0,5],[0,3,1],[0,4,1],[0,5,1]])
  assert.deepEqual(conduits.map(b=>b.to),[1])
  assert.equal(bridges[0].edges.length,2)
})
test('路网根据城市规模分别限制高架与地面管线',()=>{
  for(const n of [24,200]){
    const buildings=Array.from({length:n},(_,id)=>({id,district:id}))
    const links=buildings.flatMap(b=>buildings.slice(b.id+1).map(c=>link(b.id,c.id)))
    const {bridges,conduits}=routes(buildings,links)
    assert.equal(bridges.length,n===24?30:56)
    assert.equal(conduits.length,n===24?40:72)
  }
})
test('同区主关系须超过次关系两倍，跨区持平或有强关系即可架桥',()=>{
  function check(cross,p,q,strong=false){
    const buildings=[{id:0,district:0},{id:1,district:+cross}]
    const {bridges}=routes(buildings,[{from:0,to:1,weight:2,edges:[
      {routeWeight:p,strong},{routeWeight:q,secondary:true},
    ]}])
    return bridges.length
  }
  assert.equal(check(false,6,3,true),0)
  assert.equal(check(false,7,3),1)
  assert.equal(check(true,4,4),1)
  assert.equal(check(true,3,4),0)
  assert.equal(check(true,3,4,true),1)
})
test('地下管道有四种埋深，折角交错，两端都回到地面',()=>{
  const a={x:0,y:0},b={x:10,y:-20}
  const {points}=conduit(a,b)
  assert.deepEqual(points.slice(0,2),[[0,0,0],[0,0,-1.8]])
  assert.deepEqual(points.slice(-2),[[10,-20,-1.8],[10,-20,0]])
  assert.ok(Math.abs(points[2][0]-8.3)<1e-6)
  assert.equal(points[2][1],0)
  assert.equal(conduit(a,b,1).points[2][0],0)
  assert.equal(conduit(a,b,3,1e5).strokeWidth,.98)
  assert.deepEqual(conduit(a,b,4).points,points)
})

test('环路双股曲线使用 36 段且端点相交',()=>{
  const {left,right,width}=cycleKnot({x:2,y:4,h:25},{x:12,y:4,h:10},0,12,.5)
  assert.equal(left.length,37)
  assert.deepEqual(left[0],[2,4,18])
  assert.deepEqual(right[36],[12,4,8.4])
  assert.equal(left[18][0],7)
  assert.ok(left[18][2]<right[18][2])
  assert.ok(Math.abs((left[18][2]+right[18][2])/2-(18+2*29.3+8.4)/4)<1e-6)
  assert.ok(width>1.3&&width<1.4)
})
