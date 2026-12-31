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
    const names = result[key] ??= new Set();
    names.add(name);
}
// 具名函数分别结算。顶层只参与峰值，超过 15 分的函数合计再折半。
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
        if (/^(if|for|while|match) /.test(s)) {
            const indent = Buffer.byteLength(line.slice(0, line.length - s.length));
            score += 1 + Math.min(4, Math.floor(indent / 4));
        }
    }
    result.abstracts = abstracts;
    result.declarations = declarations;
    result.cognitive = result.cognitivePeak = result.cognitiveTotal = score;
}
// 展开 use crate::{foo::X, bar::{Y, Z}}，只读取标识符和分组分隔符。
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
        else {
            token = s.split(/\s+as\s+/, 1)[0].replace(/\s/g, '');
        }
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
// 这些语言用标识符导入模块。先屏蔽字符串和注释，保留原始行号与缩进。
export function identifierSource(text, lang) {
    const python = lang === 'Python';
    const nested = lang === 'Swift' || lang === 'Kotlin';
    let quote = '', comment = 0;
    return text.split('\n').map(line => {
        let code = '', start = 0;
        for (let i = 0; i < line.length; i++) {
            const c = line[i];
            if (comment) {
                if (line.startsWith('*/', i)) {
                    comment--;
                    start = i + 2;
                    i++;
                }
                else if (nested && line.startsWith('/*', i)) {
                    comment++;
                    i++;
                }
            }
            else if (quote) {
                if (c === '\\' && !(lang === 'Kotlin' && quote.length === 3))
                    i++;
                else if (line.startsWith(quote, i)) {
                    i += quote.length - 1;
                    start = i + 1;
                    quote = '';
                }
            }
            else if (python ? c === '#' : line.startsWith('//', i)) {
                return code + line.slice(start, i);
            }
            else if (!python && line.startsWith('/*', i)) {
                comment = 1;
                code += line.slice(start, i) + ' ';
                i++;
            }
            else if (c === '"' || (c === "'" && lang !== 'Swift')) {
                code += line.slice(start, i) + ' ';
                quote = (python || c === '"') && line.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
                i += quote.length - 1;
            }
        }
        if (!quote && !comment)
            return code + line.slice(start);
        if (quote.length === 1 && !(python && line.endsWith('\\')))
            quote = '';
        return code;
    }).join('\n');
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
function measureDecls(t, code) {
    const { lang, script, result, stack } = t;
    if (script || lang === 'Swift') {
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
            /^(?:(?:@\w+|\w+(?:\(set\))?)\s+)*var\s+\w+/.test(code) &&
            !/^(?:if|guard|while|case)\b/.test(code) && !/\bvar\s+\w+[^=]*\{/.test(code))
            result.leaks++;
        return;
    }
    const kind = lang === 'Go' ? code.match(/^type\s+\w+\s+(interface|struct)\b/)?.[1]
        : code.match(/\b(abstract\s+class|class|struct|enum|interface|trait|record|def|fn|type)\s+\w+/)?.[1];
    const abstract = /^(?:abstract|interface|trait)/.test(kind || '') ||
        (lang === 'Rust' && kind === 'type') ||
        (lang === 'Python' && kind === 'class' && /\((?:ABC|Protocol)\b/.test(code));
    const visible = lang === 'Go' ? /^(?:type|func)\s+(?:\([^)]*\)\s*)?[A-Z]/.test(code)
        : lang === 'Rust' ? /^pub\b/.test(code) && !!kind : !!kind;
    if (abstract)
        result.abstracts++;
    if (abstract || visible)
        result.declarations++;
    if (lang === 'Rust' && (/\bunsafe\s*\{/.test(code) || /\bstatic\s+(?:mut\s+|\w+\s*:\s*(?:Mutex|RwLock|RefCell|Atomic))/.test(code)))
        result.leaks++;
    if ((lang === 'C++' || lang === 'C') && /\bvirtual\b[^;{}]+=\s*0\s*;/.test(code)) {
        result.abstracts++;
        result.declarations++;
    }
    if ((lang === 'C++' || lang === 'C') && !stack.length &&
        /^(?:static\s+)?(?!const\b|constexpr\b)(?:int|long|float|double|bool|char|size_t|uint\d+_t|int\d+_t|std::\w+)\s+\w+\s*=/.test(code))
        result.leaks++;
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
    let block, lastOp;
    if (['Java', 'C', 'C++'].includes(t.lang) && /\b\w+\s+\w+\s*\([^();{}]*\)\s*\{/.test(work))
        block = 'function';
    for (const match of code.matchAll(/(?<![.#])\b(?:function|func|fn|fun|init|deinit|guard|else\s+if|else|if|switch|for|while|catch|except|when|elif|loop|match|goto)\b|=>|&&|\|\||(?<=\s)\?(?=\s)|[{};]/g)) {
        const token = match[0];
        if (token === '{') {
            if (block === 'function') {
                t.stack.push({ depth: t.depth, score: t.score });
                t.score = t.depth = 0;
            }
            else {
                t.stack.push({ depth: t.depth });
                if (block && block !== 'else')
                    t.depth++;
            }
            block = lastOp = undefined;
        }
        else if (token === '}') {
            closeRuleFrame(t);
            block = lastOp = undefined;
        }
        else if (token === ';')
            block = lastOp = undefined;
        else if (/^(?:function|func|fn|fun|init|deinit)$/.test(token))
            block = 'function';
        else if (token === '=>') {
            if (t.script)
                block = 'closure';
        }
        else if (token === '&&' || token === '||') {
            if (!lastOp)
                t.score++;
            lastOp = token;
        }
        else if (token === 'goto')
            t.score++;
        else if (/^el/.test(token)) {
            if (block !== 'guard')
                t.score += token.startsWith('else ') ? 2 : 1;
            block = 'else';
        }
        else {
            t.score += t.depth + 1;
            block = token;
        }
    }
}
function measureRuleLine(t, line, indent) {
    const code = t.lang === 'Python' ? line
        : line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\x60(?:\\.|[^\x60\\])*\x60|\/\/.*$/g, ' ');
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
    measureDecls(t, code);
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
    for (const call of chunk.matchAll(/\b(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
        add(call[1], /^(?:export\s+)?type\s+\w+\s*=/.test(chunk));
    }
}
function scanLanguageImport(lang, s, lineNum, state, result, add) {
    if (lang === 'Python') {
        const chunk = s.split('#', 1)[0].trimEnd();
        const m = /^from\s+([\w.]+)\s+import\s+(.+)/.exec(chunk);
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
    else if (lang === 'Go') {
        if (state.goGroup || /^import\b/.test(s)) {
            const chunk = s.split('//', 1)[0];
            for (const spec of chunk.matchAll(/["\x60]([^"\x60]+)["\x60]/g))
                add(spec[1]);
            state.goGroup = (state.goGroup || chunk.includes('(')) && !chunk.includes(')');
        }
    }
    else if (lang === 'Rust') {
        const chunk = s.split('//', 1)[0];
        const directive = /^(?:pub(?:\([^)]*\))?\s+)?(use|mod)\s+(.+)/.exec(chunk);
        if (directive?.[1] === 'mod') {
            const external = /^(\w+)\s*;/.exec(directive[2]);
            if (external)
                add('self::' + external[1]);
            return;
        }
        if (directive || state.pending) {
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
    }
    else if (lang === 'Swift') {
        add(s.match(/^(?:(?:@\w+|public|package|internal|fileprivate|private)\s+)*import\s+(?:(?:typealias|struct|class|enum|protocol|let|var|func)\s+)?([\w.]+)/)?.[1]);
    }
    else if (['Java', 'Kotlin', 'Scala'].includes(lang)) {
        add(s.match(/^(?:(?:@testable|public|internal|private|@_exported)\s+)?import\s+(?:static\s+)?([\w.]+)/)?.[1]);
    }
    else if (['C', 'C++', 'Objective-C'].includes(lang)) {
        add(s.match(/^#\s*(?:include|import)\s*["<]([^">]+)[">]/)?.[1]);
    }
    else if (lang === 'CSS' || lang === 'Zig' || lang === 'Dart') {
        add(s.match(/(?:@(?:use|import|forward)|import|export)\s*\(?\s*['"]([^'"]+)['"]/)?.[1]);
    }
    else if (lang === 'PHP') {
        const phpUse = /^use\s+(?:(?:function|const)\s+)?([\w\\]+)(?:\s*\{\s*([^}]+)\s*\})?/.exec(s);
        if (phpUse) {
            const base = phpUse[1].replace(/^\\+|\\+$/g, '').replaceAll('\\', '/');
            if (phpUse[2])
                for (const item of phpUse[2].split(',')) {
                    const sub = item.trim().split(/\s+as\s+/i, 1)[0].replaceAll('\\', '/');
                    if (sub)
                        add(base + '/' + sub);
                }
            else
                add(base);
        }
        else
            add(s.match(/^(?:require(?:_once)?|include(?:_once)?)\s*\(?\s*['"]?([\w./-]+)/)?.[1]);
    }
    else if (lang === 'Shell' || lang === 'Ruby' || lang === 'Lua') {
        add(s.match(/^(?:source|\.|require(?:_relative|_once)?|include(?:_once)?)\s*\(?\s*['"]?([\w./-]+)/)?.[1]);
    }
    else if (lang === 'C#') {
        add(s.match(/^(?:global\s+)?using\s+(?:static\s+)?(?:\w+\s*=\s*)?([\w.]+)\s*;/)?.[1]);
    }
}
export function analyzeRules(text, result) {
    const lang = result.language;
    if (['JSON', 'Markdown', 'TOML', 'XML', 'YAML'].includes(lang))
        return;
    const script = jsLanguages.has(lang) || lang === 'Svelte' || lang === 'Vue';
    const tracker = { result, lang, script, record: scoreKeeper(result), stack: [], depth: 0, score: 0 };
    const source = hashComment.has(lang) ? text : text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
    const state = { goGroup: false };
    for (const [i, raw] of source.split(/\r?\n/).entries()) {
        const s = raw.trim();
        if (!s || s.startsWith('//') || (hashComment.has(lang) && s.startsWith('#')))
            continue;
        measureRuleLine(tracker, s, raw.length - raw.trimStart().length);
        const add = (ref, type = false) => { if (ref)
            result.imports.push({ ref, type, line: i + 1 }); };
        if (script)
            scanScriptImport(s, i + 1, state, result, add);
        else
            scanLanguageImport(lang, s, i + 1, state, result, add);
        result.complexity += s.match(/\b(?:if|elif|for|while|case|catch|except|guard|when)\b|&&|\|\|/g)?.length || 0;
        if (/\b(?:def|fn|fun|func|function|class|interface|struct|trait|enum|record|protocol|typealias)\s+\w|=>/.test(s))
            result.symbols++;
        if (/\b(?:var|mut)\s+\w/.test(s) || (script && /\blet\s+\w/.test(s)))
            result.mutable++;
    }
    while (tracker.stack.length)
        closeRuleFrame(tracker);
    tracker.record(tracker.score);
}
