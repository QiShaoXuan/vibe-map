import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate} from 'node:timers/promises'
import {createTimeline} from '../../src/ui/timeline.ts'

function element(){
  const classes=new Set()
  return {
    style:{setProperty(k,v){this[k]=v}},
    setAttribute(k,v){this[k]=v},
    classList:{
      add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),
      toggle:(k,on)=>on?classes.add(k):classes.delete(k)
    }
  }
}
async function fixture(t,size=3){
  t.mock.timers.enable({apis:['setTimeout']})
  const ui={},$=id=>ui[id]??=element()
  const history=Array.from({length:size},(_,i)=>({rev:'r'+i,date:'2026-01-01',subject:'s'+i}))
  const log={applied:[],events:[],tools:[],requests:[],clears:0,manual:0}
  const route=new Map()
  const controls=createTimeline({
    $,icon:(button,name)=>button.icon=name,note:msg=>log.notice=msg,
    manual:()=>log.manual++,map:{clearEvents:()=>log.clears++,event:m=>log.events.push(m)},
    activity:m=>log.tools.push(m),
    get:async path=>{
      log.requests.push(path)
      if(route.has(path))return route.get(path).promise
      return path==='history'?{history}:{}
    },
    applyFrame:(_,rev)=>log.applied.push(rev)
  })
  controls.receive({action:'ready',watching:true})
  await controls.refresh()
  function defer(path){
    const gate=Promise.withResolvers()
    route.set(path,gate)
    return gate
  }
  async function tick(ms){t.mock.timers.tick(ms);await setImmediate()}
  return {...controls,ui,log,defer,tick,history}
}

test('实时与末次提交共享右端点，左右切帧和点击末端均可进入末次提交',async t=>{
  const {ui,log,stepHistory,isLive}=await fixture(t)
  assert.equal(ui.timeline.max,2)
  assert.equal(ui.timeline.value,2)
  assert.ok(ui.commit.hidden&&ui.next.disabled&&isLive())
  await ui.timeline.onclick()
  assert.equal(ui.timeline.style['--progress'],'100%')
  assert.equal(ui.timeline.value,2)
  assert.match(ui.commit.textContent,/r2/)
  assert.ok(!ui.commit.hidden&&!ui.next.disabled&&!isLive())
  await ui.next.onclick()
  assert.ok(isLive())
  await stepHistory(1)
  await stepHistory(-1)
  await ui.prev.onclick()
  assert.equal(ui.timeline.style['--progress'],'50%')
  await stepHistory(-1)
  assert.ok(ui.prev.disabled)
  await stepHistory(-1)
  assert.deepEqual(log.applied,['live','r2','live','r2','r1','r0'])
  assert.equal(log.manual,5)
})
test('空仓库隐藏时间轴并只显示实时，单次提交后显示并能进入并返回',async t=>{
  const {ui,isLive,stepHistory,log,history,refresh}=await fixture(t,0)
  await stepHistory(-1)
  assert.ok(ui.gitbar.hidden===true)
  assert.ok(isLive()&&ui.timeline.disabled&&ui.play.disabled&&ui.prev.disabled&&ui.next.disabled)
  history.push({rev:'one',date:'2026-01-01'})
  await refresh()
  assert.ok(ui.gitbar.hidden===false)
  assert.equal(ui.timeline.max,0)
  assert.equal(ui.timeline.style['--progress'],'100%')
  await ui.timeline.onclick()
  assert.ok(!isLive()&&ui.prev.disabled&&!ui.next.disabled)
  await ui.live.onclick()
  assert.deepEqual(log.applied,['live','live','one','live'])
})
test('拖动等待、历史展示和返回途中隔离工具与工作区活动，重连保留历史',async t=>{
  const {ui,log,receive,disconnect,isLive,tick,defer}=await fixture(t)
  const msg={action:'read',path:'a.ts'},change={action:'change',path:'a.ts'}
  receive(msg)
  await receive(change)
  ui.timeline.value=1
  ui.timeline.oninput()
  assert.equal(log.clears,1)
  assert.ok(!isLive())
  receive(msg);receive(change)
  await tick(90)
  receive(msg);receive(change)
  disconnect();receive({action:'ready',watching:true})
  assert.ok(ui.live.classList.contains('dirty'))
  const gate=defer('snapshot?rev=live'),loading=ui.live.onclick()
  await setImmediate()
  receive(msg)
  assert.deepEqual(log.tools,[msg])
  assert.deepEqual(log.events,[{...change,action:'变更'}])
  assert.deepEqual(log.applied,['live','live','r1'])
  gate.resolve({})
  await loading
  assert.ok(isLive()&&!ui.live.classList.contains('dirty'))
  receive(msg)
  assert.deepEqual(log.tools,[msg,msg])
})
test('快速切帧过滤过期结果与错误，连续方向键只请求队尾目标',async t=>{
  const {ui,log,stepHistory,defer}=await fixture(t,40)
  const a=defer('snapshot?rev=r39'),b=defer('snapshot?rev=r38')
  const tasks=Array.from({length:40},()=>stepHistory(-1))
  assert.equal(ui.timeline.value,0)
  assert.deepEqual(log.requests.slice(2),['snapshot?rev=r39','snapshot?rev=r38'])
  b.reject(Error('过期失败'))
  await tasks.at(-1)
  a.resolve({})
  await Promise.all(tasks)
  assert.deepEqual(log.requests.slice(4),['snapshot?rev=r0'])
  assert.deepEqual(log.applied,['live','r0'])
  assert.equal(log.notice,'')
})
test('拖动可取消过期实时刷新，当前帧加载失败后回到已显示帧',async t=>{
  const {ui,log,receive,stepHistory,tick,defer,isLive}=await fixture(t)
  const gate=defer('history')
  const reload=receive({action:'change'})
  ui.timeline.value=1;ui.timeline.oninput()
  ui.timeline.value=0;ui.timeline.oninput()
  gate.resolve({history:[]})
  await reload
  await tick(90)
  assert.deepEqual(log.requests.slice(2),['history','snapshot?rev=r0'])
  const next=defer('snapshot?rev=r1')
  const pending=stepHistory(1)
  await tick(450)
  assert.match(log.notice,/正在分析/)
  next.reject(Error('加载失败'))
  await pending
  assert.equal(log.notice,'加载失败')
  assert.ok(!isLive()&&ui.prev.disabled)
  assert.equal(ui.timeline.value,0)
  assert.deepEqual(log.applied,['live','r0'])
})
test('播放从首帧开始，暂停取消未完成请求，最后一帧后自动刷新工作区',async t=>{
  const {ui,log,isLive,tick,defer}=await fixture(t,2)
  const gate=defer('snapshot?rev=r0')
  const pending=ui.play.onclick()
  ui.play.onclick()
  gate.resolve({})
  await pending
  await tick(950)
  assert.ok(isLive())
  assert.deepEqual(log.applied,['live'])
  await ui.play.onclick()
  assert.equal(ui.play.icon,'pause')
  await tick(950)
  assert.equal(ui.timeline.value,1)
  assert.ok(!isLive())
  await tick(950)
  assert.ok(isLive()&&ui.commit.hidden)
  assert.equal(ui.play.icon,'play')
  assert.deepEqual(log.applied,['live','r0','r1','live'])
})

test('播放或查看历史时调用 goLive 立即停止进度条并切回实时，且不触发手动暂停跟随',async t=>{
  const {ui,log,isLive,goLive,tick,defer}=await fixture(t,3)
  await ui.play.onclick()
  assert.equal(ui.play.icon,'pause')
  assert.ok(!isLive()&&!ui.live.classList.contains('now'))
  const manualBefore=log.manual
  const gate=defer('snapshot?rev=live')
  const pending=goLive()
  // 调用 goLive 瞬间即停止播放并将「实时」按钮置绿，无需等待异步快照返回。
  assert.equal(ui.play.icon,'play')
  assert.ok(ui.live.classList.contains('now'))
  assert.equal(ui.live['aria-pressed'],'true')
  gate.resolve({})
  await pending
  assert.ok(isLive()&&ui.commit.hidden)
  assert.equal(log.manual,manualBefore)
  // 点击「实时」按钮刷新工作区也不会误触发 manual() 取消跟随 AI。
  await ui.live.onclick()
  assert.equal(log.manual,manualBefore)
  assert.ok(ui.live.classList.contains('now'))
  // 切回实时后不会继续按旧播放定时器推进。
  await tick(1200)
  assert.ok(isLive())
  assert.deepEqual(log.applied,['live','r0','live','live'])
})
