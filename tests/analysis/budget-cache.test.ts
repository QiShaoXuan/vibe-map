import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  analyze, createBudget, inAstLanguageMask, registerTreeSitterParser, selectAstBudget,
} from '../../src/analysis/analyzer.ts'
import { createRepository } from '../../src/analysis/repository.ts'

test('AST 解析预算掩码按 0x73f 语言位、256 KiB、NUL 字节与总预算正确门控', () => {
  assert.equal(inAstLanguageMask('TypeScript'), true)
  assert.equal(inAstLanguageMask('Rust'), true)
  assert.equal(inAstLanguageMask('C++'), true)
  assert.equal(inAstLanguageMask('JSON'), false)
  assert.equal(selectAstBudget('TypeScript', '').reason, 'empty')
  assert.equal(selectAstBudget('TypeScript', 'a'.repeat(262_145)).reason, 'too-large')
  assert.equal(selectAstBudget('TypeScript', 'const a = 1\0binary').reason, 'binary')
  assert.equal(selectAstBudget('JSON', '{"a":1}').allowAst, false)

  const budget = createBudget(1, 1024)
  assert.equal(selectAstBudget('Python', 'def a(): pass', budget).allowAst, true)
  const second = selectAstBudget('Python', 'def b(): pass', budget)
  assert.equal(second.allowAst, false)
  assert.equal(second.reason, 'budget-exhausted')
})

test('注册 Tree-sitter 适配器后优先走真实 AST 节点提取声明、导入与认知复杂度', t => {
  t.after(() => registerTreeSitterParser('Python', null))
  registerTreeSitterParser('Python', {
    parse() {
      return {
        rootNode: {
          type: 'module',
          text: '',
          startPosition: { row: 0, column: 0 },
          namedChildren: [
            {
              type: 'import_from_statement',
              text: 'from .core import run',
              startPosition: { row: 0, column: 0 },
              namedChildren: [],
            },
            {
              type: 'function_definition',
              text: 'def compute(): ...',
              startPosition: { row: 1, column: 0 },
              childForFieldName: name => (name === 'name'
                ? { type: 'identifier', text: 'computeScore', startPosition: { row: 1, column: 4 }, namedChildren: [] }
                : null),
              namedChildren: [
                {
                  type: 'if_statement',
                  text: 'if ok:',
                  startPosition: { row: 2, column: 4 },
                  namedChildren: [
                    {
                      type: 'for_statement',
                      text: 'for x in xs:',
                      startPosition: { row: 3, column: 8 },
                      namedChildren: [],
                    },
                  ],
                },
              ],
            },
          ],
        },
      }
    },
  })
  const res = analyze('app/calc.py', 'from .core import run\ndef compute():\n  if ok:\n    for x in xs: pass\n')
  assert.equal(res.astEngine, 'tree-sitter')
  assert.equal(res.cognitive, 3)
  assert.equal(res.declarations, 1)
  assert.ok(res.definitions?.has('computeScore'))
  assert.deepEqual(res.imports, [{ ref: '.core', type: false, line: 1 }])
})

test('磁盘持久化增量缓存跨实例生效并在修改文件后自动更新', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vibemap-disk-'))
  const repoDir = join(dir, 'repo')
  const cacheDir = join(dir, 'cache')
  mkdirSync(repoDir, { recursive: true })
  t.after(() => rmSync(dir, { recursive: true, force: true }))

  writeFileSync(join(repoDir, 'index.ts'), 'export function alpha() { return 1 }\n')
  const repoA = createRepository(repoDir, { cacheDir })
  const snapA = repoA.snapshot('live')
  assert.equal(snapA.files.length, 1)
  assert.equal(existsSync(repoA.cachePath), true)

  // 新建仓库实例（模拟服务重启）直接加载磁盘缓存。
  const repoB = createRepository(repoDir, { cacheDir })
  const snapB = repoB.snapshot('live')
  assert.deepEqual(snapB, snapA)

  // 修改文件后 FileStamp 失效并重新解析。
  writeFileSync(join(repoDir, 'index.ts'), 'export function alpha() { return 1 }\nexport function beta() { return 2 }\n')
  const snapC = repoB.snapshot('live')
  assert.equal(snapC.files[0].loc, 2)
})
