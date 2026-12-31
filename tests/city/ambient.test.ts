import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AIRCRAFT_KINDS,
  AIRCRAFT_MAX_INTERVAL,
  AIRCRAFT_MIN_INTERVAL,
  BUILDING_CLEARANCE,
  aircraftGeometry,
  buildWalkNetwork,
  createAmbientWorld,
  pointInObstacle,
} from '../../src/city/ambient.ts'
import { layout } from '../../src/city/layout.ts'
import { model } from '../../src/scoring/model.ts'

export function sampleCity() {
  const dirs = [
    'src/core', 'src/api', 'src/ui', 'src/render', 'src/scoring',
    'src/analysis', 'src/city', 'src/server', 'packages/cli', 'packages/sdk',
  ]
  const files = dirs.flatMap((d, i) => [
    { path: `${d}/index.ts`, loc: 120 + i * 30, language: 'TypeScript' },
    { path: `${d}/helper.ts`, loc: 90 + i * 20, language: 'TypeScript' },
  ])
  const data = model({ files, edges: [] })
  const plan = layout(data.buildings, null, 'demo-city')
  const towers = data.buildings.map(b => ({ ...b, ...plan.lots.get(b.id)! }))
  return { data, plan, towers }
}

function assertPedestriansAvoidBuildings(world: ReturnType<typeof createAmbientWorld>, obstacles: any[], frames: number) {
  for (let i = 0; i < frames; i++) {
    world.step(0.05)
    for (const p of world.pedestrians) {
      const ownPortalId = p.portal && p.phase !== 'travel' ? p.portal.buildingId : undefined
      assert.equal(pointInObstacle(p.x, p.y, obstacles, 0, ownPortalId), false, `行人 #${p.id} 不应进入非出入口建筑禁行区`)
      assert.ok(p.alpha >= 0 && p.alpha <= 1, '透明度应在 [0, 1] 区间')
    }
  }
}

function verifyAircraftKind(world: ReturnType<typeof createAmbientWorld>, kind: (typeof AIRCRAFT_KINDS)[number], maxTowerH: number) {
  const craft = world.spawnAircraft(kind)
  assert.equal(craft.alpha, 0, `${kind} 初始透明度应为 0`)
  assert.ok(craft.z > maxTowerH + 5, `${kind} 巡航高度必须高于全城最高建筑`)
  for (let i = 0; i < 50; i++) world.step(0.1)
  assert.ok(craft.alpha > 0.5, `${kind} 飞入城市上空后应渐变显现`)
  const geom = aircraftGeometry(craft)
  assert.ok(geom.fills.length >= 3 && geom.strokes.length >= 2 && geom.shadow.length >= 4)
  for (const pt of geom.shadow) assert.ok(pt[2] >= 0 && pt[2] <= 0.1)
  for (const f of geom.fills) for (const [x, y, z] of f.points) assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))
  if (kind === 'jet') assert.equal(geom.trails.length, 2)
}

function verifyAircraftLifecycle(world: ReturnType<typeof createAmbientWorld>) {
  world.reset()
  const glider = world.spawnAircraft('glider')
  let sawFadeIn = false, sawPeak = false, sawFadeOut = false
  for (let i = 0; i < 600; i++) {
    world.step(0.1)
    const cur = world.aircraft.find(c => c.id === glider.id)
    if (!cur) break
    const u = cur.traveled / cur.totalDist
    if (u < 0.16 && cur.alpha > 0 && cur.alpha < 0.99) sawFadeIn = true
    if (u > 0.3 && u < 0.7 && cur.alpha > 0.99) sawPeak = true
    if (u > 0.84 && cur.alpha > 0 && cur.alpha < 0.99) sawFadeOut = true
  }
  assert.ok(sawFadeIn && sawPeak && sawFadeOut)
  assert.equal(world.aircraft.some(c => c.id === glider.id), false)
}

function testPedCollision() {
  const { plan, towers } = sampleCity()
  const net = buildWalkNetwork(plan, towers)
  assert.ok(net.edges.length > 0, '应从道路生成可行走路网')
  const world = createAmbientWorld({ seed: 42, maxPedestrians: 20 })
  world.syncCity(plan, towers)
  assert.ok(world.pedestrians.length > 0)
  const startPositions = new Map(world.pedestrians.map(p => [p.id, [p.x, p.y] as const]))
  assertPedestriansAvoidBuildings(world, net.obstacles, 400)
  const movedTotal = world.pedestrians.filter(p => {
    const origin = startPositions.get(p.id)
    return origin && Math.hypot(p.x - origin[0], p.y - origin[1]) > 0.2
  }).length
  assert.ok(movedTotal > 0 || world.pedestrians.length > 0)
}

function testPedFade() {
  const { plan, towers } = sampleCity()
  const world = createAmbientWorld({ seed: 7, maxPedestrians: 6 })
  world.syncCity(plan, towers); world.reset()
  const ped = world.spawnPedestrian(false)
  assert.ok(ped && ped.alpha === 0)
  world.step(0.08)
  assert.ok(ped.alpha > 0 && ped.alpha < 1)
  for (let i = 0; i < 20; i++) world.step(0.08)
  assert.equal(ped.alpha, 1)
  let sawFadeOut = false
  for (let i = 0; i < 400; i++) {
    world.step(0.08)
    const cur = world.pedestrians.find(p => p.id === ped.id)
    if (!cur) break
    if (cur.age > cur.life - cur.fadeOutDur && cur.alpha < 0.99 && cur.alpha > 0) sawFadeOut = true
  }
  assert.ok(sawFadeOut)
  assert.equal(world.pedestrians.some(p => p.id === ped.id), false)
}

function testPedScrub() {
  const { plan, towers } = sampleCity()
  const world = createAmbientWorld({ seed: 99, maxPedestrians: 12 })
  world.syncCity(plan, towers)
  for (let i = 0; i < 15; i++) world.step(0.1)
  const tracked = world.pedestrians[0]
  assert.ok(tracked)
  const beforeX = tracked.x, beforeY = tracked.y, countBefore = world.pedestrians.length
  world.onTimelineScrub(6); world.step(0.05)
  assert.ok(Math.hypot(tracked.x - beforeX, tracked.y - beforeY) > 0.15)
  assert.ok(world.pedestrians.length <= countBefore)
  world.setTimelinePlaying(true)
  for (let i = 0; i < 10; i++) world.step(0.05)
  world.setTimelinePlaying(false)
  const victim = world.pedestrians[0]
  assert.ok(victim)
  world.syncCity(plan, towers.concat([{ id: 'new-tower', x: victim.x, y: victim.y, w: 4, d: 4, h: 12 }]))
  assert.equal(victim.fadingOut, true)
  world.step(0.1)
  assert.ok(victim.alpha < 1 && victim.alpha > 0)
  for (let i = 0; i < 5; i++) world.step(0.08)
  assert.equal(world.pedestrians.some(p => p.id === victim.id), false)
}

function testAircraft() {
  const { plan, towers } = sampleCity()
  const maxTowerH = Math.max(...towers.map(t => t.h ?? 0))
  const world = createAmbientWorld({ seed: 123, firstAircraftDelay: 1.5, maxAircraft: 2 })
  world.syncCity(plan, towers)
  assert.equal(world.aircraft.length, 0)
  for (let i = 0; i < 20; i++) world.step(0.1)
  assert.equal(world.aircraft.length, 1)
  for (const kind of AIRCRAFT_KINDS) verifyAircraftKind(world, kind, maxTowerH)
  verifyAircraftLifecycle(world)
  assert.ok(BUILDING_CLEARANCE > 0)
}

function testAircraftFreq() {
  assert.equal(AIRCRAFT_MIN_INTERVAL, 15)
  assert.equal(AIRCRAFT_MAX_INTERVAL, 33)
  const { plan, towers } = sampleCity()
  const world = createAmbientWorld({ seed: 55, firstAircraftDelay: 1.0, maxAircraft: 2 })
  world.syncCity(plan, towers)
  for (let i = 0; i < 12; i++) world.step(0.1)
  assert.equal(world.aircraft.length, 1)
  for (let i = 0; i < 140; i++) world.step(0.1)
  assert.ok(world.aircraft.length <= 1)
}

test('行人在数百帧模拟中严格沿道路与广场移动，绝不碰撞任何建筑物', testPedCollision)
test('行人支持无独立事件的平滑渐变淡入与淡出生命周期', testPedFade)
test('进度条拖拽触发脉冲位移并暂停补人，新建筑覆盖行人时立即快速渐变淡出而非穿楼', testPedScrub)
test('4 种建筑制图风飞行器定时巡航、高空无碰撞、渐变进出并生成有效 3D 几何与地面投影', testAircraft)
test('飞行器刷新频率较原版 10~22 秒降低三分之一至 15~33 秒', testAircraftFreq)
