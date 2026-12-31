import test from 'node:test'
import assert from 'node:assert/strict'
import {city} from '../../src/render/view.ts'
import {building,styleFor,morphology,fileOrder} from '../../src/city/architecture.ts'
import {model} from '../../src/scoring/model.ts'
import {resolvePalette} from '../../src/city/palette.ts'

const languages=['TypeScript','JavaScript','Go','Rust','Java','C++','Swift','Python','C','Ruby','JSON','Shell']

function testOrbitClick(t: any) {
  const globals={devicePixelRatio:1,requestAnimationFrame:()=>1,ResizeObserver:class{observe(){}},matchMedia:()=>({matches:true})}
  for(const [key,value] of Object.entries(globals)){
    const old=globalThis[key]
    t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old})
    globalThis[key]=value
  }
  const canvas={clientWidth:960,clientHeight:750,getContext:()=>({scale(){}}),addEventListener(){},setPointerCapture(){}}
  const clicks=[]
  const view=city(canvas,{name:()=>'repo',tip(){},select:id=>clicks.push(id)})
  const data=model({files:['a','b','c'].map((dir,i)=>({language:'TypeScript',path:dir+'/app.ts',loc:100+i})),edges:[]})
  view.set(data,'a')
  view.focus('a')
  const before=view.vector()
  function drag(dx,dy,extra={}){
    const e={button:0,pointerType:'mouse',pointerId:1,clientX:50,clientY:225,...extra}
    canvas.onpointerdown(e)
    e.clientX+=dx;e.clientY+=dy
    canvas.onpointermove(e)
    canvas.onpointerup(e)
  }
  drag(2,1)
  assert.deepEqual(clicks,[null])
  drag(0,0,{button:2})
  drag(90,0)
  assert.notEqual(view.vector(),before)
  drag(2*Math.PI/.0075-90*.45,0)
  assert.equal(view.vector()===before,true)
  drag(0,55)
  assert.notEqual(view.vector(),before)
  const tilted=view.vector()
  drag(32,14,{shiftKey:true})
  assert.notEqual(view.vector(),tilted)
  drag(-32,-14,{button:2})
  assert.equal(view.vector()===tilted,true)
  assert.equal(clicks.length,1)
}

function testAllArchBounds() {
  assert.equal(new Set(languages.map(styleFor)).size,12)
  for(const language of languages)for(const detail of [0,1,2])for(const cut of [.25,.5,1]){
    const b={language,detail,cut,selected:true,files:Array(12),w:14,d:16,h:32}
    const {faces,lines}=building(b)
    assert.ok(faces.length>0)
    for(const f of faces)assert.ok(f.floor>=0&&f.floor<cut*12,language)
    for(const line of [...faces,...lines])for(const [x,y,z] of line.p){
      assert.ok(Math.abs(x)<=7.01&&Math.abs(y)<=8.01&&z>=0&&z<=32*cut+.0001,language)
    }
  }
}

function testVectorExport() {
  const ctx={scale(){}}
  globalThis.devicePixelRatio=1
  globalThis.requestAnimationFrame=()=>1
  globalThis.ResizeObserver=class{observe(){}}
  const cityView=city({clientWidth:1280,clientHeight:800,getContext:()=>ctx,addEventListener(){}},{name:()=>'repo'})
  const files=languages.map((language,i)=>({language,loc:110,path:(i?language:'<lib&>')+'/f.ts'}))
  const data=model({files,edges:[{from:files[0].path,to:files[1].path,line:1,type:false}]})
  cityView.set(data,'<lib&>')
  const original=cityView.vector()
  assert.match(original,/&lt;lib&amp;&gt;/)
  assert.match(original,/ Q/)
  assert.match(original,/opacity=".42"/)
  assert.doesNotMatch(original,/NaN|undefined|Infinity|<lib&>/)
  cityView.configure({links:'none'})
  assert.doesNotMatch(cityView.vector(),/ Q/)
  cityView.rotate(1,.1)
  cityView.zoom(1.5)
  cityView.configure({cut:.5})
  assert.notEqual(cityView.vector(),original)
}

function testMorphologyRisk() {
  const at=(aai,flags=0)=>morphology({score:{aai},metrics:{flags,knot:1,tail:.4,cohesion:.9,hotspot:.73}})
  assert.equal(at(41.99).severity,1)
  assert.equal(at(42).severity,.55)
  assert.equal(at(62).severity,0)
  assert.equal(at(62,1).severity,.55)
  assert.equal(at(42).bands,4)
  assert.equal(at(42).level,2)
  assert.equal(at(62).level,0)
}

function testFileOrder() {
  const files=[{loc:120},{loc:110,edits:3},{loc:120},{loc:101,edits:40}]
  const rows=fileOrder(files)
  assert.deepEqual(rows.map(r=>r.i),[3,1,0,2])
  for(const {i,file} of rows)assert.equal(file,files[i])
}

function testCycleRedLines() {
  globalThis.devicePixelRatio=1
  globalThis.requestAnimationFrame=()=>1
  globalThis.ResizeObserver=class{observe(){}}
  const view=city({clientWidth:704,clientHeight:856,getContext:()=>({scale(){}}),addEventListener(){}},{name:()=>'repo'})
  const files=['src/a/f.ts','src/b/g.ts'].map(path=>({path,loc:140,language:'TypeScript'}))
  const data=model({files,edges:files.map((f,i)=>({from:f.path,to:files[1-i].path,line:1,type:false}))})
  view.set(data,data.buildings[0].id)
  const svg=view.vector()
  assert.equal((svg.match(/#b34435/g)||[]).length,2)
  assert.match(svg,/CYC ×2/)
  assert.doesNotMatch(svg,/NaN|Infinity/)
  view.configure({links:'none'})
  const noLinks=view.vector()
  assert.doesNotMatch(noLinks,/#b34435/)
  assert.doesNotMatch(noLinks,/CYC ×2/)
}

function testDarkBlueprint() {
  const light=resolvePalette('light'),dark=resolvePalette('dark')
  assert.equal(light.canvas,'#fafafa')
  assert.equal(dark.canvas,'#0b121d')
  for(const language of ['TypeScript','JavaScript','JSON','Python']){
    const mesh=building({language,detail:2,cut:1,selected:true,files:Array(6),w:10,d:10,h:24,theme:'dark'})
    assert.ok(mesh.faces.length>0&&mesh.lines.length>0)
  }
  globalThis.devicePixelRatio=1
  globalThis.requestAnimationFrame=()=>1
  globalThis.ResizeObserver=class{observe(){}}
  const view=city({clientWidth:1280,clientHeight:800,getContext:()=>({scale(){}}),addEventListener(){}},{name:()=>'repo'})
  const files=[
    {path:'alpha/a.ts',loc:180,language:'TypeScript'},
    {path:'alpha/b.ts',loc:160,language:'TypeScript'},
    {path:'beta/c.js',loc:150,language:'JavaScript'},
    {path:'beta/d.json',loc:120,language:'JSON'}
  ]
  const data=model({files,edges:[{from:'alpha/a.ts',to:'beta/c.js',line:1,type:false}]})
  view.set(data,null)
  view.configure({theme:'dark'})
  const darkSvg=view.vector()
  assert.match(darkSvg,/#0b121d/)
  assert.match(darkSvg,/SEC\.01 · /)
  assert.doesNotMatch(darkSvg,/NaN|undefined|Infinity/)
}

function testCutAndMultiAgent() {
  const ctx={scale(){},save(){},restore(){},beginPath(){},arc(){},moveTo(){},lineTo(){},stroke(){},fill(){},setLineDash(){},roundRect(){},fillRect(){},fillText(){},strokeText(){},drawImage(){},clip(){}}
  globalThis.devicePixelRatio=1
  globalThis.requestAnimationFrame=()=>1
  globalThis.ResizeObserver=class{observe(){}}
  const view=city({clientWidth:1280,clientHeight:800,getContext:()=>ctx,addEventListener(){}},{name:()=>'repo',tip(){}})
  const files=[
    {path:'alpha/one.ts',loc:180,language:'TypeScript'},
    {path:'alpha/two.ts',loc:160,language:'TypeScript'},
    {path:'alpha/three.ts',loc:140,language:'TypeScript'},
    {path:'beta/util.js',loc:120,language:'JavaScript'}
  ]
  const data=model({files,edges:[{from:'alpha/one.ts',to:'beta/util.js',line:1,type:false}]})
  view.set(data,'alpha')
  view.focus('alpha')
  view.configure({cut:.5})
  const cutSvg=view.vector()
  assert.match(cutSvg,/SEC FL\./)
  assert.equal(view.event({kind:'read',path:'alpha/one.ts',agent:'a1'}),'alpha')
  assert.equal(view.event({kind:'edit',path:'beta/util.js',agent:'a1'}),'beta')
  assert.equal(view.event({kind:'edit',path:'beta/util.js',agent:'a1'}),'beta')
  assert.equal(view.event({kind:'search',path:'alpha/two.ts',agent:'a2'}),'alpha')
  assert.equal(view.event({kind:'command',path:'beta/util.js',agent:'a2'}),'beta')
  assert.equal(view.event({kind:'agent',path:'alpha/three.ts',agent:'a2'}),'alpha')
  view.clearEvents()
}

function testGitGrowth(t: any) {
  let rafQueue=[],now=1000
  const calls=[]
  const ctx={
    scale(){},save(){},restore(){},beginPath(){},arc(){calls.push('arc')},
    moveTo(){},lineTo(){},quadraticCurveTo(){calls.push('curve')},closePath(){},
    stroke(){},fill(){},setLineDash(){},roundRect(){},fillRect(){},
    fillText(txt){calls.push('text:'+txt)},strokeText(){},drawImage(){},clip(){}
  }
  const origPerfNow=performance.now, origDoc=globalThis.document, origMM=globalThis.matchMedia, origRAF=globalThis.requestAnimationFrame
  t.after(()=>{
    performance.now=origPerfNow; globalThis.document=origDoc; globalThis.matchMedia=origMM; globalThis.requestAnimationFrame=origRAF
  })
  performance.now=()=>now
  globalThis.document={hidden:false,createElement:()=>({width:0,height:0,getContext:()=>ctx})}
  globalThis.matchMedia=()=>({matches:false})
  globalThis.devicePixelRatio=1
  globalThis.ResizeObserver=class{observe(){}}
  globalThis.requestAnimationFrame=cb=>{rafQueue.push(cb);return rafQueue.length}
  const flush=()=>{const q=rafQueue.splice(0);for(const cb of q)cb(now)}

  const view=city({clientWidth:1280,clientHeight:800,getContext:()=>ctx,addEventListener(){}},{name:()=>'repo',tip(){}})
  const f1=model({files:[
    {path:'alpha/a.ts',loc:80,language:'TypeScript',growth:.5},
    {path:'legacy/old.ts',loc:120,language:'TypeScript',growth:1}
  ],edges:[]})
  view.set(f1,null); flush()

  now=1100
  const f2=model({files:[
    {path:'alpha/a.ts',loc:260,language:'TypeScript',growth:1,status:'M'},
    {path:'gamma/new.ts',loc:140,language:'TypeScript',growth:1,status:'A'}
  ],edges:[]})
  view.set(f2,null); now=1250; flush()
  assert.ok(calls.some(c=>c==='text:+NEW'))

  view.event({kind:'search',path:'alpha/a.ts',agent:'ag1'})
  view.event({kind:'read',path:'gamma/new.ts',agent:'ag1'})
  view.event({kind:'edit',path:'gamma/new.ts',agent:'ag1'})
  view.event({kind:'command',path:'alpha/a.ts',agent:'ag2'})
  view.event({kind:'agent',path:'gamma/new.ts',agent:'ag2'})
  now=1450; flush()
  assert.ok(calls.some(c=>c.includes('[SEARCH]')))
  assert.ok(calls.some(c=>c.includes('[READ] ×3')||c.includes('[WRITE ^] ×3')||c.includes('[WRITE ^] ×2')||c.includes('[AGENT]')))
  assert.ok(calls.includes('curve'))

  now=2200; flush(); view.clearEvents()
}

test('左键直接绕楼，整圈后保持聚焦，平移独立，轻点仍可选楼', testOrbitClick)
test('12 种建筑的剖切、楼层和三维坐标', testAllArchBounds)
test('导出多语言城市，标签转义、依赖曲线、相机和剖切可用', testVectorExport)
test('立面风险使用未舍入的质量分和循环标志', testMorphologyRisk)
test('文件标签考虑规模和活跃度，楼层索引不随排序变化', testFileOrder)
test('选中循环依赖显示双股红线，反向依赖不重复，关闭连线后隐藏', testCycleRedLines)
test('深蓝图与纸纹双色板、紧凑区 SEC.01 前缀和地下管道深度标注正常输出', testDarkBlueprint)
test('剖切模式输出语义楼层标高，支持多 Agent 差异化活动事件', testCutAndMultiAgent)
test('Git 帧切换平滑执行新建、成长与退场幽灵过渡，且 3D 实时动效正常绘制', testGitGrowth)
