export const jsLanguages = new Set(['JavaScript', 'TypeScript']);
export const stateMethods = new Set([
    'fetch_add', 'fetch_sub', 'borrow_mut', 'set_global', 'lock', 'swap',
    'compare_exchange', 'try_lock', 'try_borrow_mut',
]);
export const hashComment = new Set([
    'Python', 'Ruby', 'Shell', 'Dockerfile', 'YAML', 'TOML', 'R', 'GraphQL',
    'PowerShell', 'Elixir', 'Nix', 'HCL', 'Makefile', 'CMake',
]);
const ignoredDefinitions = new Set([
    'default', 'println', 'collect', 'Builder', 'format', 'assert', 'unwrap', 'expect',
    'update', 'render', 'create', 'delete', 'remove', 'insert', 'length', 'String',
    'Option', 'Result', 'Config', 'assert_eq', 'contains', 'clone', 'print', 'index',
    'value', 'parse', 'write', 'error', 'build', 'check', 'reset', 'clear', 'paint',
    'count', 'Error', 'State',
]);
const limits = { definitions: 64, calls: 96, writes: 48 };
export function remember(result, key, name) {
    if (!name || (result[key]?.size ?? 0) >= limits[key])
        return;
    if (key === 'definitions') {
        if (!/^[A-Za-z0-9_]{5,}$/.test(name) || ignoredDefinitions.has(name))
            return;
    }
    else if (name.length > 96 || Buffer.byteLength(name) > 96 || /[\r\n]/.test(name))
        return;
    (result[key] ??= new Set()).add(name);
}
export function scoreKeeper(result) {
    let excess = 0;
    return (score, isFunction = false) => {
        result.cognitivePeak = Math.max(result.cognitivePeak, score);
        result.cognitiveTotal += score;
        if (isFunction)
            excess += Math.max(0, score - 15);
        result.cognitive = result.cognitivePeak + Math.floor(excess / 2);
    };
}
export function lineScore(text, result) {
    let score = 0, abstracts = 0, declarations = 0;
    for (const line of text.split(/\r?\n/)) {
        const s = line.trimStart();
        if (!s || s.startsWith('//') || s.startsWith('#'))
            continue;
        const kind = s.match(/\b(fn|func|def|class|struct|interface|protocol|enum) +\w+/)?.[1];
        if (kind) {
            declarations++;
            if (kind === 'interface' || kind === 'protocol')
                abstracts++;
        }
        if (/^(if|for|while|match) /.test(s))
            score += 1 + Math.min(4, Math.floor(Buffer.byteLength(line.slice(0, line.length - s.length)) / 4));
    }
    result.abstracts = abstracts;
    result.declarations = declarations;
    result.cognitive = result.cognitivePeak = result.cognitiveTotal = score;
}
export function rustImports(body, add) {
    let prefix = '', token = '';
    const stack = [];
    for (const part of (body + ';').matchAll(/[^,{};]+|[,{};]/g)) {
        const s = part[0].trim();
        if (s === '{') {
            if (stack.length >= 48)
                return;
            stack.push(prefix);
            prefix += token;
            token = '';
        }
        else if (s === ',' || s === '}' || s === ';') {
            if (token)
                add((prefix + token).replace(/::(?:self|\*)$/, ''));
            token = '';
            if (s === '}')
                prefix = stack.pop() ?? '';
        }
        else
            token = s.split(/\s+as\s+/, 1)[0].replace(/\s/g, '');
    }
}
export function sourceLines(lines, lang) {
    let loc = 0;
    for (const line of lines) {
        const s = line.trimStart();
        if (!s || s.startsWith('//'))
            continue;
        if (jsLanguages.has(lang) && s.startsWith('/*') && s.indexOf('*/', 2) === s.trimEnd().length - 2)
            continue;
        if (s.startsWith('#') && hashComment.has(lang))
            continue;
        if (s.startsWith('--') && (lang === 'SQL' || lang === 'Lua'))
            continue;
        loc++;
    }
    return loc;
}
function advanceQuoteOrComment(line, i, lang, state) {
    if (state.comment) {
        if (line.startsWith('*/', i)) {
            state.comment--;
            return { nextI: i + 1, newStart: i + 2 };
        }
        if ((lang === 'Swift' || lang === 'Kotlin') && line.startsWith('/*', i)) {
            state.comment++;
            return { nextI: i + 1 };
        }
        return { nextI: i };
    }
    if (line[i] === '\\' && !(lang === 'Kotlin' && state.quote.length === 3))
        return { nextI: i + 1 };
    if (line.startsWith(state.quote, i)) {
        const end = i + state.quote.length - 1;
        state.quote = '';
        return { nextI: end, newStart: end + 1 };
    }
    return { nextI: i };
}
function stripIdentifierLine(line, lang, state) {
    const python = lang === 'Python';
    let code = '', start = 0;
    for (let i = 0; i < line.length; i++) {
        if (state.comment || state.quote) {
            const step = advanceQuoteOrComment(line, i, lang, state);
            i = step.nextI;
            if (step.newStart !== undefined)
                start = step.newStart;
            continue;
        }
        const c = line[i];
        if (python ? c === '#' : line.startsWith('//', i))
            return code + line.slice(start, i);
        if (!python && line.startsWith('/*', i)) {
            state.comment = 1;
            code += line.slice(start, i) + ' ';
            i++;
            continue;
        }
        if (c === '"' || (c === "'" && lang !== 'Swift')) {
            code += line.slice(start, i) + ' ';
            state.quote = (python || c === '"') && line.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
            i += state.quote.length - 1;
        }
    }
    if (!state.quote && !state.comment)
        return code + line.slice(start);
    if (state.quote.length === 1 && !(python && line.endsWith('\\')))
        state.quote = '';
    return code;
}
export function identifierSource(text, lang) {
    const state = { quote: '', comment: 0 };
    return text.split('\n').map(line => stripIdentifierLine(line, lang, state)).join('\n');
}
function closeRuleFrame(t) {
    const frame = t.stack.pop();
    if (!frame)
        return;
    t.depth = frame.depth;
    if (frame.score !== undefined) {
        t.record(t.score, true);
        t.score = frame.score;
    }
}
function measureCallsAndWrites(t, work, name) {
    for (const [, target, op] of work.matchAll(/\b([\w$]+(?:(?:\.|::)[\w$]+)*)(?:\s*(\(|[+*/-]?=(?![=>])))?/g)) {
        if (!op || target.length > 96)
            continue;
        if (op === '(') {
            if (target === name)
                continue;
            remember(t.result, 'calls', target);
            if (stateMethods.has(target.split(/[.:]/).at(-1))) {
                t.result.leaks++;
                remember(t.result, 'writes', target);
            }
        }
        else if (target.includes('.') || target.includes('::')) {
            if (/^(window|globalThis)\.|::/.test(target))
                t.result.leaks++;
            remember(t.result, 'writes', target);
        }
    }
}
function measureScriptOrSwiftDecls(t, code) {
    const { lang, script, result, stack } = t;
    for (const statement of code.split(';')) {
        if (script)
            remember(result, 'definitions', statement.match(/^\s*(?:(?:export|default|declare|abstract|async)\s+)*(?:function|class|interface|type)\s+([\w$]+)/)?.[1]);
        if (/^\s*(?:(?:export|default|declare)\s+)*(?:abstract\s+class|interface|type)\s+[\w$]+/.test(statement)) {
            result.declarations++;
            result.abstracts++;
        }
        else if (/^\s*export\s+(?:(?:default|async|declare)\s+)*(?:class|function)\s/.test(statement))
            result.declarations++;
    }
    if (lang === 'Swift' && (!stack.length || /\bstatic\s+var\b/.test(code)) &&
        /^(?:(?:@\w+|\w+(?:\(set\))?)\s+)*var\s+\w+/.test(code) && !/^(?:if|guard|while|case)\b/.test(code) && !/\bvar\s+\w+[^=]*\{/.test(code))
        result.leaks++;
}
function measureNativeLeaks(t, code) {
    const { lang, result, stack } = t;
    if (lang === 'Rust' && (/\bunsafe\s*\{/.test(code) || /\bstatic\s+(?:mut\s+|\w+\s*:\s*(?:Mutex|RwLock|RefCell|Atomic))/.test(code)))
        result.leaks++;
    if (lang !== 'C++' && lang !== 'C')
        return;
    if (/\bvirtual\b[^;{}]+=\s*0\s*;/.test(code)) {
        result.abstracts++;
        result.declarations++;
    }
    if (!stack.length && /^(?:static\s+)?(?!const\b|constexpr\b)(?:int|long|float|double|bool|char|size_t|uint\d+_t|int\d+_t|std::\w+)\s+\w+\s*=/.test(code))
        result.leaks++;
}
function measureNativeDecls(t, code) {
    const { lang, result } = t;
    const kind = lang === 'Go' ? code.match(/^type\s+\w+\s+(interface|struct)\b/)?.[1]
        : code.match(/\b(abstract\s+class|class|struct|enum|interface|trait|record|def|fn|type)\s+\w+/)?.[1];
    const abstract = /^(?:abstract|interface|trait)/.test(kind || '') || (lang === 'Rust' && kind === 'type') || (lang === 'Python' && kind === 'class' && /\((?:ABC|Protocol)\b/.test(code));
    const visible = lang === 'Go' ? /^(?:type|func)\s+(?:\([^)]*\)\s*)?[A-Z]/.test(code) : lang === 'Rust' ? /^pub\b/.test(code) && !!kind : !!kind;
    if (abstract)
        result.abstracts++;
    if (abstract || visible)
        result.declarations++;
    measureNativeLeaks(t, code);
}
function openBraceFrame(t, st) {
    if (st.block === 'function') {
        t.stack.push({ depth: t.depth, score: t.score });
        t.score = t.depth = 0;
    }
    else {
        t.stack.push({ depth: t.depth });
        if (st.block && st.block !== 'else')
            t.depth++;
    }
    st.block = st.lastOp = undefined;
}
function stepBraceToken(t, token, st) {
    if (token === '{') {
        openBraceFrame(t, st);
        return;
    }
    if (token === '}' || token === ';') {
        if (token === '}')
            closeRuleFrame(t);
        st.block = st.lastOp = undefined;
        return;
    }
    if (/^(?:function|func|fn|fun|init|deinit)$/.test(token)) {
        st.block = 'function';
        return;
    }
    if (token === '=>') {
        if (t.script)
            st.block = 'closure';
        return;
    }
    if (token === '&&' || token === '||') {
        if (!st.lastOp)
            t.score++;
        st.lastOp = token;
        return;
    }
    if (token === 'goto') {
        t.score++;
        return;
    }
    if (/^el/.test(token)) {
        if (st.block !== 'guard')
            t.score += token.startsWith('else ') ? 2 : 1;
        st.block = 'else';
        return;
    }
    t.score += t.depth + 1;
    st.block = token;
}
function measureControlFlow(t, code, work, indent) {
    if (t.lang === 'Python') {
        while (t.stack.length && (t.stack.at(-1).indent ?? 0) >= indent)
            closeRuleFrame(t);
        if (/^(?:async\s+)?def\s+/.test(work)) {
            t.stack.push({ depth: t.depth, score: t.score, indent });
            t.score = 0;
        }
        else if (/^(?:async\s+)?(?:if|for|while|except)\b/.test(work)) {
            t.stack.push({ depth: t.depth, indent });
            t.score += ++t.depth;
        }
        else if (/^(?:else|elif)\b/.test(work))
            t.score++;
        if (/\b(?:and|or)\b/.test(work))
            t.score++;
        if (/^(?:global|nonlocal)\s/.test(work))
            t.result.leaks++;
        return;
    }
    const st = {
        block: ['Java', 'C', 'C++'].includes(t.lang) && /\b\w+\s+\w+\s*\([^();{}]*\)\s*\{/.test(work) ? 'function' : undefined,
    };
    for (const match of code.matchAll(/(?<![.#])\b(?:function|func|fn|fun|init|deinit|guard|else\s+if|else|if|switch|for|while|catch|except|when|elif|loop|match|goto)\b|=>|&&|\|\||(?<=\s)\?(?=\s)|[{};]/g)) {
        stepBraceToken(t, match[0], st);
    }
}
function measureRuleLine(t, line, indent) {
    const code = t.lang === 'Python' ? line : line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\x60(?:\\.|[^\x60\\])*\x60|\/\/.*$/g, ' ');
    if (!t.stack.length && (t.lang === 'Kotlin' || t.lang === 'Java' || t.lang === 'C#')) {
        const pkg = code.match(/^(?:package|namespace)\s+([\w.]+)/)?.[1];
        if (pkg)
            t.result.packageName = pkg;
        const symbol = code.match(/\b(?:class|enum|interface|record|struct|object|typealias|fun|val|var)\s+(\w+)/)?.[1];
        if (symbol)
            (t.result.packageSymbols ??= new Set()).add(symbol);
    }
    const name = code.match(/\b(def|fn|fun|func|function|class|interface|struct|trait|enum|record|protocol|typealias|type|const|let|var)\s+([\w$]+)/)?.[2];
    if (!t.script)
        remember(t.result, 'definitions', name);
    const work = t.lang === 'Python' ? code.split('#', 1)[0] : code;
    measureCallsAndWrites(t, work, name);
    if (t.script || t.lang === 'Swift')
        measureScriptOrSwiftDecls(t, code);
    else
        measureNativeDecls(t, code);
    measureControlFlow(t, code, work, indent);
}
function scanScriptImport(s, lineNum, state, result, add) {
    const chunk = s.replace(/\s+\/\/.*$/, '');
    if (/^(?:import|export)\s+(?:type\s+)?(?:\w+\s*,\s*)?\{/.test(chunk))
        state.pending = { text: '', line: lineNum };
    if (state.pending)
        state.pending.text += ' ' + chunk;
    const declaration = state.pending ? state.pending.text.trim() : chunk;
    if (!state.pending || /}/.test(chunk) || state.pending.text.length > 16384) {
        const m = /^(?:import|export)\s+(?:(type)\s+)?(?:([^;'"]*?)\bfrom\s*)?['"]([^'"]+)['"]/.exec(declaration);
        if (m) {
            const parts = m[2]?.trim().match(/^\{(.*)\}$/)?.[1].split(',').filter(part => part.trim());
            const type = !!m[1] || !!(parts?.length && parts.every(part => /^\s*type\s+\w/.test(part)));
            result.imports.push({ ref: m[3], type, line: state.pending?.line ?? lineNum });
        }
        state.pending = undefined;
    }
    for (const call of chunk.matchAll(/\b(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g))
        add(call[1], /^(?:export\s+)?type\s+\w+\s*=/.test(chunk));
}
function scanPythonImport(s, state, add) {
    const chunk = s.split('#', 1)[0].trimEnd(), m = /^from\s+([\w.]+)\s+import\s+(.+)/.exec(chunk);
    if (m || state.pythonGroup) {
        const prefix = m?.[1] ?? state.pythonGroup, body = m?.[2] ?? chunk;
        for (const item of body.split(',')) {
            const name = item.match(/[\w*]+/)?.[0];
            if (name)
                add(prefix + (prefix.endsWith('.') ? '' : '.') + name);
        }
        state.pythonGroup = (state.pythonGroup || body.includes('(')) && !body.includes(')') ? prefix : undefined;
    }
    else if (/^import\s/.test(chunk)) {
        for (const item of chunk.slice(7).split(','))
            add(item.trim().match(/^[\w.]+/)?.[0]);
    }
}
function scanRustImport(s, lineNum, state, result, add) {
    const chunk = s.split('//', 1)[0], directive = /^(?:pub(?:\([^)]*\))?\s+)?(use|mod)\s+(.+)/.exec(chunk);
    if (directive?.[1] === 'mod') {
        const external = /^(\w+)\s*;/.exec(directive[2]);
        if (external)
            add('self::' + external[1]);
        return;
    }
    if (!directive && !state.pending)
        return;
    if (directive)
        state.pending = { text: directive[2], line: lineNum };
    else
        state.pending.text += ' ' + chunk;
    if (state.pending.text.includes(';')) {
        rustImports(state.pending.text.split(';', 1)[0], ref => result.imports.push({ ref, type: false, line: state.pending.line }));
        state.pending = undefined;
    }
    else if (state.pending.text.length > 16384)
        state.pending = undefined;
}
function scanPhpImport(s, add) {
    const phpUse = /^use\s+(?:(?:function|const)\s+)?([\w\\]+)(?:\s*\{\s*([^}]+)\s*\})?/.exec(s);
    if (!phpUse) {
        add(s.match(/^(?:require(?:_once)?|include(?:_once)?)\s*\(?\s*['"]?([\w./-]+)/)?.[1]);
        return;
    }
    const base = phpUse[1].replace(/^\\+|\\+$/g, '').replaceAll('\\', '/');
    if (!phpUse[2]) {
        add(base);
        return;
    }
    for (const item of phpUse[2].split(',')) {
        const sub = item.trim().split(/\s+as\s+/i, 1)[0].replaceAll('\\', '/');
        if (sub)
            add(base + '/' + sub);
    }
}
const singleImportPatterns = [
    [['Swift'], /^(?:(?:@\w+|public|package|internal|fileprivate|private)\s+)*import\s+(?:(?:typealias|struct|class|enum|protocol|let|var|func)\s+)?([\w.]+)/],
    [['Java', 'Kotlin', 'Scala'], /^(?:(?:@testable|public|internal|private|@_exported)\s+)?import\s+(?:static\s+)?([\w.]+)/],
    [['C', 'C++', 'Objective-C'], /^#\s*(?:include|import)\s*["<]([^">]+)[">]/],
    [['CSS', 'Zig', 'Dart'], /(?:@(?:use|import|forward)|import|export)\s*\(?\s*['"]([^'"]+)['"]/],
    [['Shell', 'Ruby', 'Lua'], /^(?:source|\.|require(?:_relative|_once)?|include(?:_once)?)\s*\(?\s*['"]?([\w./-]+)/],
    [['C#'], /^(?:global\s+)?using\s+(?:static\s+)?(?:\w+\s*=\s*)?([\w.]+)\s*;/],
];
function scanLanguageImport(lang, s, lineNum, state, result, add) {
    if (lang === 'Python')
        return scanPythonImport(s, state, add);
    if (lang === 'Rust')
        return scanRustImport(s, lineNum, state, result, add);
    if (lang === 'PHP')
        return scanPhpImport(s, add);
    if (lang === 'Go') {
        if (!state.goGroup && !/^import\b/.test(s))
            return;
        const chunk = s.split('//', 1)[0];
        for (const spec of chunk.matchAll(/["\x60]([^"\x60]+)["\x60]/g))
            add(spec[1]);
        state.goGroup = (state.goGroup || chunk.includes('(')) && !chunk.includes(')');
        return;
    }
    const entry = singleImportPatterns.find(([langs]) => langs.includes(lang));
    if (entry)
        add(s.match(entry[1])?.[1]);
}
function processRuleSourceLine(tracker, raw, lineNum, state) {
    const s = raw.trim();
    if (!s || s.startsWith('//') || (hashComment.has(tracker.lang) && s.startsWith('#')))
        return;
    measureRuleLine(tracker, s, raw.length - raw.trimStart().length);
    const add = (ref, type = false) => { if (ref)
        tracker.result.imports.push({ ref, type, line: lineNum }); };
    if (tracker.script)
        scanScriptImport(s, lineNum, state, tracker.result, add);
    else
        scanLanguageImport(tracker.lang, s, lineNum, state, tracker.result, add);
    tracker.result.complexity += s.match(/\b(?:if|elif|for|while|case|catch|except|guard|when)\b|&&|\|\|/g)?.length || 0;
    if (/\b(?:def|fn|fun|func|function|class|interface|struct|trait|enum|record|protocol|typealias)\s+\w|=>/.test(s))
        tracker.result.symbols++;
    if (/\b(?:var|mut)\s+\w/.test(s) || (tracker.script && /\blet\s+\w/.test(s)))
        tracker.result.mutable++;
}
export function analyzeRules(text, result) {
    const lang = result.language;
    if (['JSON', 'Markdown', 'TOML', 'XML', 'YAML'].includes(lang))
        return;
    const script = jsLanguages.has(lang) || lang === 'Svelte' || lang === 'Vue';
    const tracker = { result, lang, script, record: scoreKeeper(result), stack: [], depth: 0, score: 0 };
    const source = hashComment.has(lang) ? text : text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
    const state = { goGroup: false };
    const lines = source.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++)
        processRuleSourceLine(tracker, lines[i], i + 1, state);
    while (tracker.stack.length)
        closeRuleFrame(tracker);
    tracker.record(tracker.score);
}
