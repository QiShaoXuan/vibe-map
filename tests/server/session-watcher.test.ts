import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionWatcher, extractApplyPatchPaths } from '../../src/server/session-watcher.ts'

test('从 Codex apply_patch 结构化文件头提取路径，忽略正文内容', () => {
  const patch = [
    '*** Begin Patch',
    '*** Update File: src/app.ts',
    '@@ -1 +1 @@',
    '-const a = 1',
    '+const a = 2',
    '*** Add File: src/new.ts',
    '+export const b = 3',
    '*** End Patch',
  ].join('\n')
  assert.deepEqual(extractApplyPatchPaths(patch), [
    { kind: 'edit', path: 'src/app.ts' },
    { kind: 'write', path: 'src/new.ts' },
  ])
})

test('只读尾行监听器自动识别本仓库的 Codex 与 Claude 会话，并过滤无关仓库会话', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vibemap-watch-'))
  const repoDir = join(dir, 'my-repo')
  const otherDir = join(dir, 'other-repo')
  const codexDir = join(dir, 'codex', '2026', '12', '30')
  const claudeDir = join(dir, 'claude', 'proj')
  mkdirSync(join(repoDir, 'src'), { recursive: true })
  mkdirSync(otherDir, { recursive: true })
  mkdirSync(codexDir, { recursive: true })
  mkdirSync(claudeDir, { recursive: true })
  writeFileSync(join(repoDir, 'src', 'index.ts'), 'export const x = 1\n')
  t.after(() => rmSync(dir, { recursive: true, force: true }))

  const codexFile = join(codexDir, 'rollout-session-aaaa1111.jsonl')
  const otherCodexFile = join(codexDir, 'rollout-session-bbbb2222.jsonl')
  const claudeFile = join(claudeDir, 'cccc3333.jsonl')
  const agyDir = join(dir, 'agy', 'dddd4444-0000-0000-0000-000000000000', '.system_generated', 'logs')
  mkdirSync(agyDir, { recursive: true })
  const agyFile = join(agyDir, 'transcript.jsonl')

  writeFileSync(codexFile, JSON.stringify({ type: 'session_meta', payload: { cwd: repoDir } }) + '\n')
  writeFileSync(otherCodexFile, JSON.stringify({ type: 'session_meta', payload: { cwd: otherDir } }) + '\n')
  writeFileSync(claudeFile, JSON.stringify({ type: 'attachment', cwd: repoDir }) + '\n')
  writeFileSync(agyFile, '')

  const received: any[] = []
  const watcher = createSessionWatcher(repoDir, evt => received.push(evt), {
    codexDir: join(dir, 'codex'),
    claudeDir: join(dir, 'claude'),
    agyDir: join(dir, 'agy'),
    pollMs: 60_000,
  })
  t.after(() => watcher.close())

  // 启动前的历史记录不会灌屏，初始为 0。
  assert.equal(received.length, 0)

  // 追加新的 Codex apply_patch、无关仓库事件、Claude tool_use 以及 Antigravity 双引号包裹 Path。
  appendFileSync(codexFile, JSON.stringify({
    type: 'response_item',
    payload: {
      type: 'custom_tool_call',
      name: 'apply_patch',
      call_id: 'c1',
      input: '*** Begin Patch\n*** Update File: src/index.ts\n*** End Patch\n',
    },
  }) + '\n')
  appendFileSync(otherCodexFile, JSON.stringify({
    type: 'response_item',
    payload: { type: 'function_call', name: 'Read', call_id: 'c2', arguments: JSON.stringify({ path: 'secret.ts' }) },
  }) + '\n')
  appendFileSync(claudeFile, JSON.stringify({
    type: 'assistant',
    cwd: repoDir,
    message: { content: [{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: join(repoDir, 'src/index.ts') } }] },
  }) + '\n')
  appendFileSync(agyFile, JSON.stringify({
    toolCall: { name: 'read_file', args: { Path: JSON.stringify(join(repoDir, 'src/index.ts')) } },
  }) + '\n')

  watcher.poll()
  assert.equal(received.length, 3)
  assert.deepEqual(received[0], { action: 'write', kind: 'edit', path: 'src/index.ts', agent: 'codex:aaaa1111' })
  assert.deepEqual(received[1], { action: 'read', path: 'src/index.ts', agent: 'claude:cccc3333' })
  assert.deepEqual(received[2], { action: 'read', path: 'src/index.ts', agent: 'agy:dddd4444' })
})
