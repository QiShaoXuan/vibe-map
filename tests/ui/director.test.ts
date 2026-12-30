import test from 'node:test'
import assert from 'node:assert/strict'
import {activityTarget,createDirector} from '../../src/ui/director.ts'
import {city} from '../../src/render/view.ts'
import {model} from '../../src/scoring/model.ts'

const files=['a/app.ts','a/other.ts','a/test.py','aa/test.ts','d/e/f.ts'].map(path=>({
  path,language:path.endsWith('.py')?'Python':'TypeScript',loc:110
}))
const data=model({files,edges:[]})

test('文件、模块、拆楼目录和父目录定位同一批地块，不误配相似前缀',()=>{
  const a=data.byPath.get('a/app.ts')
  assert.notEqual(a,data.byPath.get('a/test.py'))
  assert.equal(activityTarget(data,'./a/'),a)
  for(const b of data.buildings){
    assert.equal(activityTarget(data,b.id),b.id)
    for(const f of b.files)assert.equal(activityTarget(data,f.path),b.id)
  }
  assert.equal(activityTarget(data,'d'),data.byPath.get('d/e/f.ts'))
  assert.equal(activityTarget(data,'aaa'),undefined)
})
test('跟随、手动和巡航互斥，连续读写合并取景，切历史和手动操作丢弃排队镜头',()=>{
  let time=0,live=true,status,queue=new Set(),visits=[],flight=[]
  const map={frameGroup:ids=>visits.push(ids),cancel(){},tourStops:()=>[1,2,3],goTo:p=>flight.push(p),inFrame:id=>visits.at(-1)?.includes(id)}
  const d=createDirector({map,focus:id=>visits.push(id),state:s=>status=s,live:()=>live,now:()=>time,
    later:f=>{queue.add(f);return f},clear:f=>queue.delete(f)})
  function tick(){time+=4000;const prev=queue;queue=new Set();prev.forEach(f=>f())}
  d.track('a');d.toggleFollow()
  assert.deepEqual(visits,[])
  d.track('a');d.track('b','write');d.track('c','search')
  assert.deepEqual(visits,['a'])
  tick()
  assert.deepEqual(visits,['a',['b','c']])
  d.track('b');d.track('c');tick()
  assert.deepEqual(visits,['a',['b','c']])
  d.track('d');d.track('e');d.manual();tick()
  assert.deepEqual(visits,['a',['b','c'],'d'])
  assert.deepEqual(status,{tour:false,follow:'paused'})
  d.toggleFollow();d.toggleTour();d.track('e');tick()
  assert.deepEqual(status,{tour:true,follow:'paused'})
  assert.deepEqual(flight,[1,2])
  d.toggleFollow();tick()
  assert.deepEqual(flight,[1,2])
  assert.deepEqual(status,{tour:false,follow:'on'})
  d.track('a');d.track('f');live=false;tick()
  assert.deepEqual(visits,['a',['b','c'],'d','a'])
  d.toggleTour();tick();tick();tick()
  assert.deepEqual(status,{tour:false,follow:'paused'})
  assert.deepEqual(flight,[1,2,1,2,3])
})

test('书签恢复视角，空格平移，Z 定点飞行，巡航取景和实时事件隔离',t=>{
  const globals={devicePixelRatio:1,requestAnimationFrame:()=>1,ResizeObserver:class{observe(){}},matchMedia:()=>({matches:true})}
  for(const [key,value] of Object.entries(globals)){
    const old=globalThis[key]
    t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old})
    globalThis[key]=value
  }
  const canvas={clientWidth:960,clientHeight:750,style:{},getContext:()=>({scale(){}}),addEventListener(){},setPointerCapture(){}}
  const map=city(canvas,{name:()=>'repo',tip(){}})
  map.set(data,null)
  const full=map.vector(),start=map.pose()
  map.rotate(.85,.15);map.pan(36,0);map.zoom(1.6)
  const saved=map.pose(),rotated=map.vector()
  map.home()
  assert.ok(map.vector()===full)
  map.goTo(saved)
  assert.ok(map.vector()===rotated)
  map.configure({space:true})
  const mouse={button:0,pointerType:'mouse',pointerId:1,clientX:150,clientY:200}
  canvas.onpointerdown(mouse)
  mouse.clientX+=50;mouse.clientY+=30
  canvas.onpointermove(mouse);canvas.onpointerup(mouse)
  const moved=map.pose()
  assert.equal(moved.heading,saved.heading)
  assert.equal(moved.target,saved.target)
  assert.equal(moved.x,saved.x+50)
  assert.equal(moved.y,saved.y+30)
  map.zoomHere()
  const z=map.pose(),k=z.scale/moved.scale
  assert.ok(Math.abs(z.x-(480+(moved.x-200)*k))<1e-8)
  assert.ok(Math.abs(z.y-(375+(moved.y-230)*k))<1e-8)
  assert.equal(z.scale,Math.min(moved.scale*2.8,64))
  const stops=map.tourStops()
  assert.deepEqual(stops.slice(1).map(p=>[p.heading,p.target]),[[.52,.36],[1.45,.77],[2.3,.56],[1.1,.68]])
  assert.equal(stops[0].scale,start.scale)
  for(const stop of stops){
    map.goTo(stop)
    assert.doesNotMatch(map.vector(),/NaN|Infinity/)
  }
  const clean=map.vector()
  assert.equal(map.event({path:'aa',kind:'read'}),'aa')
  assert.equal(map.event({path:'aa/test.ts',kind:'edit'}),'aa')
  assert.ok(map.vector()===clean)
  map.clearEvents()
})
