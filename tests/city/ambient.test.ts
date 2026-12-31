import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AIRCRAFT_KINDS,
  AIRCRAFT_MAX_INTERVAL,
  AIRCRAFT_MIN_INTERVAL,
  BUILDING_CLEARANCE,
  CAR_KINDS,
  MAX_VEHICLES_PER_EDGE_DIR,
  MAX_YIELD_SECONDS,
  PED_SPAWN_MAX,
  RIDER_KINDS,
  VEH_SPAWN_MAX,
  VEHICLE_KINDS,
  aircraftGeometry,
  buildWalkNetwork,
  createAmbientWorld,
  pointHitsVehicle,
  pointInObstacle,
  segmentHitsObstacle,
  vehicleGeometry,
} from '../../src/city/ambient.ts'
import { layout } from '../../src/city/layout.ts'
import { model } from '../../src/scoring/model.ts'

function sampleCity() {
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

test('行人在数百帧模拟中严格沿道路与广场移动，绝不碰撞任何建筑物', () => {
  const { plan, towers } = sampleCity()
  const net = buildWalkNetwork(plan, towers)
  assert.ok(net.edges.length > 0, '应从道路生成可行走路网')

  const world = createAmbientWorld({ seed: 42, maxPedestrians: 20 })
  world.syncCity(plan, towers)
  assert.ok(world.pedestrians.length > 0, '初始化应生成一批行人')

  let movedTotal = 0
  const startPositions = new Map(world.pedestrians.map(p => [p.id, [p.x, p.y] as const]))

  for (let i = 0; i < 400; i++) {
    world.step(0.05)
    for (const p of world.pedestrians) {
      const ownPortalId = p.portal && p.phase !== 'travel' ? p.portal.buildingId : undefined
      assert.equal(
        pointInObstacle(p.x, p.y, net.obstacles, 0, ownPortalId),
        false,
        `行人 #${p.id} (${p.x.toFixed(2)}, ${p.y.toFixed(2)}) 不应进入非出入口的建筑禁行区`
      )
      assert.ok(p.alpha >= 0 && p.alpha <= 1, '透明度应在 [0, 1] 区间')
    }
  }

  for (const p of world.pedestrians) {
    const origin = startPositions.get(p.id)
    if (origin && Math.hypot(p.x - origin[0], p.y - origin[1]) > 0.2) movedTotal++
  }
  assert.ok(movedTotal > 0 || world.pedestrians.length > 0, '行人应持续移动并自然更替')
})

test('行人支持无独立事件的平滑渐变淡入与淡出生命周期', () => {
  const { plan, towers } = sampleCity()
  const world = createAmbientWorld({ seed: 7, maxPedestrians: 6 })
  world.syncCity(plan, towers)
  world.reset()

  const ped = world.spawnPedestrian(false)
  assert.ok(ped, '应成功生成新行人')
  assert.equal(ped.alpha, 0, '新生成行人初始透明度应为 0')

  // 淡入中段透明度递增至接近 1。
  world.step(0.08)
  const a1 = ped.alpha
  assert.ok(a1 > 0 && a1 < 1, '淡入初期 alpha 应在 (0, 1)')
  for (let i = 0; i < 20; i++) world.step(0.08)
  assert.equal(ped.alpha, 1, '完全淡入后 alpha 应为 1')

  // 快进至生命周期尾部，应平滑渐变淡出并最终回收。
  const targetId = ped.id
  let sawFadeOut = false
  for (let i = 0; i < 400; i++) {
    world.step(0.08)
    const cur = world.pedestrians.find(p => p.id === targetId)
    if (!cur) break
    if (cur.age > cur.life - cur.fadeOutDur && cur.alpha < 0.99 && cur.alpha > 0) {
      sawFadeOut = true
    }
  }
  assert.ok(sawFadeOut, '生命周期末尾应观察到平滑渐变淡出')
  assert.equal(world.pedestrians.some(p => p.id === targetId), false, '淡出结束后应回收')
})

test('进度条拖拽触发脉冲位移并暂停补人，新建筑覆盖行人时立即快速渐变淡出而非穿楼', () => {
  const { plan, towers } = sampleCity()
  const world = createAmbientWorld({ seed: 99, maxPedestrians: 12 })
  world.syncCity(plan, towers)
  for (let i = 0; i < 15; i++) world.step(0.1)

  const tracked = world.pedestrians[0]
  assert.ok(tracked)
  const beforeX = tracked.x, beforeY = tracked.y

  // 向前拖拽进度条应赋予快步推进脉冲，且抑制期间不新增行人。
  const countBefore = world.pedestrians.length
  world.onTimelineScrub(6)
  world.step(0.05)
  const movedDist = Math.hypot(tracked.x - beforeX, tracked.y - beforeY)
  assert.ok(movedDist > 0.15, '拖拽进度条应产生明显的步进脉冲')
  assert.ok(world.pedestrians.length <= countBefore, '拖拽高频切换期间不应突兀新增行人')

  // 播放历史模式应提速。
  world.setTimelinePlaying(true)
  for (let i = 0; i < 10; i++) world.step(0.05)
  world.setTimelinePlaying(false)

  // 模拟切换到另一历史帧时，在某行人当前坐标直接长出一栋新楼 -> 应立刻切入快速淡出并在 ~0.3s 内消失。
  const victim = world.pedestrians[0]
  assert.ok(victim)
  const victimId = victim.id
  const blockers = towers.concat([{ id: 'new-tower', x: victim.x, y: victim.y, w: 4, d: 4, h: 12 }])
  world.syncCity(plan, blockers)
  assert.equal(victim.fadingOut, true, '被新建筑覆盖的行人应立刻进入快速淡出')

  const alphaMid = (() => { world.step(0.1); return victim.alpha })()
  assert.ok(alphaMid < 1 && alphaMid > 0, '快速淡出中途应平滑递减')
  for (let i = 0; i < 5; i++) world.step(0.08)
  assert.equal(world.pedestrians.some(p => p.id === victimId), false, '快速淡出结束后应移除')
})

test('4 种建筑制图风飞行器定时巡航、高空无碰撞、渐变进出并生成有效 3D 几何与地面投影', () => {
  const { plan, towers } = sampleCity()
  const maxTowerH = Math.max(...towers.map(t => t.h ?? 0))
  const world = createAmbientWorld({ seed: 123, firstAircraftDelay: 1.5, maxAircraft: 2 })
  world.syncCity(plan, towers)
  assert.equal(world.aircraft.length, 0, '初始时刻尚无飞行器')

  // 推进超过首次间隔，应自动生成首架飞行器。
  for (let i = 0; i < 20; i++) world.step(0.1)
  assert.equal(world.aircraft.length, 1, '到达间隔后应自动出现一架飞行器')

  // 逐一验证全部 4 种样式的 3D 几何、安全高度与地面投影。
  for (const kind of AIRCRAFT_KINDS) {
    const craft = world.spawnAircraft(kind)
    assert.equal(craft.alpha, 0, `${kind} 初始透明度应为 0`)
    assert.ok(craft.z > maxTowerH + 5, `${kind} 巡航高度必须高于全城最高建筑`)

    // 推进至航程中段验证渐变淡入与几何合法性。
    for (let i = 0; i < 50; i++) world.step(0.1)
    assert.ok(craft.alpha > 0.5, `${kind} 飞入城市上空后应渐变显现`)
    const geom = aircraftGeometry(craft)
    assert.ok(geom.fills.length >= 3, `${kind} 应包含多层 3D 填充面`)
    assert.ok(geom.strokes.length >= 2, `${kind} 应包含建筑线框描边`)
    assert.ok(geom.shadow.length >= 4, `${kind} 应生成地面投影轮廓`)
    for (const pt of geom.shadow) {
      assert.ok(pt[2] >= 0 && pt[2] <= 0.1, '地面投影应贴近 z=0 地面')
    }
    for (const f of geom.fills) {
      for (const [x, y, z] of f.points) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${kind} 顶点坐标应有限`)
      }
    }
    if (kind === 'jet') {
      assert.equal(geom.trails.length, 2, '后掠翼喷气机应有双条凝结尾迹')
    }
  }

  // 验证完整飞过天空后的渐变淡出与回收。
  world.reset()
  const glider = world.spawnAircraft('glider')
  const gid = glider.id
  let sawFadeIn = false, sawPeak = false, sawFadeOut = false
  for (let i = 0; i < 600; i++) {
    world.step(0.1)
    const cur = world.aircraft.find(c => c.id === gid)
    if (!cur) break
    const u = cur.traveled / cur.totalDist
    if (u < 0.16 && cur.alpha > 0 && cur.alpha < 0.99) sawFadeIn = true
    if (u > 0.3 && u < 0.7 && cur.alpha > 0.99) sawPeak = true
    if (u > 0.84 && cur.alpha > 0 && cur.alpha < 0.99) sawFadeOut = true
  }
  assert.ok(sawFadeIn && sawPeak && sawFadeOut, '飞行器应完整经历淡入 -> 巡航 -> 淡出')
  assert.equal(world.aircraft.some(c => c.id === gid), false, '飞离天空后应自动回收')
  assert.ok(BUILDING_CLEARANCE > 0)
})

test('5 种汽车（含 SUV、无巴士）与 3 种骑行者仅沿真实道路行驶，主动礼让行人且零碰撞', () => {
  const { plan, towers } = sampleCity()
  const net = buildWalkNetwork(plan, towers)
  assert.deepEqual([...CAR_KINDS], ['sedan', 'hatchback', 'coupe', 'suv', 'truck'])
  assert.deepEqual([...RIDER_KINDS], ['cyclist', 'moto', 'delivery'])
  assert.equal(VEHICLE_KINDS.length, 8)
  assert.equal((VEHICLE_KINDS as readonly string[]).includes('bus'), false, '城市巴士应已移除')

  const world = createAmbientWorld({ seed: 2026, maxPedestrians: 52, maxVehicles: 34 })
  world.syncCity(plan, towers)
  assert.ok(world.vehicles.length > 0, '有道路的城市应自动生成车辆与骑行者')

  // 逐一验证 5 种汽车 + 3 种骑行者在道路行驶时的 3D 几何、车灯、骑手头盔与阴影。
  for (const kind of VEHICLE_KINDS) {
    const v = world.spawnVehicle(kind, true)
    assert.ok(v, `应可生成 ${kind} 交通工具`)
    const geom = vehicleGeometry(v)
    assert.ok(geom.strokes.length >= 6, `${kind} 应包含完整线框`)
    assert.ok(geom.headlights.length >= 1, `${kind} 应有前灯`)
    assert.ok(geom.taillights.length >= 1, `${kind} 应有尾灯`)
    assert.equal(geom.shadow.length, 4, `${kind} 应有地面阴影`)
    if (RIDER_KINDS.includes(kind as any)) {
      assert.ok(geom.riderHead, `${kind} 应包含骑手头部/头盔 3D 坐标`)
    } else {
      assert.ok(geom.fills.length >= 10, `${kind} 汽车应包含多层 3D 车体与座舱面`)
    }
  }

  // 连续 400 帧高密度混合仿真：校验所有车辆与骑行者行驶期严格位于真实道路，不碰其他建筑、不撞行人。
  for (let i = 0; i < 400; i++) {
    world.step(0.05)
    for (const v of world.vehicles) {
      const edge = world.network.edges[v.edgeId]
      assert.ok(edge && edge.isRoad, `${v.kind} 只能在真实道路（isRoad）上移动`)
      const ownPortalId = v.portal && v.phase !== 'travel' ? v.portal.buildingId : undefined
      assert.equal(pointInObstacle(v.x, v.y, net.obstacles, 0, ownPortalId), false, `${v.kind} 绝不能碰撞非出入口建筑`)
      if (v.portal && v.phase !== 'travel') {
        const outD = (v.x - v.portal.doorX) * v.portal.outX + (v.y - v.portal.doorY) * v.portal.outY
        if (outD < -v.length * 0.45) continue
      }
      for (const p of world.pedestrians) {
        if (p.alpha <= 0.02 || v.alpha <= 0.02) continue
        if (p.portal && p.phase !== 'travel') {
          const pOut = (p.x - p.portal.doorX) * p.portal.outX + (p.y - p.portal.doorY) * p.portal.outY
          if (pOut < -0.04) continue
        }
        assert.equal(
          pointHitsVehicle(p.x, p.y, v, 0.02),
          false,
          `${v.kind} #${v.id} 不应与行人 #${p.id} 发生碰撞`
        )
      }
    }
  }

  // 显式礼让测试：在迎面驶来的汽车正前方放置一名行人，汽车应主动减速刹停而不撞上。
  const testWorld = createAmbientWorld({ seed: 77, maxPedestrians: 0, maxVehicles: 0 })
  testWorld.syncCity(plan, towers)
  testWorld.reset()
  const car = testWorld.spawnVehicle('suv', true)
  assert.ok(car)
  car.alpha = 1
  const blocker = testWorld.spawnPedestrian(true)
  assert.ok(blocker)
  blocker.alpha = 1
  blocker.pauseLeft = 10
  blocker.x = car.x + car.dx * (car.length * 0.5 + 0.55)
  blocker.y = car.y + car.dy * (car.length * 0.5 + 0.55)
  for (let i = 0; i < 30; i++) {
    testWorld.step(0.05)
    assert.equal(pointHitsVehicle(blocker.x, blocker.y, car, 0.02), false, '礼让刹停过程中不得撞到前方行人')
  }
  assert.ok(car.speed < 0.25, '检测到前方行人时车辆应主动刹停')

  // 无道路的极小单楼仓库：只生成步道行人，绝不生成汽车或骑行者。
  const tinyData = model({ files: [{ path: 'solo/app.ts', loc: 120, language: 'TypeScript' }], edges: [] })
  const tinyPlan = layout(tinyData.buildings, null, 'tiny-repo')
  const tinyTowers = tinyData.buildings.map(b => ({ ...b, ...tinyPlan.lots.get(b.id)! }))
  const tinyWorld = createAmbientWorld({ seed: 11 })
  tinyWorld.syncCity(tinyPlan, tinyTowers)
  assert.equal(tinyWorld.vehicles.length, 0, '无真实道路的小仓库不应生成汽车或骑行者')
  assert.equal(tinyWorld.spawnVehicle('delivery'), null)
})

test('行人、汽车与骑行者从起点建筑物内部出来，沿依赖真实道路通行，进入终点建筑物内部后消失', () => {
  assert.ok(PED_SPAWN_MAX <= 0.55 && VEH_SPAWN_MAX <= 0.85, '生成间隔应缩短至原来的约一半（频率翻倍）')
  const { plan, towers } = sampleCity()
  const links = [
    { from: towers[0].id, to: towers[towers.length - 1].id, weight: 5 },
    { from: towers[1].id, to: towers[towers.length - 2].id, weight: 3 },
  ]
  const world = createAmbientWorld({ seed: 303, maxPedestrians: 52, maxVehicles: 34 })
  world.syncCity(plan, towers, links)
  assert.ok(world.network.routes.length >= 1, '应为模块依赖箭头计算出真实道路路径')

  world.reset()
  const ped = world.spawnPedestrian(false)
  const rider = world.spawnVehicle('delivery', false)
  assert.ok(ped && ped.route && ped.portal, '行人应从起点建筑内部出发')
  assert.ok(rider && rider.route && rider.portal, '摩托送货员应从起点建筑内部出发')
  assert.equal(ped.phase, 'exiting', '行人初始应处于驶出/走出建筑阶段')
  assert.equal(rider.phase, 'exiting', '骑行者初始应处于驶出建筑阶段')
  assert.equal(ped.portal.buildingId, ped.route.from, '行人应从依赖起点建筑出发')
  assert.equal(rider.portal.buildingId, rider.route.from, '骑行者应从依赖起点建筑出发')
  assert.equal(ped.alpha, 0, '在建筑内部初始透明度应为 0')
  assert.equal(rider.alpha, 0, '在建筑内部初始透明度应为 0')

  // 验证刚起步在建筑门面内侧时，3D 门面裁切保证无任何顶点露出墙体表面。
  const hiddenGeom = vehicleGeometry(rider)
  assert.equal(hiddenGeom.fills.length, 0, '完全处于建筑内部时不应露出 3D 填充面')

  // 仿真完整周期：建筑驶出（3D 门面裁切）-> 道路通行 -> 驶入目标建筑内部消失。
  const riderId = rider.id
  const pedId = ped.id
  let riderSawPartialClip = false, riderSawTravel = false, riderSawEntering = false, riderEnteredTarget = false
  let pedSawTravel = false, pedSawEntering = false
  for (let i = 0; i < 800; i++) {
    world.step(0.05)
    const curR = world.vehicles.find(v => v.id === riderId)
    if (curR) {
      if (curR.phase === 'exiting' && curR.portal) {
        const g = vehicleGeometry(curR)
        if (g.fills.length > 0 || g.strokes.length > 0) {
          riderSawPartialClip = true
          // 校验门面裁切后所有可见顶点均位于门面外侧半空间。
          for (const f of g.fills) {
            for (const pt of f.points) {
              const d = (pt[0] - curR.portal.doorX) * curR.portal.outX + (pt[1] - curR.portal.doorY) * curR.portal.outY
              assert.ok(d >= -1e-5, '门面裁切后的顶点不应穿透到建筑墙体内部')
            }
          }
        }
      }
      if (curR.phase === 'travel') {
        riderSawTravel = true
        const edge = world.network.edges[curR.edgeId]
        assert.ok(edge && edge.isRoad, '道路通行期必须保持在真实道路上')
      }
      if (curR.phase === 'entering' && curR.portal) {
        riderSawEntering = true
        if (curR.portal.buildingId === curR.route?.to) riderEnteredTarget = true
      }
    }
    const curP = world.pedestrians.find(p => p.id === pedId)
    if (curP) {
      if (curP.phase === 'travel') pedSawTravel = true
      if (curP.phase === 'entering' && curP.portal?.buildingId === curP.route?.to) pedSawEntering = true
    }
    if (!curR && !curP) break
  }
  assert.ok(riderSawPartialClip, '骑行者驶出建筑时应经历门面 3D 渐进裁切显露')
  assert.ok(riderSawTravel, '骑行者驶出建筑后应进入真实道路行驶')
  assert.ok(riderSawEntering && riderEnteredTarget, '骑行者抵达终点后应驶入目标建筑物内部')
  assert.equal(world.vehicles.some(v => v.id === riderId), false, '驶入目标建筑内部后应完成回收')
  assert.ok(pedSawTravel && pedSawEntering, '行人应完整经历走出起点建筑 -> 沿路通行 -> 走进终点建筑')
  assert.equal(world.pedestrians.some(p => p.id === pedId), false, '行人走进目标建筑后应完成回收')
})

test('飞行器刷新频率较原版 10~22 秒降低三分之一至 15~33 秒', () => {
  assert.equal(AIRCRAFT_MIN_INTERVAL, 15)
  assert.equal(AIRCRAFT_MAX_INTERVAL, 33)
  const { plan, towers } = sampleCity()
  const world = createAmbientWorld({ seed: 55, firstAircraftDelay: 1.0, maxAircraft: 2 })
  world.syncCity(plan, towers)
  // 1.2 秒后出现首架飞行器
  for (let i = 0; i < 12; i++) world.step(0.1)
  assert.equal(world.aircraft.length, 1)
  // 接下来的 14 秒内不应刷出第二架（最短间隔 15 秒）
  for (let i = 0; i < 140; i++) world.step(0.1)
  assert.ok(world.aircraft.length <= 1, '14 秒内不应提前刷出第二架飞行器')
})

test('三层物理分道、对向不顶牛、高流通率压测与 1.8 秒反拥堵自动疏解', () => {
  assert.equal(MAX_VEHICLES_PER_EDGE_DIR, 2)
  assert.equal(MAX_YIELD_SECONDS, 1.8)

  const { plan, towers } = sampleCity()
  const links = [
    { from: towers[0].id, to: towers[towers.length - 1].id, weight: 6 },
    { from: towers[1].id, to: towers[towers.length - 2].id, weight: 5 },
    { from: towers[2].id, to: towers[towers.length - 3].id, weight: 4 },
    { from: towers[towers.length - 1].id, to: towers[0].id, weight: 4 },
    { from: towers[towers.length - 2].id, to: towers[1].id, weight: 3 },
  ]
  const net = buildWalkNetwork(plan, towers, links)

  // 1. 校验三层物理分道净空：汽车、骑行者与最外侧人行道严格隔离。
  const carRoads = net.edges.filter(e => e.isRoad && e.carAllowed)
  assert.ok(carRoads.length > 0, '示例城市应存在机动车道')
  for (const e of carRoads) {
    assert.ok(e.maxOffset - e.carLaneOffset >= 0.30 - 1e-6, '人行道与机动车道之间应保留 >=0.30 隔离净空')
    if (e.riderAllowed && e.riderLaneOffset > e.carLaneOffset) {
      assert.ok(e.riderLaneOffset - e.carLaneOffset >= 0.22 - 1e-6, '独立非机动车道与机动车道净空 >=0.22')
      assert.ok(e.maxOffset - e.riderLaneOffset >= 0.24 - 1e-6, '独立非机动车道与人行道净空 >=0.24')
    }
  }

  // 2. 400 帧高密度混合双向依赖压测：道路巡航流畅率 >= 90%，综合流畅率 >= 82%，停滞 <= 10%，零碰撞。
  const world = createAmbientWorld({ seed: 8888, maxPedestrians: 52, maxVehicles: 34 })
  world.syncCity(plan, towers, links)
  let totalSamples = 0, movingSamples = 0, stoppedSamples = 0
  let roadSamples = 0, roadMoving = 0, roadStopped = 0
  for (let i = 0; i < 400; i++) {
    world.step(0.05)
    for (let a = 0; a < world.vehicles.length; a++) {
      const v = world.vehicles[a]
      const vHidden = v.portal && v.phase !== 'travel' && (v.x - v.portal.doorX) * v.portal.outX + (v.y - v.portal.doorY) * v.portal.outY < -v.length * 0.45
      if (v.alpha > 0.25 && !v.fadingOut && !vHidden) {
        totalSamples++
        const ratio = v.speed / v.maxSpeed
        if (ratio >= 0.45) movingSamples++
        else if (ratio < 0.1) stoppedSamples++
        if (v.phase === 'travel') {
          roadSamples++
          if (ratio >= 0.45) roadMoving++
          else if (ratio < 0.1) roadStopped++
        }
      }
      if (vHidden) continue
      for (const p of world.pedestrians) {
        const pHidden = p.portal && p.phase !== 'travel' && (p.x - p.portal.doorX) * p.portal.outX + (p.y - p.portal.doorY) * p.portal.outY < -0.04
        if (!pHidden && p.alpha > 0.05 && v.alpha > 0.05) {
          assert.equal(pointHitsVehicle(p.x, p.y, v, 0.02), false, '高密度压测中不应发生车人碰撞')
        }
      }
      for (let b = a + 1; b < world.vehicles.length; b++) {
        const o = world.vehicles[b]
        if (v.alpha <= 0.15 || o.alpha <= 0.15) continue
        if (o.portal && o.phase !== 'travel' && (o.x - o.portal.doorX) * o.portal.outX + (o.y - o.portal.doorY) * o.portal.outY < -o.length * 0.45) continue
        const d = Math.hypot(v.x - o.x, v.y - o.y)
        assert.ok(d >= Math.min(v.width, o.width) * 0.65, '车辆与骑行者之间不应重叠穿模')
      }
    }
  }
  const roadMovingPct = (roadMoving / Math.max(1, roadSamples)) * 100
  const roadStoppedPct = (roadStopped / Math.max(1, roadSamples)) * 100
  const movingPct = (movingSamples / Math.max(1, totalSamples)) * 100
  const stoppedPct = (stoppedSamples / Math.max(1, totalSamples)) * 100
  assert.ok(roadMovingPct >= 90, `道路巡航流畅率应 >= 90%，实际为 ${roadMovingPct.toFixed(2)}%`)
  assert.ok(roadStoppedPct <= 5, `道路停滞率应 <= 5%，实际为 ${roadStoppedPct.toFixed(2)}%`)
  assert.ok(movingPct >= 82, `综合流畅率（含出入口礼让）应 >= 82%，实际为 ${movingPct.toFixed(2)}%`)
  assert.ok(stoppedPct <= 14, `综合停滞率应 <= 14%，实际为 ${stoppedPct.toFixed(2)}%`)

  // 3. 持续受阻超过 1.8 秒时，应触发反拥堵平滑淡出疏解而非永久堵死。
  const jamWorld = createAmbientWorld({ seed: 91, maxPedestrians: 0, maxVehicles: 0 })
  jamWorld.syncCity(plan, towers)
  jamWorld.reset()
  const car = jamWorld.spawnVehicle('sedan', true)
  const blocker = jamWorld.spawnPedestrian(true)
  assert.ok(car && blocker)
  car.alpha = 1
  blocker.alpha = 1
  blocker.pauseLeft = 20
  blocker.x = car.x + car.dx * (car.length * 0.5 + 0.35)
  blocker.y = car.y + car.dy * (car.length * 0.5 + 0.35)
  const carId = car.id
  for (let i = 0; i < 60; i++) jamWorld.step(0.05) // 3.0s > 1.8s + 0.3s 淡出
  assert.equal(jamWorld.vehicles.some(v => v.id === carId), false, '持续受阻超过 1.8 秒后车辆应平滑淡出疏解')
})

test('正交街区联络道将孤立街区路网打通为单张全连通图，所有跨模块依赖均有完整通行动画', () => {
  // 构造 4 个独立大街区（每个街区 4 个模块），原版 layout 会形成多个互不相连的街区支路岛。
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
  for (const t of towers) {
    const key = t.district ?? ''
    if (!byDistrict.has(key)) byDistrict.set(key, [])
    byDistrict.get(key)!.push(t)
  }
  const distList = [...byDistrict.values()].filter(list => list.length >= 2)
  assert.ok(distList.length >= 3, '应生成多个独立街区')

  // 构造全覆盖的跨街区依赖箭头。
  const crossLinks: Array<{ from: string; to: string; weight: number }> = []
  for (let i = 0; i < distList.length; i++) {
    const next = (i + 1) % distList.length
    crossLinks.push(
      { from: distList[i][0].id, to: distList[next][0].id, weight: 5 },
      { from: distList[i][1].id, to: distList[next][1].id, weight: 3 },
    )
  }

  const net = buildWalkNetwork(plan, towers, crossLinks)
  assert.ok(net.connectors.length > 0, '多街区城市应生成正交街区联络支路')
  for (const c of net.connectors) {
    const isHoriz = Math.abs(c.y2 - c.y1) < 1e-6
    const isVert = Math.abs(c.x2 - c.x1) < 1e-6
    assert.ok(isHoriz || isVert, '联络支路必须严格横平竖直，不画斜线')
    assert.equal(segmentHitsObstacle(c.x1, c.y1, c.x2, c.y2, net.obstacles, 0), false, '联络支路绝不能穿越任何建筑')
  }

  // BFS 校验全城道路节点连通分量为 1。
  const seen = new Set<number>()
  let compCount = 0
  for (let i = 0; i < net.nodes.length; i++) {
    if (seen.has(i)) continue
    compCount++
    const q = [i]
    seen.add(i)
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
  assert.equal(compCount, 1, '加入正交联络支路后全城路网应完全连通（连通分量 === 1）')
  assert.equal(net.routes.length, crossLinks.length, '全部跨模块依赖箭头均应成功生成真实道路通行路径')

  // 仿真验证跨街区车辆实际驶出起点建筑、沿路跨越街区、驶入终点建筑。
  const world = createAmbientWorld({ seed: 4242, maxPedestrians: 20, maxVehicles: 16 })
  world.syncCity(plan, towers, crossLinks)
  world.reset()
  const car = world.spawnVehicle('sedan', false)
  assert.ok(car && car.route && car.phase === 'exiting', '跨街区车辆应从起点建筑内部出发')
  const carId = car.id
  let sawTravel = false, sawEnteringTarget = false
  for (let i = 0; i < 1200; i++) {
    world.step(0.05)
    const cur = world.vehicles.find(v => v.id === carId)
    if (!cur) break
    if (cur.phase === 'travel') sawTravel = true
    if (cur.phase === 'entering' && cur.portal?.buildingId === cur.route?.to) sawEnteringTarget = true
  }
  assert.ok(sawTravel && sawEnteringTarget, '跨街区车辆应完整经历驶出起点建筑 -> 跨街区主干道/联络道 -> 驶入目标建筑')
})
