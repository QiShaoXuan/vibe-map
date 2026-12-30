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
if (!isMainThread) {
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
else if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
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
    worker.on('exit', () => {
        dead = true;
        for (const j of jobs.values())
            j.reject(Error('分析进程已退出'));
        jobs.clear();
    });
    function rpc(op, rev, path) {
        if (dead || jobs.size >= 12)
            throw Error('分析暂不可用');
        return new Promise((resolveJob, rejectJob) => {
            const id = ++counter;
            jobs.set(id, { resolve: resolveJob, reject: rejectJob });
            worker.postMessage({ id, op, rev, path });
        });
    }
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
    const sessionWatcher = process.env.VIBEMAP_NO_SESSION_WATCH === '1'
        ? null
        : createSessionWatcher(root, evt => send(evt));
    const distBase = resolve(dirname(fileURLToPath(import.meta.url)), '../../dist/public');
    const exportDir = resolve(process.env.VIBEMAP_EXPORT_DIR || join(homedir(), 'Downloads', 'vibemap-exports'));
    const token = randomUUID();
    const server = createServer(async (req, res) => {
        const addr = server.address();
        const host = '127.0.0.1:' + addr.port;
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
        function json(o, status = 200) {
            res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(o));
        }
        const reqUrl = req.url || '/';
        const navigation = req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate' && reqUrl.split('?')[0] === '/';
        if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host) ||
            (!navigation && ['cross-site', 'same-site'].includes(String(req.headers['sec-fetch-site'] || '')))) {
            return json({ error: '仅限本地访问' }, 403);
        }
        try {
            const url = new URL(reqUrl, 'http://' + host);
            const rev = url.searchParams.get('rev') || 'live', path = url.searchParams.get('path') || undefined;
            const key = url.pathname.slice(1) || 'ui/index.html';
            if (req.method === 'POST' && key === 'api/activity') {
                if (req.headers['x-vibemap-event'] !== '1' || req.headers['content-type'] !== 'application/json')
                    return json({}, 403);
                const chunks = [];
                let size = 0;
                for await (const buf of req) {
                    size += buf.length;
                    if (size > 8192)
                        return json({}, 413);
                    chunks.push(buf);
                }
                let evt;
                try {
                    evt = normalizeActivity(JSON.parse(Buffer.concat(chunks).toString()), requested, true);
                }
                catch { }
                if (!evt)
                    return json({}, 400);
                send(evt);
                return json({ ok: true });
            }
            // 独立双文件直接落盘接口：同时写入 <prefix>-A1.svg 与 <prefix>-A1.pdf（对应原版 export_a1_plates）。
            if (req.method === 'POST' && key === 'api/export-plates') {
                if (req.headers['x-vibemap'] !== 'local' || !String(req.headers['content-type'] || '').startsWith('application/json')) {
                    return json({ error: '禁止访问' }, 403);
                }
                const chunks = [];
                let size = 0;
                for await (const buf of req) {
                    size += buf.length;
                    if (size > 24 * 1024 * 1024)
                        return json({ error: '图纸体积过大' }, 413);
                    chunks.push(buf);
                }
                const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                const prefix = String(body?.prefix || 'vibemap').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^\.+/, '') || 'vibemap';
                if (typeof body?.svg !== 'string' || typeof body?.pdfBase64 !== 'string') {
                    return json({ error: '缺少 SVG 或 PDF 数据' }, 400);
                }
                const pdfBuf = Buffer.from(body.pdfBase64, 'base64');
                if (!pdfBuf.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
                    return json({ error: '无效的 PDF 数据' }, 400);
                }
                await mkdir(exportDir, { recursive: true });
                const svgPath = join(exportDir, prefix + '-A1.svg');
                const pdfPath = join(exportDir, prefix + '-A1.pdf');
                await writeFile(svgPath, body.svg, 'utf8');
                await writeFile(pdfPath, pdfBuf);
                return json({ ok: true, dir: exportDir, files: [svgPath, pdfPath] });
            }
            if (req.method !== 'GET')
                return json({}, 405);
            if (key === 'api/events') {
                res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
                res.write('data: ' + JSON.stringify({ action: 'ready', token, watching: !!watcher }) + '\n\n');
                clients.add(res);
                res.on('close', () => clients.delete(res));
                return;
            }
            if (key.startsWith('api/') && req.headers['x-vibemap'] !== 'local')
                return json({}, 403);
            if (key === 'api/history') {
                const name = basename(root);
                const label = /^(src|lib|app|source|packages)$/i.test(name) ? basename(dirname(root)) + '/' + name : name;
                const history = await rpc('history');
                return json({ name, label, history, total: history.reduce((sum, frame) => sum + (frame.count || 1), 0) });
            }
            if (key === 'api/snapshot')
                return json(await rpc('snapshot', rev));
            if (key === 'api/file')
                return json(await rpc('read', rev, path));
            // 静态资源支持模块化子目录（ui / render / city / scoring / shared），根路径重定向至 ui/。
            const normalized = key.includes('/') ? key : 'ui/' + key;
            if (!/^(?:ui|render|city|scoring|shared)\/[a-z0-9-]+\.(html|css|js)$/.test(normalized)) {
                return json({}, 404);
            }
            const ext = normalized.split('.').at(-1);
            const bytes = await readFile(join(distBase, normalized));
            res.writeHead(200, { 'Content-Type': MIME[ext] + '; charset=utf-8' });
            res.end(bytes);
        }
        catch (e) {
            json({ error: String(e.message).slice(0, 220) }, 400);
        }
    });
    server.on('close', () => {
        watcher?.close();
        sessionWatcher?.close();
    });
    server.listen(Number(process.env.PORT || 4174), '127.0.0.1', () => {
        const port = server.address().port;
        console.log('VibeMap  http://127.0.0.1:' + port + '  ' + root);
    });
}
