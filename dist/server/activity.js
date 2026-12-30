// 工具活动事件归一化、安全路径校验与子进程 JSONL 活动转发器。
import { lstatSync, realpathSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { constants } from 'node:os';
import { StringDecoder } from 'node:string_decoder';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const excluded = /^(?:\.git|\.hg|\.svn|node_modules|bower_components|vendor|dist|build|target|coverage|out|\.next|\.cache|\.turbo|\.venv|venv|__pycache__|\.terraform|\.build|\.gradle|Pods|DerivedData|\.DS_Store)$/i;
const sensitive = /^(?:\.env(?:\.|$)|\.ssh$|\.aws$|\.gnupg$|\.kube$|\.docker$)|(?:^|[_.-])(?:secrets?|credentials?|passwords?|private[_-]?keys?|api[_-]?keys?|id_rsa|id_ed25519|service[_-]?account)(?:$|[_.-])/i;
export function safePath(filePath) {
    return typeof filePath === 'string' && !/[\x00-\x1f\\]/.test(filePath) &&
        !filePath.split('/').some(p => !p || p === '.' || p === '..' || excluded.test(p) || sensitive.test(p));
}
const classes = [
    ['edit', /edit|patch|replace/], ['write', /write|create/],
    ['read', /read|view|cat/], ['search', /grep|glob|search|find/],
    ['command', /bash|shell|exec|cmd|run|command/], ['agent', /task|agent/],
];
function scopedPath(root, value) {
    if (typeof value !== 'string' || !value || value.length > 2048 ||
        /[\x00-\x1f\\|<>?*;`$"]/.test(value) || value.includes('://') ||
        value.split('/').includes('..'))
        return;
    let rel = relative(root, resolve(root, value));
    if (isAbsolute(value) && (rel === '..' || rel.startsWith('../'))) {
        rel = relative(realpathSync(root), value);
    }
    if (!rel)
        return '.';
    if (isAbsolute(rel) || !safePath(rel))
        return;
    let current = root;
    for (const component of rel.split('/')) {
        current = join(current, component);
        try {
            const info = lstatSync(current, { throwIfNoEntry: false });
            if (!info)
                break;
            if (info.isSymbolicLink())
                return;
        }
        catch {
            return;
        }
    }
    return rel;
}
export function normalizeActivity(event, root, direct = false) {
    if (!event || typeof event !== 'object' || Array.isArray(event))
        return;
    let kind, targetPath;
    if (direct || event.action !== undefined) {
        if (!['write', 'read', 'search', 'command'].includes(event.action))
            return;
        kind = event.action;
        if (kind === 'write' && event.kind === 'edit')
            kind = 'edit';
        if (kind === 'command' && event.kind === 'agent')
            kind = 'agent';
        targetPath = event.path;
    }
    else {
        const tool = event.params ?? event.item ?? event.function ?? event;
        const name = tool.tool_name ?? tool.tool ?? tool.name;
        if (typeof name !== 'string')
            return;
        kind = classes.find(([, pattern]) => pattern.test(name.toLowerCase()))?.[0];
        if (!kind)
            return;
        let input = tool.tool_input ?? tool.input ?? tool.arguments ?? tool.args ?? {};
        if (typeof input === 'string') {
            try {
                input = JSON.parse(input);
            }
            catch {
                input = {};
            }
        }
        const cwd = tool.cwd ?? event.cwd ?? '.';
        if (typeof cwd !== 'string' || cwd.includes('://') || cwd.split('/').includes('..'))
            return;
        const target = input?.file_path ?? input?.path ?? input?.Path ?? input?.filePath ?? input?.TargetFile ?? input?.AbsolutePath ?? input?.directory ??
            input?.workdir ?? input?.cwd ?? tool.file_path ?? tool.path;
        if (target == null) {
            if (kind === 'read' || kind === 'write' || kind === 'edit')
                return;
            targetPath = cwd;
        }
        else {
            if (typeof target !== 'string' || !target || target.includes('://') || target.split('/').includes('..'))
                return;
            targetPath = isAbsolute(target) ? target : resolve(root, cwd, target);
        }
    }
    const local = scopedPath(root, targetPath);
    if (!local)
        return;
    if (kind === 'edit')
        return { action: 'write', path: local, kind };
    if (kind === 'agent')
        return { action: 'command', path: local, kind };
    return { action: kind, path: local };
}
const MAX_LINE = 262144;
export function createActivityParser(root) {
    const seen = new Map(), blocks = new Map();
    function parse(event) {
        if (!event || typeof event !== 'object' || Array.isArray(event))
            return [];
        const events = [];
        function emit(tool, id) {
            const payload = normalizeActivity(tool, root);
            if (!payload)
                return;
            if (typeof id === 'string' && id.length > 0 && id.length <= 256) {
                const key = JSON.stringify([id, payload.kind || payload.action, payload.path]);
                if (seen.has(key))
                    return;
                if (seen.size >= 2048)
                    seen.delete(seen.keys().next().value);
                seen.set(key, true);
            }
            events.push(payload);
        }
        function claude(block) {
            if (block?.type === 'tool_use' || block?.type === 'server_tool_use') {
                emit({ name: block.name, input: block.input, cwd: event.cwd }, block.id);
            }
        }
        if (event.type === 'thread.started' || (event.type === 'system' && event.subtype === 'init')) {
            seen.clear();
            blocks.clear();
        }
        else if (event.type === 'assistant') {
            const content = event.message?.content;
            if (Array.isArray(content))
                content.forEach(claude);
        }
        else if (event.type === 'stream_event') {
            const part = event.event;
            const index = part?.index;
            if (part?.type === 'message_start' || part?.type === 'message_stop')
                blocks.clear();
            if (!Number.isSafeInteger(index) || index < 0)
                return events;
            if (part.type === 'content_block_start') {
                blocks.delete(index);
                const block = part.content_block;
                if (blocks.size < 8 && (block?.type === 'tool_use' || block?.type === 'server_tool_use')) {
                    blocks.set(index, { block, text: '' });
                }
            }
            else if (blocks.has(index)) {
                const state = blocks.get(index);
                if (part.type === 'content_block_delta' && part.delta?.type === 'input_json_delta') {
                    const fragment = part.delta.partial_json;
                    if (typeof fragment !== 'string' || state.text.length + fragment.length > MAX_LINE)
                        blocks.delete(index);
                    else
                        state.text += fragment;
                }
                else if (part.type === 'content_block_stop') {
                    blocks.delete(index);
                    if (state.text) {
                        try {
                            claude({ ...state.block, input: JSON.parse(state.text) });
                        }
                        catch { }
                    }
                    else
                        claude(state.block);
                }
            }
        }
        else if (['item.started', 'item.updated', 'item.completed'].includes(event.type)) {
            const item = event.item;
            if (!item || item.status === 'failed')
                return events;
            const cwd = item.cwd ?? event.cwd;
            if (item.type === 'file_change' && Array.isArray(item.changes)) {
                for (const change of item.changes) {
                    if (!change || typeof change.path !== 'string')
                        continue;
                    const name = ['add', 'create'].includes(change.kind) ? 'Write' : 'Edit';
                    emit({ name, path: change.path, cwd }, item.id);
                }
            }
            else if (item.type === 'command_execution') {
                const parsed = item.parsed_command ?? item.parsedCommand;
                let structured = false;
                if (Array.isArray(parsed)) {
                    for (const op of parsed) {
                        if (!['read', 'search', 'list_files'].includes(op?.type))
                            continue;
                        structured = true;
                        emit({ name: op.type === 'read' ? 'Read' : 'Search', path: op.path, cwd }, item.id);
                    }
                }
                if (!structured)
                    emit({ name: 'Command', cwd }, item.id);
            }
            else if (item.type === 'mcp_tool_call' || item.type === 'dynamic_tool_call') {
                emit({ name: item.tool ?? item.name, arguments: item.arguments, cwd }, item.id);
            }
            else if (item.type === 'collab_tool_call')
                emit({ name: 'Agent', cwd }, item.id);
            else if (item.type === 'web_search')
                emit({ name: 'Search', cwd }, item.id);
            else if (item.type === 'function_call')
                emit({ ...item, cwd }, item.call_id ?? item.id);
        }
        else if (event.type === 'tool_use' || event.type === 'server_tool_use') {
            claude(event);
        }
        else if (event.type === 'function_call' || event.type === 'response.output_item.done') {
            const tool = event.item ?? event;
            if (tool.type === 'function_call')
                emit(tool, tool.call_id ?? tool.id);
        }
        else if (event.action !== undefined || event.tool_name || event.method === 'tools/call' || !event.type) {
            emit(event, event.tool_use_id ?? event.call_id);
        }
        return events;
    }
    return parse;
}
function post(event, port, signal) {
    const body = JSON.stringify(event);
    return new Promise((resolvePromise, reject) => {
        const req = request({
            hostname: '127.0.0.1', port, path: '/api/activity', method: 'POST', agent: false,
            headers: { 'X-VibeMap-Event': '1', 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
            signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
        }, res => {
            res.resume();
            resolvePromise(res.statusCode === 200);
        });
        req.on('error', reject);
        req.end(body);
    });
}
async function relay(root, port, args) {
    if (!statSync(root).isDirectory() || !Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('invalid arguments');
    }
    const parse = createActivityParser(root), decoder = new StringDecoder('utf8');
    const stop = new AbortController();
    let sent = 0, skipped = 0, failed = 0, line = '', overflow = false, pending = 0;
    let queue = Promise.resolve();
    function enqueue(event) {
        if (pending >= 256) {
            failed++;
            return;
        }
        pending++;
        queue = queue.then(async () => {
            try {
                if (!stop.signal.aborted && await post(event, port, stop.signal)) {
                    sent++;
                    return;
                }
            }
            catch { }
            finally {
                pending--;
            }
            failed++;
        });
    }
    function flush() {
        const data = line;
        line = '';
        if (overflow) {
            overflow = false;
            skipped++;
            return;
        }
        if (!data.trim())
            return;
        let events;
        try {
            events = parse(JSON.parse(data));
        }
        catch { }
        if (!events?.length) {
            skipped++;
            return;
        }
        events.forEach(enqueue);
    }
    let child;
    let exit;
    let outputFailed = false;
    const handlers = new Map();
    function closeOutput() {
        outputFailed = true;
        if (child?.exitCode === null && !child.signalCode)
            child.kill('SIGTERM');
    }
    if (args.length) {
        child = spawn(args[0], args.slice(1), { cwd: root, shell: false, stdio: ['inherit', 'pipe', 'inherit'] });
        process.stdout.on('error', closeOutput);
        exit = new Promise(resolveExit => {
            child.once('error', () => resolveExit(127));
            child.once('close', (code, signal) => resolveExit(code ?? 128 + ((signal && constants.signals[signal]) || 0)));
        });
        for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
            const forward = () => { if (child?.exitCode === null && !child.signalCode)
                child.kill(signal); };
            process.on(signal, forward);
            handlers.set(signal, forward);
        }
    }
    try {
        for await (const bytes of (child?.stdout ?? process.stdin)) {
            if (child) {
                if (outputFailed)
                    break;
                if (!process.stdout.write(bytes)) {
                    try {
                        await once(process.stdout, 'drain');
                    }
                    catch {
                        break;
                    }
                }
            }
            const parts = decoder.write(bytes).split('\n');
            for (const [i, part] of parts.entries()) {
                if (i)
                    flush();
                if (!child && pending >= 128)
                    await queue;
                if (line.length + part.length > MAX_LINE)
                    overflow = true;
                if (!overflow)
                    line += part;
            }
        }
        if (!outputFailed) {
            line += decoder.end();
            flush();
        }
        if (child && exit)
            process.exitCode = await exit;
        const timer = child && setTimeout(() => stop.abort(), 1500);
        await queue;
        if (timer)
            clearTimeout(timer);
    }
    finally {
        for (const [signal, handler] of handlers)
            process.off(signal, handler);
        if (child?.exitCode === null && !child.signalCode)
            child.kill('SIGTERM');
    }
    if (child) {
        if (process.exitCode === 127)
            console.error('子命令不存在或返回了 127，请检查命令路径。');
        if (failed)
            console.error('地图未收到 %d 条活动，子命令退出状态已保留。', failed);
    }
    else {
        console.error('已发送 %d，跳过 %d，失败 %d', sent, skipped, failed);
        if (failed)
            process.exitCode = 1;
    }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        const args = process.argv.slice(2);
        const root = args[0] !== '--' && args.length ? args.shift() : process.cwd();
        if (args.length && (args.shift() !== '--' || !args[0]))
            throw new Error('invalid command');
        await relay(resolve(root), Number(process.env.PORT || 4174), args);
    }
    catch {
        console.error('请检查目录、端口和命令。用法为 PORT=4174 node src/server/activity.ts <地图根目录> [-- 程序 参数...]');
        process.exitCode = 1;
    }
}
