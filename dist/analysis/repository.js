// 仓库快照、Git 历史压缩与增量磁盘缓存协调器。
// 只读访问目标仓库，结合 FileStamp + 持久化磁盘缓存（disk-cache.ts）实现重启秒开与增量刷新。
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync, statSync, } from 'node:fs';
import { join } from 'node:path';
import { analyze, createBudget, resolveImports, supported } from "./analyzer.js";
import { PersistentAnalysisCache } from "./disk-cache.js";
import { safePath } from "../server/activity.js";
const MAX_BYTES = 1024 * 1024;
const MAX_FILES = 12000;
const HISTORY_LIMIT = 4000, FRAME_LIMIT = 240;
const privateKey = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/;
function allowed(filePath) {
    return safePath(filePath) && !/\.(?:generated|min|bundle)\.[^.]+$/i.test(filePath) && supported(filePath);
}
function denied() { throw new Error('文件不可访问或未纳入分析'); }
function localStat(root, filePath) {
    if (!allowed(filePath))
        denied();
    let full = root;
    let info;
    for (const component of filePath.split('/')) {
        full = join(full, component);
        info = lstatSync(full);
        if (info.isSymbolicLink())
            denied();
    }
    if (realpathSync(full) !== full || !info.isFile() || info.size > MAX_BYTES)
        denied();
    return { full, mtimeMs: info.mtimeMs, size: info.size, ino: info.ino };
}
function localFile(root, filePath) {
    const { full } = localStat(root, filePath);
    const fd = openSync(full, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
        const info = fstatSync(fd);
        if (!info.isFile() || info.size > MAX_BYTES)
            denied();
        return readFileSync(fd);
    }
    finally {
        closeSync(fd);
    }
}
function* walk(root, prefix = '') {
    for (const item of readdirSync(join(root, prefix), { withFileTypes: true })) {
        if (!safePath(item.name))
            continue;
        const filePath = prefix + item.name;
        if (item.isDirectory())
            yield* walk(root, filePath + '/');
        else if (item.isFile())
            yield filePath;
    }
}
function source(bytes) {
    if (bytes.length > MAX_BYTES || bytes.includes(0))
        return null;
    const text = bytes.toString('utf8');
    if (privateKey.test(text))
        return null;
    return text;
}
function blobHash(data, original) {
    return createHash(original?.length === 64 ? 'sha256' : 'sha1')
        .update('blob ' + data.length + '\0').update(data).digest('hex');
}
function timeline(raw) {
    const frames = [], total = raw.length, n = Math.min(total, FRAME_LIMIT);
    for (const [i, item] of raw.entries()) {
        const index = total === n ? i : i === 0 ? 0 : i === total - 1 ? n - 1 :
            1 + Math.floor((i - 1) * (n - 2) / (total - 2));
        const { changes, renames, parent, ...meta } = item;
        if (!frames[index]) {
            frames.push({ count: 0, parent, statuses: new Map(), positions: new Map(), batches: [], origins: new Map() });
        }
        const frame = frames[index];
        Object.assign(frame, meta);
        frame.count++;
        const batch = [];
        frame.batches.push(batch);
        const moved = renames.map(({ from, to }) => [to, frame.origins.get(from) ?? from]);
        for (const [filePath, op] of changes) {
            if (!meta.merge) {
                if (!frame.positions.has(filePath))
                    frame.positions.set(filePath, frame.positions.size);
                batch.push(frame.positions.get(filePath));
            }
            if (op !== 'M')
                frame.origins.delete(filePath);
            const prior = frame.statuses.get(filePath);
            if (prior === 'A' && op === 'D')
                frame.statuses.delete(filePath);
            else
                frame.statuses.set(filePath, prior === 'A' ? 'A' : prior === 'D' && op === 'A' ? 'M' : op);
        }
        for (const [to, from] of moved)
            frame.origins.set(to, from);
    }
    const touches = new Map(), revisions = new Map(), commits = [];
    for (const [index, frame] of frames.entries()) {
        const { statuses, parent, positions, batches, origins, ...meta } = frame;
        const paths = [...positions.keys()];
        const stats = { added: 0, modified: 0, deleted: 0, renamed: 0 };
        for (const op of statuses.values())
            stats[op === 'A' ? 'added' : op === 'D' ? 'deleted' : 'modified']++;
        const renames = [], sources = new Set();
        for (const [to, from] of origins) {
            if (statuses.get(from) === 'D' && statuses.get(to) === 'A' && !sources.has(from)) {
                sources.add(from);
                renames.push({ from, to });
                stats.renamed++;
                stats.added--;
                stats.deleted--;
            }
        }
        for (const filePath of paths) {
            if (!touches.has(filePath))
                touches.set(filePath, []);
            touches.get(filePath).push(index);
        }
        commits.push({
            ...meta, paths, stats, renames,
            ...(frame.count > 1 ? { batches } : {}),
        });
        revisions.set(frame.rev, { index, statuses, parent, renames });
    }
    function growth(rev, filePath) {
        const times = touches.get(filePath);
        if (rev === 'live' || !times?.length)
            return 1;
        const index = revisions.get(rev).index;
        if (index < times[0])
            return 1;
        const progress = times.length < 2 ? Math.min(1, (index - times[0]) / 2) :
            times.findLastIndex(i => i <= index) / (times.length - 1);
        return 0.45 + 0.55 * progress;
    }
    return { revisions, commits, growth };
}
function batch(git, entries, consume) {
    let block = [], size = 0;
    function flush() {
        if (!block.length)
            return;
        const data = git(['cat-file', '--batch'], block.map(x => x.hash + '\n').join(''));
        let offset = 0;
        for (const entry of block) {
            const newline = data.indexOf(10, offset);
            const header = data.toString('ascii', offset, newline);
            if (header !== entry.hash + ' blob ' + entry.size)
                throw new Error('Git 对象读取失败');
            const end = newline + 1 + entry.size;
            consume(entry, data.subarray(newline + 1, end));
            offset = end + 1;
        }
        block = [];
        size = 0;
    }
    for (const entry of entries) {
        if (size + entry.size > 8 * MAX_BYTES || block.length >= 1000)
            flush();
        size += entry.size;
        block.push(entry);
    }
    flush();
}
export function createRepository(directory, options = {}) {
    const root = realpathSync(directory);
    if (!statSync(root).isDirectory())
        throw new Error('需要选择目录');
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
    Object.assign(env, {
        GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1',
        GIT_NO_REPLACE_OBJECTS: '1', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: '',
    });
    function git(args, input) {
        return execFileSync('git', ['--no-pager', '--literal-pathspecs', '-c', 'core.fsmonitor=false', ...args], {
            cwd: root, env, input, maxBuffer: 64 * MAX_BYTES, timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'],
        });
    }
    function query(...args) {
        try {
            return git(args).toString().trim();
        }
        catch {
            return '';
        }
    }
    const tracked = query('rev-parse', '--is-inside-work-tree') === 'true';
    const head = () => (tracked ? query('rev-parse', '--verify', 'HEAD') : '');
    const subdir = tracked ? query('rev-parse', '--show-prefix') : '';
    let lastHead;
    let { revisions, commits, growth } = timeline([]);
    function history() {
        const current = head();
        if (current === lastHead)
            return commits;
        const records = current ? git(['log', '-' + HISTORY_LIMIT, '--date-order', '--diff-merges=first-parent',
            '--no-color', '--no-show-signature', '--no-ext-diff', '--no-textconv',
            '--find-renames=50%', '-l500', '--relative', '--raw', '--abbrev=10',
            '--format=%x00%H%x00%aI%x00%an%x00%s%x00%P%x00%h',
            '-z', ...(subdir ? ['--full-history', current, '--', '.'] : [current])]).toString().split('\0') : [];
        const raw = [];
        for (let i = 0; i < records.length - 1;) {
            if (records[i++] !== '')
                throw new Error('无法解析 Git 历史');
            const rev = records[i++], date = records[i++], author = records[i++], subject = records[i++];
            const parents = records[i++].split(' '), short = records[i++];
            const changes = new Map(), renames = [];
            while (records[i]) {
                const fields = records[i++].trim().split(' ');
                const op = fields.at(-1)[0], from = records[i++];
                const to = op === 'R' || op === 'C' ? records[i++] : from;
                const before = fields[0].startsWith(':100') && allowed(from) && op !== 'C';
                const after = fields[1].startsWith('100') && allowed(to);
                if (before && (from !== to || !after))
                    changes.set(from, 'D');
                if (after)
                    changes.set(to, before && from === to ? 'M' : 'A');
                if (before && after && op === 'R')
                    renames.push({ from, to });
            }
            raw.push({ rev, short, date, author, subject, changes, renames, merge: parents.length > 1, parent: parents[0] });
        }
        ;
        ({ revisions, commits, growth } = timeline(raw.reverse()));
        lastHead = current;
        return commits;
    }
    function tree(rev) {
        const items = new Map();
        if (!rev)
            return items;
        const list = git(['ls-tree', '-r', '-l', '-z', rev, '--', '.']).toString().split('\0');
        for (const line of list) {
            const match = /^100[0-7]{3} blob ([0-9a-f]+) +([0-9]+)\t(.+)$/.exec(line);
            if (!match || !allowed(match[3]))
                continue;
            const [, hash, size, filePath] = match;
            items.set(filePath, { path: filePath, hash, size: Number(size) });
        }
        return items;
    }
    // 内存分析缓存 + FileStamp 时间戳缓存 + 磁盘持久化缓存（重启冷启动直接复用）。
    const cache = new Map();
    const statCache = new Map();
    const diskCache = new PersistentAnalysisCache(root, options.cacheDir);
    diskCache.load(statCache, cache);
    let selected = new Map(), selection;
    function snapshot(rev = 'live') {
        if (rev !== 'live') {
            if (lastHead === undefined)
                history();
            if (!revisions.has(rev))
                throw new Error('无效的提交');
        }
        const entries = new Map(), results = new Map();
        const budget = createBudget();
        let skipped = 0;
        function add(entry, bytes) {
            const { path: filePath, hash } = entry;
            const key = hash + ':' + filePath;
            let result = cache.get(key);
            if (!result) {
                if (!bytes)
                    return false;
                const text = source(bytes);
                if (text === null) {
                    skipped++;
                    return true;
                }
                try {
                    result = analyze(filePath, text, budget);
                }
                catch (error) {
                    if (!(error instanceof RangeError || error instanceof SyntaxError))
                        throw error;
                    skipped++;
                    return true;
                }
                if (cache.size >= MAX_FILES * 2)
                    cache.delete(cache.keys().next().value);
                cache.set(key, result);
                diskCache.markDirty();
            }
            entries.set(filePath, entry);
            results.set(filePath, result);
            return true;
        }
        if (rev === 'live') {
            const base = tree(head());
            const paths = tracked ? new Set(git(['ls-files', '--cached', '--others', '--exclude-standard',
                '-z', '--', '.']).toString().split('\0')) : walk(root);
            for (const filePath of paths) {
                if (!allowed(filePath))
                    continue;
                if (entries.size >= MAX_FILES) {
                    skipped++;
                    continue;
                }
                let stamp;
                try {
                    stamp = localStat(root, filePath);
                }
                catch {
                    statCache.delete(filePath);
                    skipped++;
                    continue;
                }
                const original = base.get(filePath)?.hash;
                const prev = statCache.get(filePath);
                if (prev && prev.mtimeMs === stamp.mtimeMs && prev.size === stamp.size && prev.ino === stamp.ino) {
                    if (prev.skipped) {
                        skipped++;
                        continue;
                    }
                    const status = !tracked || original === prev.hash ? '' : original ? 'M' : 'A';
                    if (add({ path: filePath, hash: prev.hash, status, size: prev.size }))
                        continue;
                }
                let data;
                try {
                    data = localFile(root, filePath);
                }
                catch {
                    statCache.delete(filePath);
                    skipped++;
                    continue;
                }
                const hash = blobHash(data, original);
                const status = !tracked || original === hash ? '' : original ? 'M' : 'A';
                const beforeSkipped = skipped;
                add({ path: filePath, hash, status, size: data.length }, data);
                if (statCache.size >= MAX_FILES * 2)
                    statCache.delete(statCache.keys().next().value);
                statCache.set(filePath, {
                    mtimeMs: stamp.mtimeMs, size: stamp.size, ino: stamp.ino, hash, skipped: skipped > beforeSkipped,
                });
                diskCache.markDirty();
            }
        }
        else {
            const pending = [];
            for (const item of tree(rev).values()) {
                if (item.size > MAX_BYTES || entries.size + pending.length >= MAX_FILES) {
                    skipped++;
                    continue;
                }
                item.status = revisions.get(rev).statuses.get(item.path) || '';
                if (!add(item))
                    pending.push(item);
            }
            batch(git, pending, add);
        }
        diskCache.save(statCache, cache);
        const ordered = new Map([...results.keys()].sort().map(p => [p, results.get(p)]));
        const files = Array.from(ordered, ([filePath, result]) => {
            const { language, loc, complexity, mutable, symbols, cognitive, cognitiveTotal, cognitivePeak, abstracts, declarations, leaks, } = result;
            const { size, status } = entries.get(filePath);
            return {
                path: filePath, language, loc, bytes: size, complexity, mutable, symbols, cognitive,
                cognitiveTotal, cognitivePeak, abstracts, declarations, leaks, status, growth: growth(rev, filePath),
            };
        });
        const edges = resolveImports(ordered);
        selected = entries;
        selection = rev;
        return { files, edges, skipped };
    }
    function read(rev, filePath) {
        if (!allowed(filePath))
            denied();
        if (selection !== rev)
            snapshot(rev);
        const live = rev === 'live';
        const entry = selected.get(filePath);
        if (!entry || (!live && !revisions.has(rev)))
            denied();
        const bytes = live ? localFile(root, filePath) : git(['cat-file', 'blob', entry.hash]);
        const text = source(bytes);
        if (text === null)
            denied();
        let diff = '';
        const frame = revisions.get(rev);
        const renamed = frame?.renames.find(x => x.to === filePath && frame.statuses.get(x.from) === 'D');
        const flags = [renamed ? '-M50%' : '--no-renames', '--no-ext-diff', '--no-textconv', '--no-color', '--relative'];
        if (entry.status === 'A' && !renamed) {
            const lines = text ? text.replace(/\n$/, '').split('\n') : [];
            diff = '--- /dev/null\n+++ b/' + filePath + '\n@@ -0,0 +1,' + lines.length + ' @@\n' +
                lines.map(line => '+' + line + '\n').join('');
        }
        else if (entry.status || (live && tracked && blobHash(bytes, entry.hash) !== entry.hash)) {
            const cmd = live ? ['diff', 'HEAD'] : frame?.parent ? ['diff', frame.parent, rev] :
                ['show', '--format=', '--no-show-signature', '--diff-merges=first-parent', rev];
            diff = git([...cmd, ...flags, '--', ...(renamed ? [renamed.from, filePath] : [filePath])]).toString();
            if (privateKey.test(diff))
                diff = '';
        }
        return { text, diff };
    }
    return { history, snapshot, read, cachePath: diskCache.filePath };
}
