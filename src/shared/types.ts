// VibeMap 跨模块共享领域类型定义。
// 所有后端分析、评分聚合、城市建模、渲染与 UI 模块统一引用这里的类型契约。

export type ThemeMode = 'light' | 'dark'
export type LinkMode = 'selected' | 'all' | 'time' | 'none'
export type ActivityKind = 'read' | 'edit' | 'write' | 'search' | 'command' | 'agent' | 'change'

export type ArchFamily =
  | 'glass'
  | 'bauhaus'
  | 'cyber'
  | 'deco'
  | 'pagoda'
  | 'sukiya'
  | 'helix'
  | 'dome'
  | 'future'
  | 'gothic'
  | 'rotunda'
  | 'meru'

export interface ImportFact {
  ref: string
  type: boolean
  line: number
}

export interface FileConfig {
  name?: string
  entries?: Record<string, string | undefined>
  aliases?: Record<string, string[]>
  base?: string
}

export interface FileAnalysis {
  language: string
  loc: number
  complexity: number
  symbols: number
  mutable: number
  cognitive: number
  cognitivePeak: number
  cognitiveTotal: number
  abstracts: number
  declarations: number
  leaks: number
  imports: ImportFact[]
  config?: FileConfig
  definitions?: Set<string>
  calls?: Set<string>
  writes?: Set<string>
  packageName?: string
  packageSymbols?: Set<string>
  astEngine?: 'typescript' | 'tree-sitter' | 'rules' | 'budget-line'
}

export interface FileFact {
  path: string
  language: string
  loc: number
  bytes?: number
  codeLines?: number
  complexity?: number
  mutable?: number
  symbols?: number
  cognitive?: number
  cognitiveTotal?: number
  cognitivePeak?: number
  abstracts?: number
  declarations?: number
  leaks?: number
  status?: '' | 'A' | 'M' | 'D'
  growth?: number
  weight?: number
  edits?: number
  heat?: number
}

export interface FileEdge {
  from: string
  to: string
  type: boolean
  line: number
  kind?: number
  routeWeight?: number
  secondary?: boolean
  strong?: boolean
  manifestEntry?: boolean
}

export interface RepoSnapshot {
  name?: string
  files: FileFact[]
  edges: FileEdge[]
  skipped?: number
}

export interface CommitFrame {
  rev: string
  short?: string
  date?: string
  author?: string
  subject?: string
  count?: number
  merge?: boolean
  paths?: string[]
  batches?: number[][]
  renames?: Array<{ from: string; to: string }>
  stats?: { added: number; modified: number; deleted: number; renamed: number }
}

export interface ScoreSummary {
  grade: 'S' | 'A' | 'B' | 'C' | 'D'
  aai: number
  ind: number
  inf: number
}

export interface BuildingMetrics {
  ind?: number
  inf?: number
  knot?: number
  propagation?: number
  drift?: number
  temporal?: number
  tail?: number
  size?: number
  cohesion?: number
  hotspot?: number
  flags?: number
  ceiling?: number
  local?: number
  share?: number
  reciprocal?: boolean
  stateRatio?: number
  state?: number
  instability?: number
  abstraction?: number
  distance?: number
  fracture?: number
  dispersion?: number
  p95?: number
  max?: number
  primary?: string
}

export interface Building {
  id: string
  name: string
  path?: string
  district: string
  districtLabel?: string
  districtPriority?: number
  language: string
  split?: boolean
  moduleCount?: number
  priority?: number
  files: FileFact[]
  loc: number
  bytes?: number
  fanIn: number
  fanOut: number
  churn: number
  heat?: number
  cycle: string[]
  score: ScoreSummary
  metrics: BuildingMetrics
  issues?: string[]
}

export interface ModuleLink {
  from: string
  to: string
  weight: number
  strength?: number
  edges: FileEdge[]
  index?: number
  cross?: boolean
  strong?: boolean
  elevated?: boolean
}

export interface TemporalLink {
  from: string
  to: string
  weight: number
  shared?: number
  similarity?: number
}

export interface CityModel {
  buildings: Building[]
  links: ModuleLink[]
  temporal: TemporalLink[]
  score: ScoreSummary
  cycles: number
  byPath: Map<string, string>
  edgeCount: number
}

export interface LotPlacement {
  x: number
  y: number
  w: number
  d: number
  h?: number
}

export interface DistrictPlacement {
  name: string
  x: number
  y: number
  w: number
  d: number
}

export interface RoadSegment {
  x1: number
  y1: number
  x2: number
  y2: number
  major: boolean
}

export interface CityPlan {
  lots: Map<string, LotPlacement>
  districts: DistrictPlacement[]
  plazas: LotPlacement[]
  roads: RoadSegment[]
}

export interface ActivityEvent {
  action: string
  kind?: ActivityKind
  path?: string
  agent?: string
  tool?: string
  watching?: boolean
  token?: string
}

export interface PlateLegendItem {
  language: string
  count: number
  color?: string
}

export interface PlateExportOptions {
  repo?: string
  rev?: string
  theme?: ThemeMode
  score?: ScoreSummary
  stats?: { buildings: number; files: number; cycles: number }
  legend?: PlateLegendItem[]
}
