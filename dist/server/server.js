// 本地只读 HTTP + SSE 服务：
// - Worker 线程隔离运行代码仓库分析与磁盘增量缓存
// - 提供 /api/history、/api/snapshot、/api/file、/api/events、POST /api/activity
// - 提供 POST /api/export-plates，将独立 A1 SVG 与 PDF 双文件直接安全落盘到本机目录
import { createServer } from 'node:http';
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { normalizeActivity, safePath } from "./activity.js";
import { createSessionWatcher } from "./session-watcher.js";
const MIME = {
    html: 'text/html',
    css: 'text/css',
    js: 'text/javascript',
};
function sendJson(res, payload, status = 200) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
}
async function readLimitedBody(req, maxBytes) {
    const chunks = [];
    let size = 0;
    for await (const buf of req) {
        size += buf.length;
        if (size > maxBytes)
            return null;
        chunks.push(buf);
    }
    return Buffer.concat(chunks);
}
async function handleActivityPost(req, res, env) {
    if (req.headers['x-vibemap-event'] !== '1' || req.headers['content-type'] !== 'application/json') {
        return sendJson(res, {}, 403);
    }
    const raw = await readLimitedBody(req, 8192);
    if (!raw)
        return sendJson(res, {}, 413);
    let evt;
    try {
        evt = normalizeActivity(JSON.parse(raw.toString()), env.requested, true);
    }
    catch { }
    if (!evt)
        return sendJson(res, {}, 400);
    env.send(evt);
    return sendJson(res, { ok: true });
}
async function handleExportPlates(req, res, env) {
    if (req.headers['x-vibemap'] !== 'local' || !String(req.headers['content-type'] || '').startsWith('application/json')) {
        return sendJson(res, { error: '禁止访问' }, 403);
    }
    const raw = await readLimitedBody(req, 24 * 1024 * 1024);
    if (!raw)
        return sendJson(res, { error: '图纸体积过大' }, 413);
    const body = JSON.parse(raw.toString('utf8'));
    const prefix = String(body?.prefix || 'vibemap').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^\.+/, '') || 'vibemap';
    if (typeof body?.svg !== 'string' || typeof body?.pdfBase64 !== 'string') {
        return sendJson(res, { error: '缺少 SVG 或 PDF 数据' }, 400);
    }
    const pdfBuf = Buffer.from(body.pdfBase64, 'base64');
    if (!pdfBuf.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
        return sendJson(res, { error: '无效的 PDF 数据' }, 400);
    }
    await mkdir(env.exportDir, { recursive: true });
    const svgPath = join(env.exportDir, prefix + '-A1.svg');
    const pdfPath = join(env.exportDir, prefix + '-A1.pdf');
    await writeFile(svgPath, body.svg, 'utf8');
    await writeFile(pdfPath, pdfBuf);
    return sendJson(res, { ok: true, dir: env.exportDir, files: [svgPath, pdfPath] });
}
async function handleApiGet(key, rev, path, res, env) {
    if (key === 'api/history') {
        const name = basename(env.root);
        const label = /^(src|lib|app|source|packages)$/i.test(name) ? basename(dirname(env.root)) + '/' + name : name;
        const history = await env.rpc('history');
        return sendJson(res, { name, label, history, total: history.reduce((sum, frame) => sum + (frame.count || 1), 0) });
    }
    if (key === 'api/snapshot')
        return sendJson(res, await env.rpc('snapshot', rev));
    if (key === 'api/file')
        return sendJson(res, await env.rpc('read', rev, path));
    return sendJson(res, {}, 404);
}
async function handleStaticAsset(key, res, env) {
    const normalized = key.includes('/') ? key : 'ui/' + key;
    if (!/^(?:ui|render|city|scoring|shared)\/[a-z0-9-]+\.(html|css|js)$/.test(normalized)) {
        return sendJson(res, {}, 404);
    }
    const ext = normalized.split('.').at(-1);
    const bytes = await readFile(join(env.distBase, normalized));
    res.writeHead(200, { 'Content-Type': MIME[ext] + '; charset=utf-8' });
    res.end(bytes);
}
async function handleRequest(req, res, host, env) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    const reqUrl = req.url || '/';
    const navigation = req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate' && reqUrl.split('?')[0] === '/';
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host) ||
        (!navigation && ['cross-site', 'same-site'].includes(String(req.headers['sec-fetch-site'] || '')))) {
        return sendJson(res, { error: '仅限本地访问' }, 403);
    }
    try {
        const url = new URL(reqUrl, 'http://' + host);
        const rev = url.searchParams.get('rev') || 'live', path = url.searchParams.get('path') || undefined;
        const key = url.pathname.slice(1) || 'ui/index.html';
        if (req.method === 'POST' && key === 'api/activity')
            return await handleActivityPost(req, res, env);
        if (req.method === 'POST' && key === 'api/export-plates')
            return await handleExportPlates(req, res, env);
        if (req.method !== 'GET')
            return sendJson(res, {}, 405);
        if (key === 'api/events') {
            res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
            res.write('data: ' + JSON.stringify({ action: 'ready', token: env.token, watching: env.hasWatcher() }) + '\n\n');
            env.clients.add(res);
            res.on('close', () => env.clients.delete(res));
            return;
        }
        if (key.startsWith('api/')) {
            if (req.headers['x-vibemap'] !== 'local')
                return sendJson(res, {}, 403);
            return await handleApiGet(key, rev, path, res, env);
        }
        await handleStaticAsset(key, res, env);
    }
    catch (e) {
        sendJson(res, { error: String(e.message).slice(0, 220) }, 400);
    }
}
async function runWorkerThread() {
    const { createRepository } = await import("../analysis/repository.js");
    const repo = createRepository(workerData);
    parentPort.on('message', async ({ id, op, rev, path }) => {
        try {
            const value = op === 'history' ? await repo.history()
                : op === 'snapshot' ? await repo.snapshot(rev)
                    : await repo.read(rev, path);
            parentPort.postMessage({ id, value });
        }
        catch (e) {
            parentPort.postMessage({ id, error: e.message });
        }
    });
}
async function startServer() {
    const requested = resolve(process.argv[2] || process.cwd());
    const root = await realpath(requested);
    if (!(await stat(root)).isDirectory())
        throw Error('需要目录');
    const worker = new Worker(new URL(import.meta.url), { workerData: root });
    const jobs = new Map();
    const clients = new Set();
    let counter = 0, timer, dead = false;
    worker.on('message', ({ id, value, error }) => {
        const task = jobs.get(id);
        if (task)
            error ? task.reject(Error(error)) : task.resolve(value);
        jobs.delete(id);
    });
    worker.on('error', e => console.error(e));
    worker.on('exit', () => { dead = true; for (const j of jobs.values())
        j.reject(Error('分析进程已退出')); jobs.clear(); });
    const rpc = (op, rev, path) => {
        if (dead || jobs.size >= 12)
            throw Error('分析暂不可用');
        return new Promise((resolveJob, rejectJob) => {
            const id = ++counter;
            jobs.set(id, { resolve: resolveJob, reject: rejectJob });
            worker.postMessage({ id, op, rev, path });
        });
    };
    const send = (event) => {
        const payload = 'data: ' + JSON.stringify(event) + '\n\n';
        for (const stream of clients)
            stream.write(payload);
    };
    let watcher;
    try {
        watcher = watch(root, { recursive: true }, (_, p) => {
            let changed = p ?? undefined;
            if (changed && !safePath(changed)) {
                if (!/^\.git\/(HEAD|refs\/heads\/)/.test(changed))
                    return;
                changed = undefined;
            }
            clearTimeout(timer);
            timer = setTimeout(() => send({ action: 'change', path: changed }), 420);
        });
        watcher.on('error', () => send({ action: 'watch-error' }));
    }
    catch {
        console.warn('目录监听不可用，可手动刷新');
    }
    const sessionWatcher = process.env.VIBEMAP_NO_SESSION_WATCH === '1' ? null : createSessionWatcher(root, evt => send(evt));
    const env = {
        requested, root, clients, send, rpc,
        distBase: resolve(dirname(fileURLToPath(import.meta.url)), '../../dist/public'),
        exportDir: resolve(process.env.VIBEMAP_EXPORT_DIR || join(homedir(), 'Downloads', 'vibemap-exports')),
        token: randomUUID(),
        hasWatcher: () => !!watcher,
    };
    const server = createServer((req, res) => {
        const addr = server.address();
        return handleRequest(req, res, '127.0.0.1:' + addr.port, env);
    });
    server.on('close', () => { watcher?.close(); sessionWatcher?.close(); });
    server.listen(Number(process.env.PORT || 4174), '127.0.0.1', () => {
        const port = server.address().port;
        console.log('VibeMap  http://127.0.0.1:' + port + '  ' + root);
    });
}
if (!isMainThread) {
    await runWorkerThread();
}
else if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    await startServer();
}
