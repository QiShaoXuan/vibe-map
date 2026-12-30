// 解析预算掩码：
// 用固定字节门槛、空字节探测与语言位掩码（0x73f）控制哪些文件进入完整 AST 解析，
// 避免超大生成文件或二进制文件拖慢大型仓库的首次与增量扫描。

export const MAX_AST_FILE_BYTES = 262_144 // 256 KiB (64 << 12)
export const NUL_SCAN_BYTES = 4_096
export const RULE_TRUNCATE_BYTES = 65_536
export const AST_LANGUAGE_MASK = 0x73f // 1855 = bits 0..5, 8..10

// 结构化 AST 语言槽位表。
const LANGUAGE_SLOT: Record<string, number> = {
  TypeScript: 0,
  JavaScript: 1,
  Rust: 2,
  Python: 3,
  Go: 4,
  Java: 5,
  // bits 6, 7 留作纯配置/文档类（不进入 AST 位掩码）
  C: 8,
  'C++': 9,
  'C#': 10,
}

export interface BudgetState {
  maxAstFiles: number
  maxAstBytes: number
  usedFiles: number
  usedBytes: number
}

export interface BudgetDecision {
  skip: boolean
  allowAst: boolean
  truncateBytes: number | null
  reason: 'ok' | 'empty' | 'too-large' | 'binary' | 'budget-exhausted' | 'unmasked-language'
}

export function createBudget(maxAstFiles = 6_000, maxAstBytes = 96 * 1024 * 1024): BudgetState {
  return { maxAstFiles, maxAstBytes, usedFiles: 0, usedBytes: 0 }
}

/** 扫描前 4096 字节判断是否包含 NUL 字节，快速过滤伪装扩展名的二进制文件。 */
export function hasBinaryNul(text: string): boolean {
  const nul = text.indexOf('\0')
  return nul >= 0 && nul < NUL_SCAN_BYTES && Buffer.byteLength(text.slice(0, nul)) < NUL_SCAN_BYTES
}

/** 判断语言是否位于原版 AST 预算位掩码（0x73f）中。 */
export function inAstLanguageMask(language: string, mask = AST_LANGUAGE_MASK): boolean {
  const slot = LANGUAGE_SLOT[language]
  return slot !== undefined && ((mask >>> slot) & 1) === 1
}

/**
 * 为单个文件决策解析等级：
 * - 空文件 / 超过 256 KiB / 含二进制 NUL -> 跳过语法解析（仅保留行数）
 * - 命中 AST 语言掩码且未超总预算 -> 允许进入 TS / Tree-sitter 结构化解析
 * - 其余语言或超出总预算 -> 走轻量行级规则（超过 64 KiB 截断）
 */
export function selectAstBudget(
  language: string,
  text: string,
  budget?: BudgetState
): BudgetDecision {
  const size = Buffer.byteLength(text)
  if (!size) return { skip: true, allowAst: false, truncateBytes: null, reason: 'empty' }
  if (size > MAX_AST_FILE_BYTES) {
    return { skip: true, allowAst: false, truncateBytes: null, reason: 'too-large' }
  }
  if (hasBinaryNul(text)) {
    return { skip: true, allowAst: false, truncateBytes: null, reason: 'binary' }
  }

  const masked = inAstLanguageMask(language)
  if (!masked) {
    return {
      skip: false,
      allowAst: false,
      truncateBytes: size > RULE_TRUNCATE_BYTES ? RULE_TRUNCATE_BYTES : null,
      reason: 'unmasked-language',
    }
  }

  if (budget) {
    if (budget.usedFiles >= budget.maxAstFiles || budget.usedBytes + size > budget.maxAstBytes) {
      return {
        skip: false,
        allowAst: false,
        truncateBytes: size > RULE_TRUNCATE_BYTES ? RULE_TRUNCATE_BYTES : null,
        reason: 'budget-exhausted',
      }
    }
    budget.usedFiles++
    budget.usedBytes += size
  }

  return { skip: false, allowAst: true, truncateBytes: null, reason: 'ok' }
}
