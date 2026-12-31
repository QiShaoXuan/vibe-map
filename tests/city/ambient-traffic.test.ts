import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CAR_KINDS,
  MAX_VEHICLES_PER_EDGE_DIR,
  MAX_YIELD_SECONDS,
  PED_SPAWN_MAX,
  RIDER_KINDS,
  VEH_SPAWN_MAX,
  VEHICLE_KINDS,
  buildWalkNetwork,
  createAmbientWorld,
  pointHitsVehicle,
  pointInObstacle,
  segmentHitsObstacle,
  vehicleGeometry,
} from '../../src/city/ambient.ts'
import { layout } from '../../src/city/layout.ts'
import { model } from '../../src/scoring/model.ts'
import { sampleCity } from './ambient.test.ts'

function isHiddenInsidePortal(a: any, margin: number) {
  if (!a.portal || a.phase === 'travel') return false
  return (a.x - a.portal.doorX) * a.portal.outX + (a.y - a.portal.doorY) * a.portal.outY < margin
}

function assertVehicleGeometries(world: ReturnType<typeof createAmbientWorld>) {
  for (const kind of VEHICLE_KINDS) {
    const v = world.spawnVehicle(kind, true)
    assert.ok(v, `应可生成 ${kind}`)
    const geom = vehicleGeometry(v)
    assert.ok(geom.strokes.length >= 6 && geom.headlights.length >= 1 && geom.taillights.length >= 1 && geom.shadow.length === 4)
    if (RIDER_KINDS.includes(kind as any)) assert.ok(geom.riderHead)
    else assert.ok(geom.fills.length >= 10)
  }
}

function assertZeroVehicleCollisions(world: ReturnType<typeof createAmbientWorld>, obstacles: any[], frames: number) {
  for (let i = 0; i < frames; i++) {
    world.step(0.05)
    for (const v of world.vehicles) {
      const edge = world.network.edges[v.edgeId]
      assert.ok(edge && edge.isRoad)
      const ownPortalId = v.portal && v.phase !== 'travel' ? v.portal.buildingId : undefined
      assert.equal(pointInObstacle(v.x, v.y, obstacles, 0, ownPortalId), false)
      if (isHiddenInsidePortal(v, -v.length * 0.45)) continue
      for (const p of world.pedestrians) {
        if (p.alpha <= 0.02 || v.alpha <= 0.02 || isHiddenInsidePortal(p, -0.04)) continue
        assert.equal(pointHitsVehicle(p.x, p.y, v, 0.02), false)
      }
    }
  }
}

function assertPortalGeometryOutside(v: any) {
  const g = vehicleGeometry(v)
  if (!g.fills.length && !g.strokes.length) return false
  for (const f of g.fills) {
    for (const pt of f.points) {
      const d = (pt[0] - v.portal.doorX) * v.portal.outX + (pt[1] - v.portal.doorY) * v.portal.outY
      assert.ok(d >= -1e-5, '门面裁切后的顶点不应穿透到建筑墙体内部')
    }
  }
  return true
}

function runTrafficFlowBenchmark(world: ReturnType<typeof createAmbientWorld>, frames: number) {
  let total = 0, moving = 0, stopped = 0, road = 0, roadMoving = 0, roadStopped = 0
  for (let i = 0; i < frames; i++) {
    world.step(0.05)
    for (let a = 0; a < world.vehicles.length; a++) {
      const v = world.vehicles[a]
      const vHidden = isHiddenInsidePortal(v, -v.length * 0.45)
      if (v.alpha > 0.25 && !v.fadingOut && !vHidden) {
        total++
        const ratio = v.speed / v.maxSpeed
        if (ratio >= 0.45) moving++; else if (ratio < 0.1) stopped++
        if (v.phase === 'travel') { road++; if (ratio >= 0.45) roadMoving++; else if (ratio < 0.1) roadStopped++ }
      }
      if (vHidden) continue
      for (const p of world.pedestrians) {
        if (!isHiddenInsidePortal(p, -0.04) && p.alpha > 0.05 && v.alpha > 0.05) assert.equal(pointHitsVehicle(p.x, p.y, v, 0.02), false)
      }
      for (let b = a + 1; b < world.vehicles.length; b++) {
        const o = world.vehicles[b]
        if (v.alpha <= 0.15 || o.alpha <= 0.15 || isHiddenInsidePortal(o, -o.length * 0.45)) continue
        assert.ok(Math.hypot(v.x - o.x, v.y - o.y) >= Math.min(v.width, o.width) * 0.65)
      }
    }
  }
  return {
    roadMovingPct: (roadMoving / Math.max(1, road)) * 100,
    roadStoppedPct: (roadStopped / Math.max(1, road)) * 100,
    movingPct: (moving / Math.max(1, total)) * 100,
    stoppedPct: (stopped / Math.max(1, total)) * 100,
  }
}

function countRoadComponents(net: ReturnType<typeof buildWalkNetwork>) {
  const seen = new Set<number>()
  let compCount = 0
  for (let i = 0; i < net.nodes.length; i++) {
    if (seen.has(i)) continue
    compCount++; seen.add(i)
    const q = [i]
    while (q.length) {
      const u = q.shift()!
      for (const eid of net.nodes[u].edges) {
        const e = net.edges[eid]
        if (!e.isRoad) continue
        const v = e.a === u ? e.b : e.a
        if (!seen.has(v)) { seen.add(v); q.push(v) }
      }
    }
  }
  return compCount
}

test('5 种汽车（含 SUV、无巴士）与 3 种骑行者仅沿真实道路行驶，主动礼让行人且零碰撞', () => {
  const { plan, towers } = sampleCity()
  const net = buildWalkNetwork(plan, towers)
  assert.deepEqual([...CAR_KINDS], ['sedan', 'hatchback', 'coupe', 'suv', 'truck'])
  assert.deepEqual([...RIDER_KINDS], ['cyclist', 'moto', 'delivery'])
  assert.equal(VEHICLE_KINDS.length, 8)
  assert.equal((VEHICLE_KINDS as readonly string[]).includes('bus'), false)

  const world = createAmbientWorld({ seed: 2026, maxPedestrians: 52, maxVehicles: 34 })
  world.syncCity(plan, towers)
  assert.ok(world.vehicles.length > 0)
  assertVehicleGeometries(world)
  assertZeroVehicleCollisions(world, net.obstacles, 400)

  const testWorld = createAmbientWorld({ seed: 77, maxPedestrians: 0, maxVehicles: 0 })
  testWorld.syncCity(plan, towers); testWorld.reset()
  const car = testWorld.spawnVehicle('suv', true)!, blocker = testWorld.spawnPedestrian(true)!
  car.alpha = 1; blocker.alpha = 1; blocker.pauseLeft = 10
  blocker.x = car.x + car.dx * (car.length * 0.5 + 0.55)
  blocker.y = car.y + car.dy * (car.length * 0.5 + 0.55)
  for (let i = 0; i < 30; i++) { testWorld.step(0.05); assert.equal(pointHitsVehicle(blocker.x, blocker.y, car, 0.02), false) }
  assert.ok(car.speed < 0.25)

  const tinyData = model({ files: [{ path: 'solo/app.ts', loc: 120, language: 'TypeScript' }], edges: [] })
  const tinyPlan = layout(tinyData.buildings, null, 'tiny-repo')
  const tinyWorld = createAmbientWorld({ seed: 11 })
  tinyWorld.syncCity(tinyPlan, tinyData.buildings.map(b => ({ ...b, ...tinyPlan.lots.get(b.id)! })))
  assert.equal(tinyWorld.vehicles.length, 0)
  assert.equal(tinyWorld.spawnVehicle('delivery'), null)
})

test('送货的人（搬货）沿依赖真实道路进出建筑物，闲散人等脱离依赖链路在全城自由漫步', () => {
  assert.ok(PED_SPAWN_MAX <= 0.55 && VEH_SPAWN_MAX <= 0.85)
  const { plan, towers } = sampleCity()
  const links = [
    { from: towers[0].id, to: towers[towers.length - 1].id, weight: 5 },
    { from: towers[1].id, to: towers[towers.length - 2].id, weight: 3 },
  ]
  const world = createAmbientWorld({ seed: 303, maxPedestrians: 52, maxVehicles: 34 })
  world.syncCity(plan, towers, links)
  assert.ok(world.network.routes.length >= 1)
  // 存在依赖链路的城市中应同时包含「送货的人」与「闲散人等」。
  assert.ok(world.pedestrians.some(p => p.role === 'porter'), '应生成沿依赖链路搬货的送货员')
  assert.ok(world.pedestrians.some(p => p.role === 'wanderer'), '应生成自由漫步的闲散人等')
  for (const w of world.pedestrians.filter(p => p.role === 'wanderer')) {
    assert.equal(w.route, null, '闲散人等不应绑定模块依赖链路')
    assert.equal(w.portal, null, '闲散人等不应绑定建筑出入口')
  }

  world.reset()
  const porter = world.spawnPedestrian(false, 'porter')!
  const wanderer = world.spawnPedestrian(false, 'wanderer')!
  const rider = world.spawnVehicle('delivery', false)!
  assert.equal(porter.role, 'porter'); assert.equal(porter.phase, 'exiting')
  assert.equal(porter.portal?.buildingId, porter.route?.from)
  assert.equal(wanderer.role, 'wanderer'); assert.equal(wanderer.route, null); assert.equal(wanderer.phase, 'travel')
  assert.equal(rider.phase, 'exiting'); assert.equal(rider.portal?.buildingId, rider.route?.from)
  assert.equal(vehicleGeometry(rider).fills.length, 0)

  const wStartX = wanderer.x, wStartY = wanderer.y
  let wMoved = false, wEnteredBuilding = false
  let riderClip = false, riderTravel = false, riderEnter = false, porterTravel = false, porterEnter = false
  for (let i = 0; i < 800; i++) {
    world.step(0.05)
    const curR = world.vehicles.find(v => v.id === rider.id)
    if (curR) {
      if (curR.phase === 'exiting' && curR.portal && assertPortalGeometryOutside(curR)) riderClip = true
      if (curR.phase === 'travel') { riderTravel = true; assert.ok(world.network.edges[curR.edgeId]?.isRoad) }
      if (curR.phase === 'entering' && curR.portal?.buildingId === curR.route?.to) riderEnter = true
    }
    const curP = world.pedestrians.find(p => p.id === porter.id)
    if (curP) {
      if (curP.phase === 'travel') porterTravel = true
      if (curP.phase === 'entering' && curP.portal?.buildingId === curP.route?.to) porterEnter = true
    }
    const curW = world.pedestrians.find(p => p.id === wanderer.id)
    if (curW) {
      if (Math.hypot(curW.x - wStartX, curW.y - wStartY) > 1.0) wMoved = true
      if (curW.phase !== 'travel' || curW.portal !== null) wEnteredBuilding = true
    }
    if (!curR && !curP && !curW) break
  }
  assert.ok(riderClip && riderTravel && riderEnter && porterTravel && porterEnter)
  assert.ok(wMoved, '闲散人等应在城中自由漫步移动')
  assert.equal(wEnteredBuilding, false, '闲散人等不应进入建筑物或绑定依赖链路')
  assert.equal(world.vehicles.some(v => v.id === rider.id), false)
  assert.equal(world.pedestrians.some(p => p.id === porter.id), false)
})

test('三层物理分道、对向不顶牛、高流通率压测与 1.8 秒反拥堵自动疏解', () => {
  assert.equal(MAX_VEHICLES_PER_EDGE_DIR, 2); assert.equal(MAX_YIELD_SECONDS, 1.8)
  const { plan, towers } = sampleCity()
  const links = [
    { from: towers[0].id, to: towers[towers.length - 1].id, weight: 6 },
    { from: towers[1].id, to: towers[towers.length - 2].id, weight: 5 },
    { from: towers[2].id, to: towers[towers.length - 3].id, weight: 4 },
    { from: towers[towers.length - 1].id, to: towers[0].id, weight: 4 },
    { from: towers[towers.length - 2].id, to: towers[1].id, weight: 3 },
  ]
  const net = buildWalkNetwork(plan, towers, links)
  for (const e of net.edges.filter(e => e.isRoad && e.carAllowed)) {
    assert.ok(e.maxOffset - e.carLaneOffset >= 0.30 - 1e-6)
    if (e.riderAllowed && e.riderLaneOffset > e.carLaneOffset) {
      assert.ok(e.riderLaneOffset - e.carLaneOffset >= 0.22 - 1e-6 && e.maxOffset - e.riderLaneOffset >= 0.24 - 1e-6)
    }
  }
  const world = createAmbientWorld({ seed: 8888, maxPedestrians: 52, maxVehicles: 34 })
  world.syncCity(plan, towers, links)
  const stats = runTrafficFlowBenchmark(world, 400)
  assert.ok(stats.roadMovingPct >= 90 && stats.roadStoppedPct <= 5 && stats.movingPct >= 82 && stats.stoppedPct <= 14)

  const jamWorld = createAmbientWorld({ seed: 91, maxPedestrians: 0, maxVehicles: 0 })
  jamWorld.syncCity(plan, towers); jamWorld.reset()
  const car = jamWorld.spawnVehicle('sedan', true)!, blocker = jamWorld.spawnPedestrian(true)!
  car.alpha = 1; blocker.alpha = 1; blocker.pauseLeft = 20
  blocker.x = car.x + car.dx * (car.length * 0.5 + 0.35); blocker.y = car.y + car.dy * (car.length * 0.5 + 0.35)
  for (let i = 0; i < 60; i++) jamWorld.step(0.05)
  assert.equal(jamWorld.vehicles.some(v => v.id === car.id), false)
})

test('正交街区联络道将孤立街区路网打通为单张全连通图，所有跨模块依赖均有完整通行动画', () => {
  const districts = ['apps/web', 'apps/admin', 'packages/core', 'services/auth']
  const files = districts.flatMap((dist, di) =>
    ['alpha', 'beta', 'gamma', 'delta'].flatMap((mod, mi) => [
      { path: `${dist}/${mod}/index.ts`, loc: 120 + (di * 4 + mi) * 18, language: 'TypeScript' },
      { path: `${dist}/${mod}/util.ts`, loc: 80 + mi * 15, language: 'TypeScript' },
    ])
  )
  const data = model({ files, edges: [] })
  const plan = layout(data.buildings, null, 'multi-district-demo')
  const towers = data.buildings.map(b => ({ ...b, ...plan.lots.get(b.id)! }))
  const byDistrict = new Map<string, typeof towers>()
  for (const t of towers) { const k = t.district ?? ''; (byDistrict.get(k) ?? byDistrict.set(k, []).get(k)!).push(t) }
  const distList = [...byDistrict.values()].filter(list => list.length >= 2)
  assert.ok(distList.length >= 3)
  const crossLinks = distList.flatMap((list, i) => {
    const next = distList[(i + 1) % distList.length]
    return [{ from: list[0].id, to: next[0].id, weight: 5 }, { from: list[1].id, to: next[1].id, weight: 3 }]
  })
  const net = buildWalkNetwork(plan, towers, crossLinks)
  assert.ok(net.connectors.length > 0)
  for (const c of net.connectors) {
    assert.ok(Math.abs(c.y2 - c.y1) < 1e-6 || Math.abs(c.x2 - c.x1) < 1e-6)
    assert.equal(segmentHitsObstacle(c.x1, c.y1, c.x2, c.y2, net.obstacles, 0), false)
  }
  assert.equal(countRoadComponents(net), 1)
  assert.equal(net.routes.length, crossLinks.length)

  const world = createAmbientWorld({ seed: 4242, maxPedestrians: 20, maxVehicles: 16 })
  world.syncCity(plan, towers, crossLinks); world.reset()
  const car = world.spawnVehicle('sedan', false)!
  assert.ok(car.route && car.phase === 'exiting')
  let sawTravel = false, sawEnteringTarget = false
  for (let i = 0; i < 1200; i++) {
    world.step(0.05)
    const cur = world.vehicles.find(v => v.id === car.id)
    if (!cur) break
    if (cur.phase === 'travel') sawTravel = true
    if (cur.phase === 'entering' && cur.portal?.buildingId === cur.route?.to) sawEnteringTarget = true
  }
  assert.ok(sawTravel && sawEnteringTarget)
})
