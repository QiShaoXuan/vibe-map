import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ctl = resolve('scripts/vibemap-ctl.mjs')

function runCtl(args: string[], stateDir: string) {
  const out = execFileSync(process.execPath, [ctl, ...args], {
    env: { ...process.env, VIBEMAP_CTL_STATE_DIR: stateDir },
    encoding: 'utf8',
    timeout: 15000,
  })
  return JSON.parse(out)
}

test('vibemap-ctl 支持省略 start 简写、同仓复用、多项目自动分端口、无头复算与停止清理', async () => {
  const stateDir = mkdtempSync(join(tmpdir(), 'vm-ctl-state-'))
  const repoA = mkdtempSync(join(tmpdir(), 'vm-ctl-repo-a-'))
  const repoB = mkdtempSync(join(tmpdir(), 'vm-ctl-repo-b-'))
  writeFileSync(join(repoA, 'index.ts'), 'export const a = 1\n')
  writeFileSync(join(repoB, 'main.py'), 'def main():\n    return 42\n')

  try {
    // 省略 start 子命令直接传目录也应启动。
    const startedA = runCtl([repoA, '--no-session-watch'], stateDir)
    assert.equal(startedA.status, 'started')
    assert.ok(startedA.port >= 4174)
    assert.match(startedA.url, /^http:\/\/127\.0\.0\.1:\d+\/$/)

    // 同一仓库重复启动应直接复用已有实例，不另起进程。
    const reusedA = runCtl(['start', repoA, '--no-session-watch'], stateDir)
    assert.equal(reusedA.status, 'reused')
    assert.equal(reusedA.port, startedA.port)
    assert.equal(reusedA.pid, startedA.pid)

    // 启动第二个项目时自动分配不冲突端口。
    const startedB = runCtl([repoB, '--no-session-watch'], stateDir)
    assert.equal(startedB.status, 'started')
    assert.notEqual(startedB.port, startedA.port)

    // list 应同时返回两个运行中的实例。
    const listed = runCtl(['list'], stateDir)
    assert.equal(listed.count, 2)

    // inspect 子命令可直接无头输出 JSON 报告。
    const inspected = runCtl(['inspect', repoA], stateDir)
    assert.equal(inspected.files, 1)
    assert.equal(typeof inspected.score?.aai, 'number')

    // 按端口停止 A 后仅剩 B，再 --all 清空。
    const stoppedA = runCtl(['stop', String(startedA.port)], stateDir)
    assert.equal(stoppedA.stoppedCount, 1)
    assert.equal(stoppedA.remainingCount, 1)

    const stoppedAll = runCtl(['stop', '--all'], stateDir)
    assert.equal(stoppedAll.stoppedCount, 1)
    assert.equal(stoppedAll.remainingCount, 0)
  } finally {
    try { runCtl(['stop', '--all'], stateDir) } catch {}
    rmSync(stateDir, { recursive: true, force: true })
    rmSync(repoA, { recursive: true, force: true })
    rmSync(repoB, { recursive: true, force: true })
  }
})
