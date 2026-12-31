// 仓库快照、Git 历史压缩与增量磁盘缓存协调器。
// 只读访问目标仓库，结合 FileStamp + 持久化磁盘缓存（disk-cache.ts）实现重启秒开与增量刷新。
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync, statSync, } from 'node:fs';
import { join } from 'node:path';
import { analyze, createBudget, resolveImports, supported } from "./analyzer.js";
import { PersistentAnalysisCache } from "./disk-cache.js";
import { safePath } from "../shared/path.js";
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
    let full = root, info;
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
    return privateKey.test(text) ? null : text;
}
function blobHash(data, original) {
    return createHash(original?.length === 64 ? 'sha256' : 'sha1')
        .update('blob ' + data.length + '\0').update(data).digest('hex');
}
function applyCommitChangesToFrame(frame, item, batch) {
    const moved = item.renames.map(({ from, to }) => [to, frame.origins.get(from) ?? from]);
    for (const [filePath, op] of item.changes) {
        if (!item.merge) {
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
function bucketCommits(raw) {
    const frames = [], total = raw.length, n = Math.min(total, FRAME_LIMIT);
    for (const [i, item] of raw.entries()) {
        const index = total === n ? i : i === 0 ? 0 : i === total - 1 ? n - 1 : 1 + Math.floor((i - 1) * (n - 2) / (total - 2));
        const { changes: _c, renames: _r, parent, ...meta } = item;
        if (!frames[index])
            frames.push({ count: 0, parent, statuses: new Map(), positions: new Map(), batches: [], origins: new Map() });
        const frame = frames[index], batch = [];
        Object.assign(frame, meta);
        frame.count++;
        frame.batches.push(batch);
        applyCommitChangesToFrame(frame, item, batch);
    }
    return frames;
}
function summarizeFrame(index, frame, touches) {
    const { statuses, parent, positions, batches, origins, ...meta } = frame;
    const paths = [...positions.keys()];
    const stats = { added: 0, modified: 0, deleted: 0, renamed: 0 };
    for (const op of statuses.values())
        stats[op === 'A' ? 'added' : op === 'D' ? 'deleted' : 'modified']++;
    const renames = [], sources = new Set();
    for (const [to, from] of origins) {
        if (statuses.get(from) !== 'D' || statuses.get(to) !== 'A' || sources.has(from))
            continue;
        sources.add(from);
        renames.push({ from, to });
        stats.renamed++;
        stats.added--;
        stats.deleted--;
    }
    for (const filePath of paths)
        (touches.get(filePath) ?? touches.set(filePath, []).get(filePath)).push(index);
    return {
        commit: { ...meta, paths, stats, renames, ...(frame.count > 1 ? { batches } : {}) },
        revMeta: { index, statuses, parent, renames },
    };
}
function timeline(raw) {
    const frames = bucketCommits(raw);
    const touches = new Map(), revisions = new Map(), commits = [];
    for (const [index, frame] of frames.entries()) {
        const { commit, revMeta } = summarizeFrame(index, frame, touches);
        commits.push(commit);
        revisions.set(frame.rev, revMeta);
    }
    const growth = (rev, filePath) => {
        const times = touches.get(filePath);
        if (rev === 'live' || !times?.length)
            return 1;
        const index = revisions.get(rev).index;
        if (index < times[0])
            return 1;
        const progress = times.length < 2 ? Math.min(1, (index - times[0]) / 2) : times.findLastIndex(i => i <= index) / (times.length - 1);
        return 0.45 + 0.55 * progress;
    };
    return { revisions, commits, growth };
}
function flushCatBatch(git, block, consume) {
    if (!block.length)
        return;
    const data = git(['cat-file', '--batch'], block.map(x => x.hash + '\n').join(''));
    let offset = 0;
    for (const entry of block) {
        const newline = data.indexOf(10, offset);
        if (data.toString('ascii', offset, newline) !== entry.hash + ' blob ' + entry.size)
            throw new Error('Git 对象读取失败');
        const end = newline + 1 + entry.size;
        consume(entry, data.subarray(newline + 1, end));
        offset = end + 1;
    }
}
function batch(git, entries, consume) {
    let block = [], size = 0;
    for (const entry of entries) {
        if (size + entry.size > 8 * MAX_BYTES || block.length >= 1000) {
            flushCatBatch(git, block, consume);
            block = [];
            size = 0;
        }
        size += entry.size;
        block.push(entry);
    }
    flushCatBatch(git, block, consume);
}
function parseGitChangeEntry(records, i, changes, renames) {
    const fields = records[i++].trim().split(' '), op = fields.at(-1)[0], from = records[i++];
    const to = op === 'R' || op === 'C' ? records[i++] : from;
    const before = fields[0].startsWith(':100') && allowed(from) && op !== 'C';
    const after = fields[1].startsWith('100') && allowed(to);
    if (before && (from !== to || !after))
        changes.set(from, 'D');
    if (after)
        changes.set(to, before && from === to ? 'M' : 'A');
    if (before && after && op === 'R')
        renames.push({ from, to });
    return i;
}
function parseGitLogRecords(records) {
    const raw = [];
    for (let i = 0; i < records.length - 1;) {
        if (records[i++] !== '')
            throw new Error('无法解析 Git 历史');
        const rev = records[i++], date = records[i++], author = records[i++], subject = records[i++];
        const parents = records[i++].split(' '), short = records[i++];
        const changes = new Map(), renames = [];
        while (records[i])
            i = parseGitChangeEntry(records, i, changes, renames);
        raw.push({ rev, short, date, author, subject, changes, renames, merge: parents.length > 1, parent: parents[0] });
    }
    return raw;
}
function buildFileDiff(git, rev, filePath, entry, bytes, text, live, tracked, frame) {
    const renamed = frame?.renames.find(x => x.to === filePath && frame.statuses.get(x.from) === 'D');
    const flags = [renamed ? '-M50%' : '--no-renames', '--no-ext-diff', '--no-textconv', '--no-color', '--relative'];
    if (entry.status === 'A' && !renamed) {
        const lines = text ? text.replace(/\n$/, '').split('\n') : [];
        return '--- /dev/null\n+++ b/' + filePath + '\n@@ -0,0 +1,' + lines.length + ' @@\n' + lines.map(l => '+' + l + '\n').join('');
    }
    if (!entry.status && !(live && tracked && blobHash(bytes, entry.hash) !== entry.hash))
        return '';
    const cmd = live ? ['diff', 'HEAD'] : frame?.parent ? ['diff', frame.parent, rev] : ['show', '--format=', '--no-show-signature', '--diff-merges=first-parent', rev];
    const diff = git([...cmd, ...flags, '--', ...(renamed ? [renamed.from, filePath] : [filePath])]).toString();
    return privateKey.test(diff) ? '' : diff;
}
function scanOneLiveFile(root, filePath, tracked, base, statCache, diskCache, add, counter) {
    let stamp;
    try {
        stamp = localStat(root, filePath);
    }
    catch {
        statCache.delete(filePath);
        counter.skipped++;
        return;
    }
    const original = base.get(filePath)?.hash, prev = statCache.get(filePath);
    if (prev && prev.mtimeMs === stamp.mtimeMs && prev.size === stamp.size && prev.ino === stamp.ino) {
        if (prev.skipped) {
            counter.skipped++;
            return;
        }
        const status = !tracked || original === prev.hash ? '' : original ? 'M' : 'A';
        if (add({ path: filePath, hash: prev.hash, status, size: prev.size }))
            return;
    }
    let data;
    try {
        data = localFile(root, filePath);
    }
    catch {
        statCache.delete(filePath);
        counter.skipped++;
        return;
    }
    const hash = blobHash(data, original), status = !tracked || original === hash ? '' : original ? 'M' : 'A';
    const beforeSkipped = counter.skipped;
    add({ path: filePath, hash, status, size: data.length }, data);
    if (statCache.size >= MAX_FILES * 2)
        statCache.delete(statCache.keys().next().value);
    statCache.set(filePath, { mtimeMs: stamp.mtimeMs, size: stamp.size, ino: stamp.ino, hash, skipped: counter.skipped > beforeSkipped });
    diskCache.markDirty();
}
function scanLiveFiles(root, tracked, git, base, statCache, diskCache, entries, add, counter) {
    const paths = tracked ? new Set(git(['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '.']).toString().split('\0')) : walk(root);
    for (const filePath of paths) {
        if (!allowed(filePath))
            continue;
        if (entries.size >= MAX_FILES) {
            counter.skipped++;
            continue;
        }
        scanOneLiveFile(root, filePath, tracked, base, statCache, diskCache, add, counter);
    }
}
function makeSnapshotAdder(cache, diskCache, entries, results, budget, counter) {
    return (entry, bytes) => {
        const key = entry.hash + ':' + entry.path;
        let result = cache.get(key);
        if (!result) {
            if (!bytes)
                return false;
            const text = source(bytes);
            if (text === null) {
                counter.skipped++;
                return true;
            }
            try {
                result = analyze(entry.path, text, budget);
            }
            catch (error) {
                if (!(error instanceof RangeError || error instanceof SyntaxError))
                    throw error;
                counter.skipped++;
                return true;
            }
            if (cache.size >= MAX_FILES * 2)
                cache.delete(cache.keys().next().value);
            cache.set(key, result);
            diskCache.markDirty();
        }
        entries.set(entry.path, entry);
        results.set(entry.path, result);
        return true;
    };
}
function scanCommitEntries(git, items, revMeta, entries, add, counter) {
    const pending = [];
    for (const item of items) {
        if (item.size > MAX_BYTES || entries.size + pending.length >= MAX_FILES) {
            counter.skipped++;
            continue;
        }
        item.status = revMeta.statuses.get(item.path) || '';
        if (!add(item))
            pending.push(item);
    }
    batch(git, pending, add);
}
export function createRepository(directory, options = {}) {
    const root = realpathSync(directory);
    if (!statSync(root).isDirectory())
        throw new Error('需要选择目录');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
    Object.assign(env, { GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: '' });
    const git = (args, input) => execFileSync('git', ['--no-pager', '--literal-pathspecs', '-c', 'core.fsmonitor=false', ...args], {
        cwd: root, env, input, maxBuffer: 64 * MAX_BYTES, timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'],
    });
    const query = (...args) => { try {
        return git(args).toString().trim();
    }
    catch {
        return '';
    } };
    const tracked = query('rev-parse', '--is-inside-work-tree') === 'true';
    const head = () => (tracked ? query('rev-parse', '--verify', 'HEAD') : '');
    const subdir = tracked ? query('rev-parse', '--show-prefix') : '';
    let lastHead, { revisions, commits, growth } = timeline([]);
    const cache = new Map(), statCache = new Map();
    const diskCache = new PersistentAnalysisCache(root, options.cacheDir);
    diskCache.load(statCache, cache);
    let selected = new Map(), selection;
    function tree(rev) {
        const items = new Map();
        if (!rev)
            return items;
        for (const line of git(['ls-tree', '-r', '-l', '-z', rev, '--', '.']).toString().split('\0')) {
            const m = /^100[0-7]{3} blob ([0-9a-f]+) +([0-9]+)\t(.+)$/.exec(line);
            if (m && allowed(m[3]))
                items.set(m[3], { path: m[3], hash: m[1], size: Number(m[2]) });
        }
        return items;
    }
    function history() {
        const current = head();
        if (current === lastHead)
            return commits;
        const records = current ? git(['log', '-' + HISTORY_LIMIT, '--date-order', '--diff-merges=first-parent',
            '--no-color', '--no-show-signature', '--no-ext-diff', '--no-textconv', '--find-renames=50%', '-l500', '--relative', '--raw', '--abbrev=10',
            '--format=%x00%H%x00%aI%x00%an%x00%s%x00%P%x00%h', '-z', ...(subdir ? ['--full-history', current, '--', '.'] : [current])]).toString().split('\0') : [];
        ({ revisions, commits, growth } = timeline(parseGitLogRecords(records).reverse()));
        lastHead = current;
        return commits;
    }
    function snapshot(rev = 'live') {
        if (rev !== 'live') {
            if (lastHead === undefined)
                history();
            if (!revisions.has(rev))
                throw new Error('无效的提交');
        }
        const entries = new Map(), results = new Map(), counter = { skipped: 0 };
        const add = makeSnapshotAdder(cache, diskCache, entries, results, createBudget(), counter);
        if (rev === 'live')
            scanLiveFiles(root, tracked, git, tree(head()), statCache, diskCache, entries, add, counter);
        else
            scanCommitEntries(git, tree(rev).values(), revisions.get(rev), entries, add, counter);
        diskCache.save(statCache, cache);
        const ordered = new Map([...results.keys()].sort().map(p => [p, results.get(p)]));
        const files = Array.from(ordered, ([filePath, r]) => ({
            path: filePath, language: r.language, loc: r.loc, bytes: entries.get(filePath).size, complexity: r.complexity,
            mutable: r.mutable, symbols: r.symbols, cognitive: r.cognitive, cognitiveTotal: r.cognitiveTotal, cognitivePeak: r.cognitivePeak,
            abstracts: r.abstracts, declarations: r.declarations, leaks: r.leaks, status: entries.get(filePath).status, growth: growth(rev, filePath),
        }));
        selected = entries;
        selection = rev;
        return { files, edges: resolveImports(ordered), skipped: counter.skipped };
    }
    function read(rev, filePath) {
        if (!allowed(filePath))
            denied();
        if (selection !== rev)
            snapshot(rev);
        const live = rev === 'live', entry = selected.get(filePath);
        if (!entry || (!live && !revisions.has(rev)))
            denied();
        const bytes = live ? localFile(root, filePath) : git(['cat-file', 'blob', entry.hash]);
        const text = source(bytes);
        if (text === null)
            denied();
        return { text, diff: buildFileDiff(git, rev, filePath, entry, bytes, text, live, tracked, revisions.get(rev)) };
    }
    return { history, snapshot, read, cachePath: diskCache.filePath };
}
