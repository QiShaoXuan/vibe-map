// 跟随 AI、架构巡航与手势抢占互斥控制器。
import type { CityModel } from '../shared/types.ts'

export function activityTarget(data: CityModel | null | undefined, rawPath?: string): string | undefined {
  if (!data || !rawPath) return
  const path = rawPath.replace(/^\.\//, '').replace(/\/+$/, '') || '.'
  const exact = data.byPath.get(path)
  if (exact) return exact
  let best: any, rank = 0
  for (const b of data.buildings) {
    if (b.id === path) return b.id
    const score = b.path === path ? 3 : b.files.some(f => f.path.startsWith(path + '/')) ? 2 :
      path === '.' ? 1 : 0
    if (score > rank || (score === rank && score && (b.priority ?? 0) > (best.priority ?? 0))) {
      best = b; rank = score
    }
  }
  return best?.id
}

export interface DirectorDeps {
  map: {
    cancel(): void
    tourStops(): any[]
    goTo(pose: any): void
    inFrame(id: string): boolean
    frameGroup(ids: string[]): void
  }
  focus(id: string): boolean | void
  state(next: { follow: 'off' | 'on' | 'paused'; tour: boolean }): void
  live(): boolean
  now?: () => number
  later?: typeof setTimeout
  clear?: typeof clearTimeout
}

export function createDirector({
  map, focus, state, live, now = () => performance.now(), later = setTimeout, clear = clearTimeout,
}: DirectorDeps) {
  let follow: 'off' | 'on' | 'paused' = 'off', tour = false
  let timer: any, last: string[] | undefined, until = 0
  const pending = new Set<string>()
  const publish = () => state({ follow, tour })
  function interrupt() {
    clear(timer)
    timer = last = undefined
    pending.clear()
    until = 0
    tour = false
    if (follow === 'on') follow = 'paused'
    map.cancel()
  }
  function manual() {
    interrupt()
    publish()
  }
  function toggleFollow() {
    const wasOn = follow === 'on'
    interrupt()
    follow = wasOn ? 'off' : live() ? 'on' : 'paused'
    publish()
  }
  function enableFollow() {
    interrupt()
    follow = 'on'
    publish()
  }
  function toggleTour() {
    const wasOn = tour
    interrupt()
    const stops = wasOn ? [] : map.tourStops()
    let i = 0
    function next() {
      tour = i < stops.length
      publish()
      if (!tour) return
      map.goTo(stops[i++])
      timer = later(next, 3400)
    }
    next()
  }
  function flush() {
    timer = undefined
    const ids = [...pending]
    pending.clear()
    if (!ids.length || !live() || follow !== 'on') return
    if (last && ids.every(id => map.inFrame(id))) return
    if (ids.length === 1) {
      if (focus(ids[0]) === false) return
      until = now() + 250
    } else {
      map.frameGroup(ids)
      until = now() + 350
    }
    last = ids
  }
  function track(id?: string) {
    if (!id || follow !== 'on' || !live()) return
    pending.add(id)
    if (timer !== undefined) return
    if (now() >= until) flush()
    else timer = later(flush, until - now())
  }
  return { manual, toggleTour, toggleFollow, enableFollow, track }
}
