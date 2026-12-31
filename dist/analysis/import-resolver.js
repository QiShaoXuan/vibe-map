// 跨文件导入路径解析与依赖强度分类：纯基于内存快照，不访问宿主文件系统。
import { posix as path } from 'node:path';
const webExt = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.json'];
const extByLanguage = {
    Python: ['.py', '.pyi'], Java: ['.java'], Kotlin: ['.kt', '.java'], Scala: ['.scala', '.java'],
    Swift: ['.swift'], Rust: ['.rs'], Ruby: ['.rb'], CSS: ['.css', '.scss', '.less'],
    Lua: ['.lua'], 'C#': ['.cs'], Shell: ['.sh'], PHP: ['.php'], Dart: ['.dart'],
};
const commonNames = new Set([
    'types', 'utils', 'error', 'proto', 'common', 'config', 'errors',
    'tokens', 'camera', 'schema', 'constants', 'palette', 'i18n',
]);
const ignoredReceivers = new Set([
    'mod', 'lib', 'api', 'main', 'test', 'index', 'types', 'utils',
    'state', 'store', 'hooks', 'tests', 'config', 'client', 'common', 'shared', 'errors', 'helpers', 'constants',
]);
function ancestors(dir) {
    const dirs = [];
    for (;;) {
        dirs.push(dir);
        const next = path.dirname(dir);
        if (next === dir)
            return dirs;
        dir = next;
    }
}
function matchAlias(ref, pattern) {
    const i = pattern.indexOf('*');
    if (i < 0)
        return pattern === ref ? '' : undefined;
    const head = pattern.slice(0, i), tail = pattern.slice(i + 1);
    if (ref.startsWith(head) && ref.endsWith(tail))
        return ref.slice(i, ref.length - tail.length);
}
function buildIndex(files) {
    const modules = new Map();
    const aliases = new Map();
    const swift = new Map();
    const suffixes = new Map();
    const packageMembers = new Map();
    for (const [file, { config, language, packageName, packageSymbols }] of files) {
        const dir = path.dirname(file);
        if (packageName)
            for (const name of packageSymbols || []) {
                const key = packageName + '.' + name;
                packageMembers.set(key, packageMembers.has(key) ? null : file);
            }
        if (config?.name)
            modules.set(config.name, { dir, entries: config.entries || {} });
        if (config?.aliases) {
            if (!aliases.has(dir))
                aliases.set(dir, []);
            aliases.get(dir).push([path.join(dir, config.base || '.'), Object.entries(config.aliases).sort((a, b) => b[0].length - a[0].length)]);
        }
        if (language === 'Swift') {
            const name = file.match(/(?:^|\/)Sources\/([^/]+)\//)?.[1];
            if (name) {
                const old = swift.get(name);
                if (!old || file.split('/').length < old.split('/').length || (file.split('/').length === old.split('/').length && file < old))
                    swift.set(name, file);
            }
        }
        if (['Java', 'Scala', 'Kotlin', 'Go', 'C', 'C++', 'Objective-C', 'C#', 'PHP', 'Ruby'].includes(language)) {
            const key = language === 'Go' ? dir : file;
            for (let index = 0; index >= 0;) {
                const suffix = key.slice(index), old = suffixes.get(suffix);
                if (!old || file < old)
                    suffixes.set(suffix, file);
                const sep = key.indexOf('/', index);
                index = sep < 0 ? -1 : sep + 1;
            }
        }
    }
    return { files, modules, aliases, swift, suffixes, packageMembers };
}
function lookupCandidate(files, language, candidate) {
    const ext = extByLanguage[language] || webExt;
    const key = path.normalize(candidate);
    if (files.has(key))
        return key;
    if (/\.[cm]?jsx?$/.test(key)) {
        const tsKey = key.replace(/\.([cm]?)js(x?)$/, '.$1ts$2');
        if (files.has(tsKey))
            return tsKey;
        if (files.has(tsKey + 'x'))
            return tsKey + 'x';
    }
    for (const s of ext)
        if (files.has(key + s))
            return key + s;
    const entry = language === 'Python' ? '__init__' : language === 'Rust' ? 'mod' : 'index';
    for (const s of ext) {
        const index = path.join(key, entry + s);
        if (files.has(index))
            return index;
    }
}
function resolveNonWebRef(idx, from, language, ref, dirs) {
    const dir = dirs[0], ext = extByLanguage[language] || webExt;
    const lookup = (c) => lookupCandidate(idx.files, language, c);
    if (language === 'Swift')
        return { handled: true, target: idx.swift.get(ref.split('.')[0]) };
    if (language === 'Python') {
        const depth = ref.match(/^\.+/)?.[0].length || 0, parts = ref.slice(depth).split('.');
        for (const root of depth ? [dirs[depth - 1]] : ['.', 'src', dir]) {
            if (!root)
                continue;
            const key = path.join(root, ...parts);
            const found = lookup(key) || (parts.length > 1 ? lookup(path.dirname(key)) : undefined);
            if (found)
                return { handled: true, target: found };
        }
        return { handled: true };
    }
    if (language === 'Rust') {
        const parts = ref.split('::'), filename = path.basename(from, '.rs');
        let root = ['main', 'lib', 'mod'].includes(filename) ? dir : path.join(dir, filename);
        if (parts[0] === 'crate') {
            parts.shift();
            root = dirs.find(d => path.basename(d) === 'src') || '.';
        }
        else if (parts[0] === 'self')
            parts.shift();
        else if (parts[0] === 'super') {
            while (parts[0] === 'super') {
                parts.shift();
                root = path.dirname(root);
            }
        }
        else
            root = dirs.find(d => path.basename(d) === 'src') || dir;
        while (parts.length) {
            const found = lookup(path.join(root, ...parts));
            if (found)
                return { handled: true, target: found };
            parts.pop();
        }
        return { handled: true };
    }
    if (language === 'Go') {
        const parts = ref.split('/');
        while (parts.length) {
            const found = idx.suffixes.get(parts.join('/'));
            if (found?.endsWith('.go'))
                return { handled: true, target: found };
            parts.shift();
        }
        return { handled: true };
    }
    if (['Java', 'Kotlin', 'Scala', 'C#'].includes(language)) {
        const parts = ref.split('.');
        while (parts.length) {
            if (language !== 'Scala' && idx.packageMembers.has(parts.join('.')))
                return { handled: true, target: idx.packageMembers.get(parts.join('.')) ?? undefined };
            const key = parts.join('/');
            for (const s of ext)
                if (idx.suffixes.has(key + s))
                    return { handled: true, target: idx.suffixes.get(key + s) };
            parts.pop();
        }
        return { handled: true };
    }
    if (['C', 'C++', 'Objective-C'].includes(language))
        return { handled: true, target: lookup(path.join(dir, ref)) || idx.suffixes.get(ref) };
    return { handled: false };
}
function resolvePackageAndAlias(idx, language, ref, dirs) {
    const lookup = (c) => lookupCandidate(idx.files, language, c);
    for (const d of dirs) {
        for (const [base, patterns] of idx.aliases.get(d) || []) {
            for (const [pattern, targets] of patterns) {
                const value = matchAlias(ref, pattern);
                if (value === undefined || !Array.isArray(targets))
                    continue;
                for (const target of targets) {
                    if (typeof target !== 'string')
                        continue;
                    const found = lookup(path.join(base, target.replace('*', () => value)));
                    if (found)
                        return found;
                }
            }
        }
    }
    if (/^(?:@|~|src)\//.test(ref)) {
        const local = ref.slice(ref.indexOf('/') + 1);
        for (const d of dirs) {
            const found = lookup(path.join(d, 'src', local));
            if (found)
                return found;
        }
        return lookup(local);
    }
    const tokens = ref.split('/'), name = tokens.splice(0, ref.startsWith('@') ? 2 : 1).join('/');
    const pkg = idx.modules.get(name), sub = tokens.join('/');
    if (pkg) {
        for (const [pattern, target] of Object.entries(pkg.entries)) {
            if (!target)
                continue;
            const star = matchAlias(sub ? './' + sub : '.', pattern);
            if (star === undefined)
                continue;
            const found = lookup(path.join(pkg.dir, target.replace('*', () => star)));
            if (found) {
                if (!sub && !/^index\.[cm]?[jt]sx?$/.test(path.basename(found))) {
                    return { to: found, manifestEntry: true, index: lookup(path.join(pkg.dir, 'src/index')) || lookup(path.join(pkg.dir, 'index')) };
                }
                return found;
            }
        }
    }
    const base = name.split('/').at(-1);
    for (const root of pkg ? [pkg.dir] : ['packages/' + base, 'libs/' + base, 'apps/' + base]) {
        const found = lookup(path.join(root, 'src', sub)) || lookup(path.join(root, sub));
        if (found)
            return found;
    }
}
function resolveRef(idx, from, language, ref, dirs) {
    const nonWeb = resolveNonWebRef(idx, from, language, ref, dirs);
    if (nonWeb.handled)
        return nonWeb.target;
    const dir = dirs[0], ext = extByLanguage[language] || webExt;
    const lookup = (c) => lookupCandidate(idx.files, language, c);
    if (ref.startsWith('.'))
        return lookup(path.join(dir, ref));
    if (ref.startsWith('/'))
        return lookup(ref.slice(1));
    if (language === 'PHP' || language === 'Ruby') {
        const direct = lookup(path.join(dir, ref)) || lookup(ref) || lookup(path.join('lib', ref)) || lookup(path.join('src', ref));
        if (direct)
            return direct;
        const parts = ref.split('/');
        while (parts.length) {
            const key = parts.join('/');
            for (const s of ext)
                if (idx.suffixes.has(key + s))
                    return idx.suffixes.get(key + s);
            parts.shift();
        }
        return;
    }
    if (['Shell', 'Zig', 'Dart', 'Lua', 'CSS'].includes(language))
        return lookup(path.join(dir, ref)) || lookup(ref);
    return resolvePackageAndAlias(idx, language, ref, dirs);
}
function classifyReference(from, to, ref, source, target) {
    const stem = path.basename(to, path.extname(to));
    const common = commonNames.has(stem.toLowerCase());
    const internal = !common && path.dirname(from) !== path.dirname(to) && /super::super::|\/(?:internal|private)\//.test(ref);
    const matches = (names) => {
        let count = 0;
        for (const name of names ?? []) {
            const parts = name.replace(/!$/, '').split(/::|\./);
            if (target.definitions?.has(parts.at(-1)) ||
                (parts.at(-2) === stem && stem.length >= 3 && !ignoredReceivers.has(stem)))
                count++;
        }
        return count;
    };
    const calls = matches(source.calls), writes = matches(source.writes);
    const kind = internal ? 3 : writes ? 2 : calls ? (target.leaks >= 4 ? 2 : 1) :
        common || (target.declarations && target.abstracts / target.declarations >= 0.35) ? 0 : 1;
    return { kind, calls, writes, common };
}
export function resolveImports(files) {
    const idx = buildIndex(files);
    const edges = [];
    const evidence = new Map();
    const incoming = new Map();
    const memo = new Map();
    for (const [from, source] of files) {
        const { language, imports } = source;
        if (!imports?.length)
            continue;
        const dirs = ancestors(path.dirname(from));
        for (const { ref, type, line } of imports) {
            if (!ref || ref.length > 2048 || ref.includes('\0') || (ref.match(/\//g)?.length || 0) > 128)
                continue;
            const key = language + '\0' + (language === 'Rust' ? from : dirs[0]) + '\0' + ref;
            if (!memo.has(key))
                memo.set(key, resolveRef(idx, from, language, ref, dirs));
            const resolved = memo.get(key);
            const targets = typeof resolved === 'object' && resolved?.manifestEntry ? [resolved.to, resolved.index] : [typeof resolved === 'string' ? resolved : undefined];
            for (const to of targets) {
                if (!to || to === from)
                    continue;
                const pairKey = from + '\0' + to;
                let pair = evidence.get(pairKey);
                if (!pair) {
                    pair = { ...classifyReference(from, to, ref, source, files.get(to)), from, to, refs: [] };
                    evidence.set(pairKey, pair);
                    incoming.set(to, (incoming.get(to) ?? 0) + 1);
                }
                const edge = { from, to, type, line, kind: pair.kind };
                if (typeof resolved === 'object' && resolved?.manifestEntry)
                    edge.manifestEntry = to === resolved.to;
                pair.refs.push(edge);
                edges.push(edge);
            }
        }
    }
    for (const { from, to, refs, calls, writes, common } of evidence.values()) {
        const external = path.dirname(from) !== path.dirname(to);
        const total = 2 * refs.length + calls + writes;
        const secondary = !external || (calls <= 1 && (common || (incoming.get(to) ?? 0) > 5));
        const strong = writes > 0 || calls > 2 || total > 3 || (external && calls > 0);
        const representative = refs.find(edge => !edge.type) ?? refs[0];
        for (const edge of refs)
            Object.assign(edge, { routeWeight: 2 + (edge === representative ? calls + writes : 0), secondary, strong });
    }
    return edges;
}
