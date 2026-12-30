// 磁盘持久化增量分析缓存（对应原版 AnalysisCache 持久化思路）。
// 按仓库规范路径的 SHA-256 哈希存放在独立缓存目录（默认 os.tmpdir()/vibemap-cache，
// 可通过 VIBEMAP_CACHE_DIR 覆盖），绝不污染被分析代码仓，并使用原子重命名防止写入损坏。
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FileAnalysis } from '../shared/types.ts'

export const CACHE_SCHEMA_VERSION = 2

export interface FileStampRecord {
  mtimeMs: number
  size: number
  ino: number
  hash: string
  skipped: boolean
}

interface SerializedAnalysis extends Omit<FileAnalysis, 'definitions' | 'calls' | 'writes' | 'packageSymbols'> {
  definitions?: string[]
  calls?: string[]
  writes?: string[]
  packageSymbols?: string[]
}

interface DiskCachePayload {
  version: number
  repoRoot: string
  updatedAt: number
  stamps: Record<string, FileStampRecord>
  analyses: Record<string, SerializedAnalysis>
}

function serializeAnalysis(value: FileAnalysis): SerializedAnalysis {
  const out = { ...value } as unknown as SerializedAnalysis
  if (value.definitions) out.definitions = [...value.definitions]
  if (value.calls) out.calls = [...value.calls]
  if (value.writes) out.writes = [...value.writes]
  if (value.packageSymbols) out.packageSymbols = [...value.packageSymbols]
  return out
}

function deserializeAnalysis(raw: SerializedAnalysis): FileAnalysis {
  const out = { ...raw } as unknown as FileAnalysis
  if (Array.isArray(raw.definitions)) out.definitions = new Set(raw.definitions)
  if (Array.isArray(raw.calls)) out.calls = new Set(raw.calls)
  if (Array.isArray(raw.writes)) out.writes = new Set(raw.writes)
  if (Array.isArray(raw.packageSymbols)) out.packageSymbols = new Set(raw.packageSymbols)
  return out
}

export class PersistentAnalysisCache {
  readonly filePath: string
  readonly enabled: boolean
  private readonly repoRoot: string
  private dirty = false

  constructor(repoRoot: string, cacheDir = process.env.VIBEMAP_CACHE_DIR) {
    this.repoRoot = repoRoot
    this.enabled = cacheDir !== 'off' && process.env.VIBEMAP_NO_DISK_CACHE !== '1'
    const baseDir = cacheDir && cacheDir !== 'off' ? cacheDir : join(tmpdir(), 'vibemap-cache')
    const id = createHash('sha256').update(repoRoot).digest('hex').slice(0, 16)
    this.filePath = join(baseDir, `cache-v${CACHE_SCHEMA_VERSION}-${id}.json`)
  }

  /** 启动时加载磁盘缓存到内存的 statCache 与 blob analysis cache。 */
  load(stamps: Map<string, FileStampRecord>, analyses: Map<string, FileAnalysis>): number {
    if (!this.enabled) return 0
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as DiskCachePayload
      if (parsed?.version !== CACHE_SCHEMA_VERSION || parsed.repoRoot !== this.repoRoot) return 0
      let count = 0
      for (const [path, stamp] of Object.entries(parsed.stamps || {})) {
        stamps.set(path, stamp)
      }
      for (const [key, item] of Object.entries(parsed.analyses || {})) {
        analyses.set(key, deserializeAnalysis(item))
        count++
      }
      return count
    } catch {
      return 0
    }
  }

  markDirty(): void {
    this.dirty = true
  }

  /** 仅当存在新解析结果或时间戳变化时，原子写入磁盘（限流上限防止缓存无限膨胀）。 */
  save(
    stamps: Map<string, FileStampRecord>,
    analyses: Map<string, FileAnalysis>,
    maxEntries = 16_000
  ): boolean {
    if (!this.enabled || !this.dirty) return false
    try {
      const dir = join(this.filePath, '..')
      mkdirSync(dir, { recursive: true })
      const stampObj: Record<string, FileStampRecord> = {}
      let sCount = 0
      for (const [k, v] of stamps) {
        if (++sCount > maxEntries) break
        stampObj[k] = v
      }
      const analysisObj: Record<string, SerializedAnalysis> = {}
      let aCount = 0
      for (const [k, v] of analyses) {
        if (++aCount > maxEntries) break
        analysisObj[k] = serializeAnalysis(v)
      }
      const payload: DiskCachePayload = {
        version: CACHE_SCHEMA_VERSION,
        repoRoot: this.repoRoot,
        updatedAt: Date.now(),
        stamps: stampObj,
        analyses: analysisObj,
      }
      const tmp = `${this.filePath}.${process.pid}.tmp`
      writeFileSync(tmp, JSON.stringify(payload))
      renameSync(tmp, this.filePath)
      this.dirty = false
      return true
    } catch {
      return false
    }
  }
}
