// 开箱即用的只读本地 AI 会话尾行监听器。
// 自动探测本机 Codex（~/.codex/sessions）、Claude Code（~/.claude/projects）与
// Antigravity（~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript.jsonl）
// 的活跃会话日志，按字节偏移增量尾读工具调用并实时转发。
// 严格只读、绝不输出 prompt/代码正文，只通过 scopedPath(repoRoot, ...) 提取属于本仓库的事件。
import { closeSync, existsSync, openSync, readdirSync, readSync, realpathSync, statSync, } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { createActivityParser, normalizeActivity } from "./activity.js";
const MAX_READ_CHUNK = 512 * 1024;
function isRelatedDir(sessionCwd, repoRoot) {
    try {
        const a = realpathSync(sessionCwd);
        const b = realpathSync(repoRoot);
        const relAB = relative(b, a);
        const relBA = relative(a, b);
        return !relAB || (!relAB.startsWith('..') && !relAB.includes(':')) ||
            !relBA || (!relBA.startsWith('..') && !relBA.includes(':'));
    }
    catch {
        const a = resolve(sessionCwd), b = resolve(repoRoot);
        return a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
    }
}
/** 从 Codex apply_patch 的结构化文件头中提取被修改的文件路径，不读取正文内容。 */
export function extractApplyPatchPaths(input) {
    const out = [];
    for (const line of input.split(/\r?\n/)) {
        const m = /^\*\*\*\s+(Add|Update|Delete)\s+File:\s+(.+)$/.exec(line.trim());
        if (!m)
            continue;
        out.push({ kind: m[1] === 'Add' ? 'write' : 'edit', path: m[2].trim() });
    }
    return out;
}
function listRecentJsonl(baseDir, cutoffMs, maxDepth = 4, nameFilter) {
    if (!baseDir || !existsSync(baseDir))
        return [];
    const found = [];
    function walk(dir, depth) {
        if (depth > maxDepth)
            return;
        let entries;
        try {
            entries = readdirSync(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full, depth + 1);
            }
            else if (entry.isFile() && entry.name.endsWith('.jsonl') && (!nameFilter || nameFilter(entry.name))) {
                try {
                    const info = statSync(full);
                    if (info.mtimeMs >= cutoffMs)
                        found.push({ path: full, mtimeMs: info.mtimeMs });
                }
                catch { /* 忽略并发删除 */ }
            }
        }
    }
    walk(baseDir, 0);
    return found.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 16).map(x => x.path);
}
function readHeadLines(filePath, maxBytes = 16384) {
    let fd;
    try {
        fd = openSync(filePath, 'r');
        const buf = Buffer.alloc(maxBytes);
        const n = readSync(fd, buf, 0, maxBytes, 0);
        return buf.subarray(0, n).toString('utf8').split('\n').slice(0, 12);
    }
    catch {
        return [];
    }
    finally {
        if (fd !== undefined)
            try {
                closeSync(fd);
            }
            catch { }
    }
}
function detectSessionCwd(filePath) {
    for (const line of readHeadLines(filePath)) {
        if (!line.trim())
            continue;
        try {
            const obj = JSON.parse(line);
            const cwd = obj?.cwd ?? obj?.payload?.cwd;
            if (typeof cwd === 'string' && cwd)
                return cwd;
        }
        catch { /* 忽略不完整首行 */ }
    }
}
function parseCodexRecord(obj, repoRoot, cwd, parser) {
    if (!obj || typeof obj !== 'object')
        return [];
    if (obj.type === 'response_item' && obj.payload && typeof obj.payload === 'object') {
        const p = obj.payload;
        if (p.type === 'function_call' || p.type === 'custom_tool_call') {
            const name = String(p.name || '');
            if (name === 'apply_patch' && typeof p.input === 'string') {
                const out = [];
                for (const item of extractApplyPatchPaths(p.input)) {
                    const norm = normalizeActivity({ name: item.kind === 'write' ? 'Write' : 'Edit', path: item.path, cwd }, repoRoot);
                    if (norm)
                        out.push(norm);
                }
                return out;
            }
            return parser({
                type: 'function_call',
                name,
                arguments: p.arguments ?? p.input ?? {},
                call_id: p.call_id ?? p.id,
                cwd,
            });
        }
        return [];
    }
    return parser(cwd ? { ...obj, cwd: obj.cwd ?? cwd } : obj);
}
function unwrapJsonString(value) {
    if (typeof value === 'string' && value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
        try {
            return JSON.parse(value);
        }
        catch {
            return value.slice(1, -1);
        }
    }
    return value;
}
function parseAgyRecord(obj, repoRoot) {
    const events = [];
    function walk(node, depth) {
        if (!node || typeof node !== 'object' || depth > 6)
            return;
        if (Array.isArray(node)) {
            for (const item of node)
                walk(item, depth + 1);
            return;
        }
        if (typeof node.name === 'string' && node.args && typeof node.args === 'object') {
            const unwrapped = {};
            for (const [k, v] of Object.entries(node.args))
                unwrapped[k] = unwrapJsonString(v);
            const norm = normalizeActivity({ name: node.name, args: unwrapped }, repoRoot);
            // 对 Antigravity 仅采纳带具体文件路径的工具调用，避免无路径 run_command 误触发无关仓。
            if (norm && norm.path !== '.')
                events.push(norm);
        }
        for (const val of Object.values(node)) {
            if (val && typeof val === 'object')
                walk(val, depth + 1);
        }
    }
    walk(obj, 0);
    return events;
}
export function createSessionWatcher(repoRoot, emit, options = {}) {
    const root = realpathSync(repoRoot);
    const home = homedir();
    const codexDir = options.codexDir ?? join(home, '.codex', 'sessions');
    const claudeDir = options.claudeDir ?? join(home, '.claude', 'projects');
    const agyDir = options.agyDir ?? join(home, '.gemini', 'antigravity-cli', 'brain');
    const pollMs = options.pollMs ?? 800;
    const recentWindowMs = options.recentWindowMs ?? 6 * 60 * 60 * 1000;
    const fromStart = !!options.fromStart;
    const tracked = new Map();
    let stopped = false;
    function consumeLine(state, line) {
        if (!line.trim() || line.length > MAX_READ_CHUNK)
            return;
        let obj;
        try {
            obj = JSON.parse(line);
        }
        catch {
            return;
        }
        const cwd = obj?.cwd ?? obj?.payload?.cwd;
        if (!state.cwd && typeof cwd === 'string' && cwd) {
            state.cwd = cwd;
            state.cwdChecked = true;
            state.matchesRepo = isRelatedDir(cwd, root);
        }
        // 注意：不再因 session_meta.cwd 不同就整段丢弃会话！
        // 只要工具调用里携带了指向 repoRoot 内部文件的绝对路径，scopedPath 会精确放行；
        // 仅对无路径命令（path === '.'）要求会话 cwd 与当前仓库匹配。
        const events = state.source === 'codex'
            ? parseCodexRecord(obj, root, state.cwd, state.parser)
            : state.source === 'agy'
                ? parseAgyRecord(obj, root)
                : state.parser(state.cwd && !obj.cwd ? { ...obj, cwd: state.cwd } : obj);
        for (const evt of events) {
            if (evt.path === '.' && state.cwdChecked && !state.matchesRepo)
                continue;
            emit({ ...evt, agent: state.agentId });
        }
    }
    function readAppended(filePath, state) {
        let size;
        try {
            size = statSync(filePath).size;
        }
        catch {
            tracked.delete(filePath);
            return;
        }
        if (size < state.offset)
            state.offset = 0;
        if (size === state.offset)
            return;
        let fd;
        try {
            fd = openSync(filePath, 'r');
            while (state.offset < size) {
                const toRead = Math.min(MAX_READ_CHUNK, size - state.offset);
                const buf = Buffer.alloc(toRead);
                const n = readSync(fd, buf, 0, toRead, state.offset);
                if (n <= 0)
                    break;
                state.offset += n;
                const chunk = state.remainder + buf.subarray(0, n).toString('utf8');
                const lines = chunk.split('\n');
                state.remainder = lines.pop() ?? '';
                for (const line of lines)
                    consumeLine(state, line);
            }
        }
        catch { /* 忽略并发轮转 */ }
        finally {
            if (fd !== undefined)
                try {
                    closeSync(fd);
                }
                catch { }
        }
    }
    function register(filePath, source) {
        if (tracked.has(filePath))
            return;
        let size = 0;
        try {
            size = statSync(filePath).size;
        }
        catch {
            return;
        }
        const cwd = source === 'agy' ? undefined : detectSessionCwd(filePath);
        const cwdChecked = !!cwd;
        const matchesRepo = cwd ? isRelatedDir(cwd, root) : true;
        const id = source === 'agy'
            ? basename(dirname(dirname(dirname(filePath)))).slice(0, 8)
            : basename(filePath, '.jsonl').slice(-8);
        const state = {
            source,
            agentId: `${source}:${id}`,
            offset: fromStart ? 0 : size,
            remainder: '',
            cwd,
            cwdChecked,
            matchesRepo,
            parser: createActivityParser(root),
        };
        tracked.set(filePath, state);
        if (fromStart)
            readAppended(filePath, state);
    }
    function poll() {
        if (stopped)
            return;
        const cutoff = Date.now() - recentWindowMs;
        for (const file of listRecentJsonl(codexDir, cutoff))
            register(file, 'codex');
        for (const file of listRecentJsonl(claudeDir, cutoff))
            register(file, 'claude');
        for (const file of listRecentJsonl(agyDir, cutoff, 3, n => n === 'transcript.jsonl'))
            register(file, 'agy');
        for (const [file, state] of tracked)
            readAppended(file, state);
    }
    poll();
    const timer = setInterval(poll, pollMs);
    if (typeof timer.unref === 'function')
        timer.unref();
    return {
        poll,
        activeSessions: () => [...tracked.values()].filter(s => s.matchesRepo).length,
        close() {
            stopped = true;
            clearInterval(timer);
            tracked.clear();
        },
    };
}
