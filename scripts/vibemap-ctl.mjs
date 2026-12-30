#!/usr/bin/env node
// VibeMap 一键启停与多项目实例管理脚本（零依赖，支持 npx 直接运行与 Agent Skill 调用）。
// 用法：
//   vibe-map [repoPath] [--port 4174] [--no-session-watch]
//   vibe-map start [repoPath] [--port 4174] [--no-session-watch]
//   vibe-map list
//   vibe-map stop <repoPath|port|--all>
//   vibe-map inspect [repoPath] [moduleA ...]
import { spawn, spawnSync } from 'node:child_process'
import {
  closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, statSync, writeFileSync,
} from 'node:fs'
import { request as httpRequest } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_PATH = realpathSync(fileURLToPath(import.meta.url))
const VIBEMAP_ROOT = process.env.VIBEMAP_HOME
  ? realpathSync(process.env.VIBEMAP_HOME)
  : resolve(dirname(SCRIPT_PATH), '..')
const STATE_DIR = process.env.VIBEMAP_CTL_STATE_DIR || join(tmpdir(), 'vibemap-ctl')
const REGISTRY_FILE = join(STATE_DIR, 'instances.json')

function ensureStateDir() {
  mkdirSync(STATE_DIR, { recursive: true })
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function probeHttp(port, timeoutMs = 600) {
  return new Promise(ok => {
    const req = httpRequest(
      { host: '127.0.0.1', port, path: '/', method: 'GET', timeout: timeoutMs },
      res => {
        res.resume()
        ok(res.statusCode === 200)
      },
    )
    req.on('error', () => ok(false))
    req.on('timeout', () => { req.destroy(); ok(false) })
    req.end()
  })
}

function isPortFree(port) {
  return new Promise(ok => {
    const srv = createNetServer()
    srv.unref()
    srv.once('error', () => ok(false))
    srv.listen(port, '127.0.0.1', () => {
      srv.close(() => ok(true))
    })
  })
}

async function pickPort(preferred) {
  if (preferred) {
    if (await isPortFree(preferred)) return preferred
    throw new Error(`端口 ${preferred} 已被占用`)
  }
  for (let p = 4174; p < 4274; p++) {
    if (await isPortFree(p)) return p
  }
  throw new Error('4174–4273 端口范围内均无可用端口')
}

function readRegistry() {
  if (!existsSync(REGISTRY_FILE)) return []
  try {
    const raw = JSON.parse(readFileSync(REGISTRY_FILE, 'utf8'))
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

function writeRegistry(list) {
  ensureStateDir()
  writeFileSync(REGISTRY_FILE, JSON.stringify(list, null, 2) + '\n', 'utf8')
}

async function pruneRegistry() {
  const list = readRegistry()
  const alive = []
  for (const item of list) {
    if (isPidAlive(item.pid) && await probeHttp(item.port, 350)) {
      alive.push(item)
    }
  }
  if (alive.length !== list.length) writeRegistry(alive)
  return alive
}

function resolveRuntimeEntry(relJs, relTs) {
  const built = join(VIBEMAP_ROOT, relJs)
  if (existsSync(built)) return built
  const src = join(VIBEMAP_ROOT, relTs)
  if (existsSync(src)) return src
  throw new Error(`缺少运行入口：${relJs}`)
}

function ensureBuilt() {
  const indexHtml = join(VIBEMAP_ROOT, 'dist', 'public', 'ui', 'index.html')
  const serverJs = join(VIBEMAP_ROOT, 'dist', 'server', 'server.js')
  if (existsSync(indexHtml) && existsSync(serverJs)) return
  const buildScript = join(VIBEMAP_ROOT, 'scripts', 'build.ts')
  if (!existsSync(buildScript)) {
    throw new Error('缺少构建产物 dist/，请重新安装或构建 vibe-map')
  }
  const res = spawnSync(process.execPath, [buildScript], {
    cwd: VIBEMAP_ROOT,
    stdio: 'pipe',
    encoding: 'utf8',
  })
  if (res.status !== 0) {
    throw new Error(`构建产物失败：${(res.stderr || res.stdout || '').trim()}`)
  }
}

function parseStartArgs(args) {
  let target = process.cwd()
  let port = 0
  let noSessionWatch = false
  let positionalSet = false
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--port' || a === '-p') {
      port = Number(args[++i] || 0)
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('无效端口号')
    } else if (a.startsWith('--port=')) {
      port = Number(a.slice(7))
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('无效端口号')
    } else if (a === '--no-session-watch') {
      noSessionWatch = true
    } else if (!a.startsWith('-') && !positionalSet) {
      target = a
      positionalSet = true
    }
  }
  const root = realpathSync(resolve(target))
  if (!statSync(root).isDirectory()) throw new Error(`目标不是目录：${root}`)
  return { root, port, noSessionWatch }
}

async function cmdStart(args) {
  const { root, port: requestedPort, noSessionWatch } = parseStartArgs(args)
  const running = await pruneRegistry()

  // 复用同一仓库已在运行的实例（若未显式要求换端口）。
  const existing = running.find(item => item.root === root && (!requestedPort || item.port === requestedPort))
  if (existing) {
    console.log(JSON.stringify({ status: 'reused', ...existing }, null, 2))
    return
  }

  ensureBuilt()
  const port = await pickPort(requestedPort)
  ensureStateDir()
  const logPath = join(STATE_DIR, `vibemap-${port}.log`)
  const logFd = openSync(logPath, 'a')
  const serverEntry = resolveRuntimeEntry('dist/server/server.js', 'src/server/server.ts')
  const env = { ...process.env, PORT: String(port) }
  if (noSessionWatch) env.VIBEMAP_NO_SESSION_WATCH = '1'

  const child = spawn(process.execPath, [serverEntry, root], {
    cwd: VIBEMAP_ROOT,
    env,
    detached: true,
    stdio: ['ignore', logFd, logFd],
  })
  closeSync(logFd)
  child.unref()

  // 探活等待服务就绪（最多 6 秒）。
  const deadline = Date.now() + 6000
  let ready = false
  while (Date.now() < deadline) {
    if (!isPidAlive(child.pid)) break
    if (await probeHttp(port, 300)) { ready = true; break }
    await new Promise(r => setTimeout(r, 150))
  }

  if (!ready) {
    try { if (child.pid) process.kill(child.pid, 'SIGTERM') } catch {}
    const tail = existsSync(logPath) ? readFileSync(logPath, 'utf8').slice(-400).trim() : ''
    throw new Error(`VibeMap 启动超时或退出（日志：${logPath}）${tail ? '\n' + tail : ''}`)
  }

  const entry = {
    pid: child.pid,
    port,
    url: `http://127.0.0.1:${port}/`,
    root,
    log: logPath,
    startedAt: new Date().toISOString(),
  }
  running.push(entry)
  writeRegistry(running)
  console.log(JSON.stringify({ status: 'started', ...entry }, null, 2))
}

async function cmdList() {
  const running = await pruneRegistry()
  console.log(JSON.stringify({ count: running.length, instances: running }, null, 2))
}

async function cmdStop(args) {
  const running = await pruneRegistry()
  const selector = args[0]
  if (!selector) {
    throw new Error('请指定要停止的目标：<仓库路径>、<端口号> 或 --all')
  }
  const targets = selector === '--all'
    ? running
    : /^\d+$/.test(selector)
      ? running.filter(x => x.port === Number(selector))
      : (() => {
          let resolvedTarget = resolve(selector)
          try { resolvedTarget = realpathSync(resolvedTarget) } catch {}
          return running.filter(x => x.root === resolvedTarget)
        })()

  const stopped = []
  for (const item of targets) {
    try { process.kill(item.pid, 'SIGTERM') } catch {}
    stopped.push(item)
  }
  const remaining = running.filter(x => !stopped.includes(x))
  writeRegistry(remaining)
  console.log(JSON.stringify({ stoppedCount: stopped.length, stopped, remainingCount: remaining.length }, null, 2))
}

function cmdInspect(args) {
  ensureBuilt()
  const inspectEntry = resolveRuntimeEntry('dist/server/inspect.js', 'src/server/inspect.ts')
  const res = spawnSync(process.execPath, [inspectEntry, ...args], {
    cwd: process.cwd(),
    stdio: 'inherit',
  })
  process.exit(res.status ?? 0)
}

async function main() {
  const argv = process.argv.slice(2)
  const [cmd, ...rest] = argv
  if (cmd === '-h' || cmd === '--help' || cmd === 'help') {
    console.log([
      'VibeMap CLI 用法：',
      '  npx -y github:QiShaoXuan/vibe-map [仓库路径] [--port 端口号] [--no-session-watch]',
      '  npx -y github:QiShaoXuan/vibe-map start [仓库路径] [--port 端口号]',
      '  npx -y github:QiShaoXuan/vibe-map list',
      '  npx -y github:QiShaoXuan/vibe-map stop <仓库路径|端口号|--all>',
      '  npx -y github:QiShaoXuan/vibe-map inspect [仓库路径] [模块路径 ...]',
    ].join('\n'))
    return
  }
  if (!cmd) return cmdStart([])
  if (cmd === 'start') return cmdStart(rest)
  if (cmd === 'list') return cmdList()
  if (cmd === 'stop') return cmdStop(rest)
  if (cmd === 'inspect') return cmdInspect(rest)
  // 省略 start 子命令时（如直接传目录或 --port），默认按 start 处理。
  return cmdStart(argv)
}

main().catch(err => {
  console.error(err?.message || String(err))
  process.exit(1)
})
