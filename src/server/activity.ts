// 工具活动事件归一化、安全路径校验与子进程 JSONL 活动转发器。
import { lstatSync, realpathSync, statSync } from 'node:fs'
import { request } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { constants } from 'node:os'
import { StringDecoder } from 'node:string_decoder'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { safePath } from '../shared/path.ts'

export { safePath }

const classes: Array<[string, RegExp]> = [
  ['edit', /edit|patch|replace/], ['write', /write|create/],
  ['read', /read|view|cat/], ['search', /grep|glob|search|find/],
  ['command', /bash|shell|exec|cmd|run|command/], ['agent', /task|agent/],
]

function scopedPath(root: string, value: unknown): string | undefined {
  if (typeof value !== 'string' || !value || value.length > 2048 ||
      /[\x00-\x1f\\|<>?*;`$"]/.test(value) || value.includes('://') ||
      value.split('/').includes('..')) return
  let rel = relative(root, resolve(root, value))
  if (isAbsolute(value) && (rel === '..' || rel.startsWith('../'))) {
    rel = relative(realpathSync(root), value)
  }
  if (!rel) return '.'
  if (isAbsolute(rel) || !safePath(rel)) return
  let current = root
  for (const component of rel.split('/')) {
    current = join(current, component)
    try {
      const info = lstatSync(current, { throwIfNoEntry: false })
      if (!info) break
      if (info.isSymbolicLink()) return
    } catch { return }
  }
  return rel
}

export interface NormalizedActivity {
  action: string
  path: string
  kind?: string
}

function resolveToolTarget(event: any, root: string): { kind: string; targetPath: unknown } | undefined {
  const tool = event.params ?? event.item ?? event.function ?? event
  const name = tool.tool_name ?? tool.tool ?? tool.name
  if (typeof name !== 'string') return
  const kind = classes.find(([, pattern]) => pattern.test(name.toLowerCase()))?.[0]
  if (!kind) return
  let input = tool.tool_input ?? tool.input ?? tool.arguments ?? tool.args ?? {}
  if (typeof input === 'string') {
    try { input = JSON.parse(input) } catch { input = {} }
  }
  const cwd = tool.cwd ?? event.cwd ?? '.'
  if (typeof cwd !== 'string' || cwd.includes('://') || cwd.split('/').includes('..')) return
  const target = input?.file_path ?? input?.path ?? input?.Path ?? input?.filePath ?? input?.TargetFile ?? input?.AbsolutePath ?? input?.directory ??
    input?.workdir ?? input?.cwd ?? tool.file_path ?? tool.path
  if (target == null) {
    if (kind === 'read' || kind === 'write' || kind === 'edit') return
    return { kind, targetPath: cwd }
  }
  if (typeof target !== 'string' || !target || target.includes('://') || target.split('/').includes('..')) return
  return { kind, targetPath: isAbsolute(target) ? target : resolve(root, cwd, target) }
}

export function normalizeActivity(event: any, root: string, direct = false): NormalizedActivity | undefined {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return
  let kind: string | undefined, targetPath: unknown
  if (direct || event.action !== undefined) {
    if (!['write', 'read', 'search', 'command'].includes(event.action)) return
    kind = event.action
    if (kind === 'write' && event.kind === 'edit') kind = 'edit'
    if (kind === 'command' && event.kind === 'agent') kind = 'agent'
    targetPath = event.path
  } else {
    const resolved = resolveToolTarget(event, root)
    if (!resolved) return
    kind = resolved.kind
    targetPath = resolved.targetPath
  }
  const local = scopedPath(root, targetPath)
  if (!local) return
  if (kind === 'edit') return { action: 'write', path: local, kind }
  if (kind === 'agent') return { action: 'command', path: local, kind }
  return { action: kind!, path: local }
}

const MAX_LINE = 262144

type EmitFn = (tool: any, id?: unknown) => void

function emitClaudeBlock(block: any, cwd: unknown, emit: EmitFn) {
  if (block?.type === 'tool_use' || block?.type === 'server_tool_use') {
    emit({ name: block.name, input: block.input, cwd }, block.id)
  }
}

function handleStreamEvent(event: any, blocks: Map<number, { block: any; text: string }>, emit: EmitFn) {
  const part = event.event, index = part?.index
  if (part?.type === 'message_start' || part?.type === 'message_stop') blocks.clear()
  if (!Number.isSafeInteger(index) || index < 0) return
  if (part.type === 'content_block_start') {
    blocks.delete(index)
    const block = part.content_block
    if (blocks.size < 8 && (block?.type === 'tool_use' || block?.type === 'server_tool_use')) {
      blocks.set(index, { block, text: '' })
    }
    return
  }
  const state = blocks.get(index)
  if (!state) return
  if (part.type === 'content_block_delta' && part.delta?.type === 'input_json_delta') {
    const fragment = part.delta.partial_json
    if (typeof fragment !== 'string' || state.text.length + fragment.length > MAX_LINE) blocks.delete(index)
    else state.text += fragment
  } else if (part.type === 'content_block_stop') {
    blocks.delete(index)
    if (state.text) {
      try { emitClaudeBlock({ ...state.block, input: JSON.parse(state.text) }, event.cwd, emit) } catch {}
    } else emitClaudeBlock(state.block, event.cwd, emit)
  }
}

function handleCodexCommand(item: any, cwd: unknown, emit: EmitFn) {
  const parsed = item.parsed_command ?? item.parsedCommand
  let structured = false
  if (Array.isArray(parsed)) {
    for (const op of parsed) {
      if (!['read', 'search', 'list_files'].includes(op?.type)) continue
      structured = true
      emit({ name: op.type === 'read' ? 'Read' : 'Search', path: op.path, cwd }, item.id)
    }
  }
  if (!structured) emit({ name: 'Command', cwd }, item.id)
}

function handleCodexItem(event: any, emit: EmitFn) {
  const item = event.item
  if (!item || item.status === 'failed') return
  const cwd = item.cwd ?? event.cwd
  if (item.type === 'file_change' && Array.isArray(item.changes)) {
    for (const change of item.changes) {
      if (!change || typeof change.path !== 'string') continue
      emit({ name: ['add', 'create'].includes(change.kind) ? 'Write' : 'Edit', path: change.path, cwd }, item.id)
    }
    return
  }
  if (item.type === 'command_execution') return handleCodexCommand(item, cwd, emit)
  if (item.type === 'mcp_tool_call' || item.type === 'dynamic_tool_call') emit({ name: item.tool ?? item.name, arguments: item.arguments, cwd }, item.id)
  else if (item.type === 'collab_tool_call') emit({ name: 'Agent', cwd }, item.id)
  else if (item.type === 'web_search') emit({ name: 'Search', cwd }, item.id)
  else if (item.type === 'function_call') emit({ ...item, cwd }, item.call_id ?? item.id)
}

function dispatchActivityEvent(
  event: any,
  seen: Map<string, boolean>,
  blocks: Map<number, { block: any; text: string }>,
  emit: EmitFn
) {
  if (event.type === 'thread.started' || (event.type === 'system' && event.subtype === 'init')) {
    seen.clear(); blocks.clear(); return
  }
  if (event.type === 'assistant') {
    const content = event.message?.content
    if (Array.isArray(content)) content.forEach((b: any) => emitClaudeBlock(b, event.cwd, emit))
    return
  }
  if (event.type === 'stream_event') return handleStreamEvent(event, blocks, emit)
  if (['item.started', 'item.updated', 'item.completed'].includes(event.type)) return handleCodexItem(event, emit)
  if (event.type === 'tool_use' || event.type === 'server_tool_use') return emitClaudeBlock(event, event.cwd, emit)
  if (event.type === 'function_call' || event.type === 'response.output_item.done') {
    const tool = event.item ?? event
    if (tool.type === 'function_call') emit(tool, tool.call_id ?? tool.id)
    return
  }
  if (event.action !== undefined || event.tool_name || event.method === 'tools/call' || !event.type) {
    emit(event, event.tool_use_id ?? event.call_id)
  }
}

export function createActivityParser(root: string) {
  const seen = new Map<string, boolean>()
  const blocks = new Map<number, { block: any; text: string }>()
  return function parse(event: any): NormalizedActivity[] {
    if (!event || typeof event !== 'object' || Array.isArray(event)) return []
    const events: NormalizedActivity[] = []
    const emit: EmitFn = (tool, id) => {
      const payload = normalizeActivity(tool, root)
      if (!payload) return
      if (typeof id === 'string' && id.length > 0 && id.length <= 256) {
        const key = JSON.stringify([id, payload.kind || payload.action, payload.path])
        if (seen.has(key)) return
        if (seen.size >= 2048) seen.delete(seen.keys().next().value!)
        seen.set(key, true)
      }
      events.push(payload)
    }
    dispatchActivityEvent(event, seen, blocks, emit)
    return events
  }
}

function post(event: NormalizedActivity, port: number, signal: AbortSignal): Promise<boolean> {
  const body = JSON.stringify(event)
  return new Promise((resolvePromise, reject) => {
    const req = request({
      hostname: '127.0.0.1', port, path: '/api/activity', method: 'POST', agent: false,
      headers: { 'X-VibeMap-Event': '1', 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
    }, res => {
      res.resume()
      resolvePromise(res.statusCode === 200)
    })
    req.on('error', reject)
    req.end(body)
  })
}

function spawnRelayChild(root: string, args: string[], onOutputError: () => void) {
  const child = spawn(args[0], args.slice(1), { cwd: root, shell: false, stdio: ['inherit', 'pipe', 'inherit'] })
  process.stdout.on('error', onOutputError)
  const exit = new Promise<number>(resolveExit => {
    child.once('error', () => resolveExit(127))
    child.once('close', (code, signal) => resolveExit(code ?? 128 + ((signal && (constants.signals as any)[signal]) || 0)))
  })
  const handlers = new Map<NodeJS.Signals, () => void>()
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    const forward = () => { if (child.exitCode === null && !child.signalCode) child.kill(signal) }
    process.on(signal, forward)
    handlers.set(signal, forward)
  }
  return { child, exit, handlers }
}

function createRelayDispatcher(root: string, port: number, stop: AbortController) {
  const parse = createActivityParser(root)
  let sent = 0, skipped = 0, failed = 0, pending = 0
  let queue = Promise.resolve()
  const enqueue = (event: NormalizedActivity) => {
    if (pending >= 256) { failed++; return }
    pending++
    queue = queue.then(async () => {
      try { if (!stop.signal.aborted && await post(event, port, stop.signal)) { sent++; return } }
      catch {}
      finally { pending-- }
      failed++
    })
  }
  const flushLine = (data: string, overflow: boolean) => {
    if (overflow) { skipped++; return }
    if (!data.trim()) return
    let events: NormalizedActivity[] | undefined
    try { events = parse(JSON.parse(data)) } catch {}
    if (!events?.length) { skipped++; return }
    events.forEach(enqueue)
  }
  return { flushLine, getPending: () => pending, wait: () => queue, stats: () => ({ sent, skipped, failed }) }
}

async function pumpRelayStream(
  source: AsyncIterable<any>, isChild: boolean, isOutputFailed: () => boolean,
  disp: ReturnType<typeof createRelayDispatcher>
) {
  const decoder = new StringDecoder('utf8')
  let line = '', overflow = false
  for await (const bytes of source) {
    if (isChild) {
      if (isOutputFailed()) break
      if (!process.stdout.write(bytes)) { try { await once(process.stdout, 'drain') } catch { break } }
    }
    const parts = decoder.write(bytes as Buffer).split('\n')
    for (const [i, part] of parts.entries()) {
      if (i) { disp.flushLine(line, overflow); line = ''; overflow = false }
      if (!isChild && disp.getPending() >= 128) await disp.wait()
      if (line.length + part.length > MAX_LINE) overflow = true
      if (!overflow) line += part
    }
  }
  if (!isOutputFailed()) disp.flushLine(line + decoder.end(), overflow)
}

async function relay(root: string, port: number, args: string[]) {
  if (!statSync(root).isDirectory() || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('invalid arguments')
  const stop = new AbortController(), disp = createRelayDispatcher(root, port, stop)
  let outputFailed = false
  const proc = args.length ? spawnRelayChild(root, args, () => {
    outputFailed = true
    if (proc?.child.exitCode === null && !proc.child.signalCode) proc.child.kill('SIGTERM')
  }) : undefined
  try {
    await pumpRelayStream(proc?.child.stdout ?? process.stdin, !!proc, () => outputFailed, disp)
    if (proc) process.exitCode = await proc.exit
    const timer = proc && setTimeout(() => stop.abort(), 1500)
    await disp.wait()
    if (timer) clearTimeout(timer)
  } finally {
    if (proc) {
      for (const [signal, handler] of proc.handlers) process.off(signal, handler)
      if (proc.child.exitCode === null && !proc.child.signalCode) proc.child.kill('SIGTERM')
    }
  }
  const { sent, skipped, failed } = disp.stats()
  if (proc) {
    if (process.exitCode === 127) console.error('子命令不存在或返回了 127，请检查命令路径。')
    if (failed) console.error('地图未收到 %d 条活动，子命令退出状态已保留。', failed)
  } else {
    console.error('已发送 %d，跳过 %d，失败 %d', sent, skipped, failed)
    if (failed) process.exitCode = 1
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2)
    const root = args[0] !== '--' && args.length ? args.shift()! : process.cwd()
    if (args.length && (args.shift() !== '--' || !args[0])) throw new Error('invalid command')
    await relay(resolve(root), Number(process.env.PORT || 4174), args)
  } catch {
    console.error('请检查目录、端口和命令。用法为 PORT=4174 node src/server/activity.ts <地图根目录> [-- 程序 参数...]')
    process.exitCode = 1
  }
}
