// 将活动事件或文件路径映射到代码城市中的具体建筑 ID（供渲染层与交互导演层共用）。
import type { CityModel } from './types.ts'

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
