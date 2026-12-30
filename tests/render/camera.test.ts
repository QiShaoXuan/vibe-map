import test from 'node:test'
import assert from 'node:assert/strict'
import {framing,flight,zoomPercent,orbitStep,releaseOrbit,coastOrbit,wrapAngle} from '../../src/render/camera.ts'

test('环绕可连续跨过 ±π，俯角与方向独立，近等轴视角时减速',()=>{
  const velocity={x:0,y:0},start=Math.PI/4
  assert.deepEqual(orbitStep(0,100,100,.016,velocity),[-.75,.65])
  assert.ok(Math.abs(orbitStep(start,100,0,.016,velocity)[0]+.75*.45)<1e-8)
  let angle=start
  for(let i=0;i<24;i++){
    const [da]=orbitStep(angle,Math.PI/6/.0075,0,.016,velocity,true)
    angle=wrapAngle(angle+da)
    assert.ok(Math.abs(angle)<=Math.PI)
  }
  assert.ok(Math.abs(start-angle)<1e-10)
  assert.ok(Math.abs(velocity.x)<=5.5&&Math.abs(velocity.y)<=3.5)
})

test('快速松开有惯性，停住再松开可吸附，按住 Option 不吸附',()=>{
  const angle=Math.PI/4+.025,v={x:2,y:-1}
  const fast=releaseOrbit(angle,v,.01)
  assert.deepEqual(fast,{x:2,y:-1,remaining:0})
  assert.deepEqual(coastOrbit(fast,.02),[.04,-.02])
  assert.ok(fast.x<2&&fast.y> -1)
  const slow=releaseOrbit(angle,v,.06)
  assert.equal(slow.x,0)
  assert.equal(slow.y,0)
  let end=angle
  for(let i=0;i<120;i++)end+=coastOrbit(slow,.016)[0]
  assert.ok(Math.abs(end-Math.PI/4)<1e-9)
  assert.equal(releaseOrbit(angle,v,.06,true).remaining,0)
})
test('远距离飞行中点拉远到较小比例的 72%，首尾严格对齐',()=>{
  const from=[50,50,1],to=[400,50,3]
  const arc=flight(from,to,100,100)
  assert.deepEqual(arc.sample(0),from)
  assert.deepEqual(arc.sample(1),to)
  assert.ok(Math.abs(arc.sample(.5)[2]-.72)<1e-7)
  assert.ok(arc.duration<=880 && arc.duration>420)
})
test('近距离飞行按对数比例插值，聚焦为右侧卡片留白',()=>{
  const arc=flight([50,50,1],[50,50,2],100,100)
  assert.ok(Math.abs(arc.sample(.5)[2]-2**(31/32))<1e-7)
  const f=framing(704,856,{w:6,d:8,h:30},Math.atan(Math.SQRT1_2))
  assert.equal(f.x,12+.48*354)
  assert.ok(Math.abs(f.scale-.68*856/(30*Math.sqrt(2/3)+10/Math.sqrt(3)))<1e-7)
})

test('工具栏以适配窗口为 100%，保留极小比例的下限',()=>{
  assert.equal(zoomPercent(3.5,3.5),100)
  assert.equal(zoomPercent(3.15,3.5),90)
  assert.equal(zoomPercent(15.045,2),752)
  assert.equal(zoomPercent(.06,90),5)
  assert.equal(zoomPercent(.06,0),120)
})
