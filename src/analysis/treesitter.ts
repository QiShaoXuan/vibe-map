// 可选 Tree-sitter WASM 多语言解析适配器。
// 当运行环境提供了 web-tree-sitter 与对应语言 .wasm 语法包（通过 VIBEMAP_TREE_SITTER_DIR
// 或手动注册）时，自动启用真实 Tree-sitter AST 提取；离线或未安装 grammar 时零报错降级。
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { FileAnalysis } from '../shared/types.ts'

export interface TreeSitterNode {
  type: string
  text: string
  startPosition: { row: number; column: number }
  namedChildren: TreeSitterNode[]
  childForFieldName?(name: string): TreeSitterNode | null
}

export interface TreeSitterParserLike {
  parse(source: string): { rootNode: TreeSitterNode; delete?(): void }
}

const parsers = new Map<string, TreeSitterParserLike>()
let initAttempted = false

const GRAMMAR_FILES: Record<string, string> = {
  Python: 'tree-sitter-python.wasm',
  Rust: 'tree-sitter-rust.wasm',
  Go: 'tree-sitter-go.wasm',
  Java: 'tree-sitter-java.wasm',
  C: 'tree-sitter-c.wasm',
  'C++': 'tree-sitter-cpp.wasm',
  'C#': 'tree-sitter-c_sharp.wasm',
  Ruby: 'tree-sitter-ruby.wasm',
  PHP: 'tree-sitter-php.wasm',
  Swift: 'tree-sitter-swift.wasm',
  Kotlin: 'tree-sitter-kotlin.wasm',
}

/** 允许测试或宿主手动注入某个语言的 Tree-sitter 解析器实例。 */
export function registerTreeSitterParser(language: string, parser: TreeSitterParserLike | null): void {
  if (!parser) parsers.delete(language)
  else parsers.set(language, parser)
}

export function loadedTreeSitterLanguages(): string[] {
  return [...parsers.keys()].sort()
}

/** 尝试按需加载本地 web-tree-sitter 与 WASM 语法包；未安装时静默返回已加载语言列表。 */
export async function initTreeSitter(grammarDir = process.env.VIBEMAP_TREE_SITTER_DIR): Promise<string[]> {
  if (initAttempted && !grammarDir) return loadedTreeSitterLanguages()
  initAttempted = true
  if (!grammarDir || !existsSync(grammarDir)) return loadedTreeSitterLanguages()
  try {
    const mod = await import('web-tree-sitter')
    const Parser = mod.default ?? mod.Parser
    if (!Parser?.init) return loadedTreeSitterLanguages()
    await Parser.init()
    for (const [lang, file] of Object.entries(GRAMMAR_FILES)) {
      const wasmPath = join(grammarDir, file)
      if (!existsSync(wasmPath)) continue
      const grammar = await Parser.Language.load(wasmPath)
      const instance = new Parser()
      instance.setLanguage(grammar)
      parsers.set(lang, instance)
    }
  } catch {
    // 离线或未安装 web-tree-sitter 时保持规则解析兜底。
  }
  return loadedTreeSitterLanguages()
}

const FUNCTION_NODES = new Set([
  'function_definition',
  'function_declaration',
  'function_item',
  'method_declaration',
  'method_definition',
  'method',
  'constructor_declaration',
])

const ABSTRACT_NODES = new Set([
  'interface_declaration',
  'trait_item',
  'protocol_declaration',
  'abstract_class_declaration',
])

const DECL_NODES = new Set([
  ...FUNCTION_NODES,
  ...ABSTRACT_NODES,
  'class_definition',
  'class_declaration',
  'struct_item',
  'struct_specifier',
  'enum_item',
  'enum_declaration',
  'type_alias_declaration',
  'type_spec',
])

const BRANCH_NODES = new Set([
  'if_statement',
  'if_expression',
  'for_statement',
  'for_expression',
  'while_statement',
  'while_expression',
  'match_expression',
  'switch_statement',
  'switch_expression',
  'catch_clause',
  'except_clause',
  'loop_expression',
])

const IMPORT_NODES = new Set([
  'import_statement',
  'import_from_statement',
  'import_declaration',
  'use_declaration',
  'preproc_include',
  'using_directive',
  'namespace_use_declaration',
])

/**
 * 若该语言已注册 Tree-sitter 解析器，则用真实 AST 补充/校准复杂度、声明数与导入引用。
 * 返回 true 表示已由 Tree-sitter 处理；返回 false 时调用方继续走内建解析器。
 */
export function analyzeWithTreeSitter(
  language: string,
  text: string,
  result: FileAnalysis,
  remember: (res: FileAnalysis, key: 'definitions' | 'calls' | 'writes', name?: string) => void
): boolean {
  const parser = parsers.get(language)
  if (!parser) return false

  let tree: { rootNode: TreeSitterNode; delete?(): void }
  try {
    tree = parser.parse(text)
  } catch {
    return false
  }

  let excess = 0
  const recordFunction = (score: number, isFn: boolean) => {
    result.cognitivePeak = Math.max(result.cognitivePeak, score)
    result.cognitiveTotal += score
    if (isFn) excess += Math.max(0, score - 15)
    result.cognitive = result.cognitivePeak + Math.floor(excess / 2)
  }

  function extractImportRef(raw: string): string | null {
    const quoted = raw.match(/["'<]([^"'>]+)["'>]/)?.[1]
    if (quoted) return quoted
    const kw = raw.match(/\b(?:import|from|use|using)\s+([\w.:\\/]+)/)?.[1]
    return kw ? kw.replaceAll('\\', '/') : null
  }

  function walk(node: TreeSitterNode, depth: number, inFn: boolean, fnScore: { value: number }): void {
    const type = node.type
    if (DECL_NODES.has(type)) {
      result.declarations++
      result.symbols++
      if (ABSTRACT_NODES.has(type)) result.abstracts++
      const nameNode = node.childForFieldName?.('name')
      if (nameNode?.text) remember(result, 'definitions', nameNode.text)
    }

    if (IMPORT_NODES.has(type)) {
      const ref = extractImportRef(node.text)
      if (ref) result.imports.push({ ref, type: false, line: node.startPosition.row + 1 })
    }

    if (type === 'call_expression' || type === 'call' || type === 'method_invocation') {
      const target = node.childForFieldName?.('function')?.text || node.text.split('(', 1)[0].trim()
      if (target) remember(result, 'calls', target)
    }

    if (FUNCTION_NODES.has(type)) {
      const sub = { value: 0 }
      for (const child of node.namedChildren) walk(child, 0, true, sub)
      recordFunction(sub.value, true)
      return
    }

    if (BRANCH_NODES.has(type)) {
      result.complexity++
      fnScore.value += depth + 1
      for (const child of node.namedChildren) walk(child, depth + 1, inFn, fnScore)
      return
    }

    if (type === 'binary_expression' || type === 'boolean_operator') {
      if (/\s(&&|\|\||\band\b|\bor\b)\s/.test(node.text)) {
        result.complexity++
        fnScore.value += 1
      }
    }

    for (const child of node.namedChildren) walk(child, depth, inFn, fnScore)
  }

  const topScore = { value: 0 }
  walk(tree.rootNode, 0, false, topScore)
  if (topScore.value > 0) recordFunction(topScore.value, false)
  tree.delete?.()
  result.astEngine = 'tree-sitter'
  return true
}
