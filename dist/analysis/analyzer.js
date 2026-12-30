// 多语言代码静态分析与跨文件依赖解析引擎。
// 解析优先级：1) 预算掩码门控（budget.ts） -> 2) JS/TS 走 TypeScript AST ->
// 3) 已加载 WASM 的语言走 Tree-sitter（treesitter.ts） -> 4) 零依赖多语言规则兜底。
import { createRequire } from 'node:module';
import { posix as path } from 'node:path';
import { selectAstBudget } from "./budget.js";
import { analyzeWithTreeSitter } from "./treesitter.js";
export { createBudget, selectAstBudget, AST_LANGUAGE_MASK, inAstLanguageMask } from "./budget.js";
export { initTreeSitter, registerTreeSitterParser, loadedTreeSitterLanguages } from "./treesitter.js";
const extensions = new Map();
for (const [language, suffixes] of Object.entries({
    TypeScript: 'ts tsx mts cts', JavaScript: 'js jsx cjs mjs', Vue: 'vue',
    Svelte: 'svelte', CSS: 'css scss sass less', HTML: 'html htm', Swift: 'swift',
    'Objective-C': 'm mm', Kotlin: 'kt kts', Rust: 'rs', Zig: 'zig', Go: 'go',
    C: 'c h', 'C++': 'cpp cc cxx hpp hh hxx h++ c++ ipp inl tpp cu cuh', 'C#': 'cs csx', Java: 'java', Scala: 'scala',
    Python: 'py pyi pyw py3', Ruby: 'rb rake gemspec ru podspec', PHP: 'php phtml', Dart: 'dart', Lua: 'lua',
    Shell: 'sh bash zsh fish command', PowerShell: 'ps1 psd1 psm1', JSON: 'json jsonc json5', YAML: 'yaml yml', TOML: 'toml',
    SQL: 'sql pgsql plsql', Markdown: 'md mdx mkd mdown', XML: 'xml', GraphQL: 'graphql gql graphqls', R: 'r',
    Elixir: 'ex exs heex', Makefile: 'mk mak', CMake: 'cmake', Nix: 'nix', HCL: 'tf hcl', Protobuf: 'proto', Prisma: 'prisma',
})) {
    for (const suffix of suffixes.split(' '))
        extensions.set('.' + suffix, language);
}
function languageOf(file) {
    const base = path.basename(file);
    if (/^(?:Dockerfile|Containerfile)(?:\.|$)/i.test(base))
        return 'Dockerfile';
    if (/^(?:GNU)?makefile$/i.test(base))
        return 'Makefile';
    if (base === 'CMakeLists.txt')
        return 'CMake';
    if (/^(?:Gem|Rake|Pod|Fast|App|Brew|Vagrant|Guard|Danger|Steep)file$/.test(base))
        return 'Ruby';
    return extensions.get(path.extname(file).toLowerCase());
}
export const supported = (file) => !!languageOf(file);
// 只从分析器所在的依赖目录或机器上的编辑器加载编译器，绝不 require 待分析仓库的模块。
const require = createRequire(import.meta.url);
let ts;
for (const id of process.env.VIBEMAP_NO_TS === '1' ? [] : [
    process.env.TS_LIB, 'typescript',
    '/Applications/Visual Studio Code.app/Contents/Resources/app/extensions/node_modules/typescript/lib/typescript.js',
    '/usr/share/code/resources/app/extensions/node_modules/typescript/lib/typescript.js',
]) {
    if (!id)
        continue;
    try {
        const api = require(id);
        if (api.createSourceFile && api.isImportTypeNode) {
            ts = api;
            break;
        }
    }
    catch { /* 没有安装 TypeScript 时仍可使用规则解析 */ }
}
export const parser = ts ? 'TypeScript ' + ts.version : 'rules';
const jsLanguages = new Set(['JavaScript', 'TypeScript']);
const structuredLanguages = new Set([...jsLanguages, 'Rust', 'Python', 'Go', 'Java', 'C', 'C++']);
const stateMethods = new Set(['fetch_add', 'fetch_sub', 'borrow_mut', 'set_global', 'lock', 'swap',
    'compare_exchange', 'try_lock', 'try_borrow_mut']);
const hashComment = new Set(['Python', 'Ruby', 'Shell', 'Dockerfile', 'YAML', 'TOML', 'R', 'GraphQL',
    'PowerShell', 'Elixir', 'Nix', 'HCL', 'Makefile', 'CMake']);
// 常用词不适合跨文件匹配，仍按正常规则计入声明数。
const ignoredDefinitions = new Set([
    'default', 'println', 'collect', 'Builder', 'format', 'assert', 'unwrap', 'expect',
    'update', 'render', 'create', 'delete', 'remove', 'insert', 'length', 'String',
    'Option', 'Result', 'Config', 'assert_eq', 'contains', 'clone', 'print', 'index',
    'value', 'parse', 'write', 'error', 'build', 'check', 'reset', 'clear', 'paint',
    'count', 'Error', 'State',
]);
const limits = { definitions: 64, calls: 96, writes: 48 };
function remember(result, key, name) {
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
function scoreKeeper(result) {
    let excess = 0;
    return (score, isFunction = false) => {
        result.cognitivePeak = Math.max(result.cognitivePeak, score);
        result.cognitiveTotal += score;
        if (isFunction)
            excess += Math.max(0, score - 15);
        result.cognitive = result.cognitivePeak + Math.floor(excess / 2);
    };
}
function lineScore(text, result) {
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
function rustImports(body, add) {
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
function sourceLines(lines, lang) {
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
function analyzeScript(file, text, result) {
    const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
    const k = ts.SyntaxKind;
    function add(spec, type, node) {
        if (!spec || !ts.isStringLiteralLike(spec))
            return;
        const line = ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
        result.imports.push({ ref: spec.text, type: !!type, line });
    }
    function onlyTypes(group) {
        return !!(group?.elements?.length && group.elements.every((el) => el.isTypeOnly));
    }
    const has = (node, modifier) => !!node.modifiers?.some((m) => m.kind === modifier);
    const binary = (node) => node?.kind === k.BinaryExpression &&
        node.operatorToken.kind !== k.CommaToken &&
        !(node.operatorToken.kind >= k.FirstAssignment && node.operatorToken.kind <= k.LastAssignment);
    const record = scoreKeeper(result);
    let cognitive = 0;
    function visit(node, depth = 0, parent) {
        let nested = depth, outer;
        switch (node.kind) {
            case k.ImportDeclaration: {
                const c = node.importClause;
                add(node.moduleSpecifier, c?.isTypeOnly || (!c?.name && onlyTypes(c?.namedBindings)), node);
                break;
            }
            case k.ImportEqualsDeclaration:
                add(node.moduleReference.expression, node.isTypeOnly, node);
                break;
            case k.ExportDeclaration:
                add(node.moduleSpecifier, node.isTypeOnly || onlyTypes(node.exportClause), node);
                break;
            case k.ImportType:
                add(node.argument.literal, true, node);
                break;
            case k.CallExpression:
                if (node.expression.kind === k.ImportKeyword ||
                    (ts.isIdentifier(node.expression) && node.expression.text === 'require')) {
                    add(node.arguments[0], false, node);
                }
                else {
                    const callee = node.expression.getText(ast);
                    remember(result, 'calls', callee);
                    if (stateMethods.has(node.expression.name?.text ?? node.expression.text)) {
                        result.leaks++;
                        remember(result, 'writes', callee);
                    }
                }
                break;
            case k.ClassDeclaration:
            case k.InterfaceDeclaration:
            case k.TypeAliasDeclaration:
            case k.EnumDeclaration:
                if (node.kind !== k.EnumDeclaration)
                    remember(result, 'definitions', node.name?.text);
                if (node.kind === k.InterfaceDeclaration || node.kind === k.TypeAliasDeclaration || has(node, k.AbstractKeyword)) {
                    result.abstracts++;
                    result.declarations++;
                }
                else if (node.kind === k.ClassDeclaration && has(node, k.ExportKeyword))
                    result.declarations++;
                result.symbols++;
                break;
            case k.FunctionExpression:
            case k.ArrowFunction:
                nested++;
                result.symbols++;
                break;
            case k.FunctionDeclaration:
            case k.MethodDeclaration:
            case k.Constructor:
            case k.GetAccessor:
            case k.SetAccessor:
                if (!node.body || node.asteriskToken)
                    break;
                remember(result, 'definitions', node.name?.text);
                if (node.kind === k.FunctionDeclaration && has(node, k.ExportKeyword))
                    result.declarations++;
                outer = cognitive;
                cognitive = 0;
                if (node.kind !== k.GetAccessor && node.kind !== k.SetAccessor)
                    result.symbols++;
                break;
            case k.VariableDeclarationList:
                if (!(node.flags & ts.NodeFlags.Const))
                    result.mutable += node.declarations.length;
                break;
            case k.CaseClause:
            case k.DoStatement:
                result.complexity++;
                break;
            case k.SwitchStatement:
                cognitive += 1 + depth;
                nested++;
                break;
            case k.IfStatement:
            case k.ForStatement:
            case k.ForInStatement:
            case k.ForOfStatement:
            case k.WhileStatement:
            case k.CatchClause:
            case k.ConditionalExpression:
                result.complexity++;
                if (parent?.kind === k.IfStatement && parent.elseStatement === node) {
                    cognitive++;
                }
                else {
                    cognitive += 1 + depth;
                    nested++;
                }
                if (node.elseStatement)
                    cognitive++;
                break;
            case k.BinaryExpression: {
                const op = node.operatorToken.kind;
                if ([k.AmpersandAmpersandToken, k.BarBarToken, k.QuestionQuestionToken].includes(op))
                    result.complexity++;
                if (op >= k.FirstAssignment && op <= k.LastAssignment) {
                    if (ts.isPropertyAccessExpression(node.left)) {
                        const target = node.left.getText(ast);
                        if (Buffer.byteLength(target) <= 96) {
                            if (/^(window|globalThis)\./.test(target))
                                result.leaks++;
                            remember(result, 'writes', target);
                        }
                    }
                }
                else if (binary(node) && !binary(parent)) {
                    if (/&&|\|\|| and | or /.test(node.getText(ast)))
                        cognitive++;
                }
                break;
            }
        }
        ts.forEachChild(node, (child) => visit(child, nested, node));
        if (outer !== undefined) {
            record(cognitive, true);
            cognitive = outer;
        }
    }
    visit(ast);
    record(cognitive);
    result.astEngine = 'typescript';
}
// 这些语言用标识符导入模块。先屏蔽字符串和注释，保留原始行号与缩进。
function identifierSource(text, lang) {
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
// 无语法树时用花括号或缩进记录函数和控制块。每个函数单独统计，避免小函数累加。
function ruleMetrics(result, script) {
    const lang = result.language;
    const record = scoreKeeper(result);
    const stack = [];
    let depth = 0, score = 0;
    function close() {
        const frame = stack.pop();
        if (!frame)
            return;
        depth = frame.depth;
        if (frame.score !== undefined) {
            record(score, true);
            score = frame.score;
        }
    }
    function finish() {
        while (stack.length)
            close();
        record(score);
    }
    function measure(line, indent) {
        const code = lang === 'Python' ? line :
            line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\x60(?:\\.|[^\x60\\])*\x60|\/\/.*$/g, ' ');
        if (!stack.length && (lang === 'Kotlin' || lang === 'Java' || lang === 'C#')) {
            const pkg = code.match(/^(?:package|namespace)\s+([\w.]+)/)?.[1];
            if (pkg)
                result.packageName = pkg;
            const symbol = code.match(/\b(?:class|enum|interface|record|struct|object|typealias|fun|val|var)\s+(\w+)/)?.[1];
            if (symbol)
                (result.packageSymbols ??= new Set()).add(symbol);
        }
        const declaration = code.match(/\b(def|fn|fun|func|function|class|interface|struct|trait|enum|record|protocol|typealias|type|const|let|var)\s+([\w$]+)/);
        const name = declaration?.[2];
        if (!script)
            remember(result, 'definitions', name);
        const work = lang === 'Python' ? code.split('#', 1)[0] : code;
        for (const [, target, op] of work.matchAll(/\b([\w$]+(?:(?:\.|::)[\w$]+)*)(?:\s*(\(|[+*/-]?=(?![=>])))?/g)) {
            if (!op || target.length > 96)
                continue;
            if (op === '(') {
                if (target === name)
                    continue;
                remember(result, 'calls', target);
                if (stateMethods.has(target.split(/[.:]/).at(-1))) {
                    result.leaks++;
                    remember(result, 'writes', target);
                }
            }
            else if (target.includes('.') || target.includes('::')) {
                if (/^(window|globalThis)\.|::/.test(target))
                    result.leaks++;
                remember(result, 'writes', target);
            }
        }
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
        }
        else {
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
            if (lang === 'Rust' && (/\bunsafe\s*\{/.test(code) ||
                /\bstatic\s+(?:mut\s+|\w+\s*:\s*(?:Mutex|RwLock|RefCell|Atomic))/.test(code)))
                result.leaks++;
            if ((lang === 'C++' || lang === 'C') && /\bvirtual\b[^;{}]+=\s*0\s*;/.test(code)) {
                result.abstracts++;
                result.declarations++;
            }
            if ((lang === 'C++' || lang === 'C') && !stack.length &&
                /^(?:static\s+)?(?!const\b|constexpr\b)(?:int|long|float|double|bool|char|size_t|uint\d+_t|int\d+_t|std::\w+)\s+\w+\s*=/.test(code)) {
                result.leaks++;
            }
        }
        if (lang === 'Python') {
            while (stack.length && (stack.at(-1).indent ?? 0) >= indent)
                close();
            if (/^(?:async\s+)?def\s+/.test(work)) {
                stack.push({ depth, score, indent });
                score = 0;
            }
            else if (/^(?:async\s+)?(?:if|for|while|except)\b/.test(work)) {
                stack.push({ depth, indent });
                score += ++depth;
            }
            else if (/^(?:else|elif)\b/.test(work))
                score++;
            if (/\b(?:and|or)\b/.test(work))
                score++;
            if (/^(?:global|nonlocal)\s/.test(work))
                result.leaks++;
            return;
        }
        let block, lastOp;
        if (['Java', 'C', 'C++'].includes(lang) && /\b\w+\s+\w+\s*\([^();{}]*\)\s*\{/.test(work))
            block = 'function';
        for (const match of code.matchAll(/(?<![.#])\b(?:function|func|fn|fun|init|deinit|guard|else\s+if|else|if|switch|for|while|catch|except|when|elif|loop|match|goto)\b|=>|&&|\|\||(?<=\s)\?(?=\s)|[{};]/g)) {
            const token = match[0];
            if (token === '{') {
                if (block === 'function') {
                    stack.push({ depth, score });
                    score = depth = 0;
                }
                else {
                    stack.push({ depth });
                    if (block && block !== 'else')
                        depth++;
                }
                block = lastOp = undefined;
            }
            else if (token === '}') {
                close();
                block = lastOp = undefined;
            }
            else if (token === ';') {
                block = lastOp = undefined;
            }
            else if (/^(?:function|func|fn|fun|init|deinit)$/.test(token)) {
                block = 'function';
            }
            else if (token === '=>') {
                if (script)
                    block = 'closure';
            }
            else if (token === '&&' || token === '||') {
                if (!lastOp)
                    score++;
                lastOp = token;
            }
            else if (token === 'goto') {
                score++;
            }
            else if (/^el/.test(token)) {
                if (block !== 'guard')
                    score += token.startsWith('else ') ? 2 : 1;
                block = 'else';
            }
            else {
                score += depth + 1;
                block = token;
            }
        }
    }
    return { measure, finish };
}
function analyzeRules(text, result) {
    const lang = result.language;
    if (['JSON', 'Markdown', 'TOML', 'XML', 'YAML'].includes(lang))
        return;
    const script = jsLanguages.has(lang) || lang === 'Svelte' || lang === 'Vue';
    const { measure, finish } = ruleMetrics(result, script);
    const source = hashComment.has(lang) ? text : text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
    const lines = source.split(/\r?\n/);
    let goGroup = false, pending, pythonGroup;
    for (const [i, raw] of lines.entries()) {
        const s = raw.trim();
        if (!s || s.startsWith('//') || (hashComment.has(lang) && s.startsWith('#')))
            continue;
        measure(s, raw.length - raw.trimStart().length);
        const add = (ref, type = false) => { if (ref)
            result.imports.push({ ref, type, line: i + 1 }); };
        let m;
        if (script) {
            const chunk = s.replace(/\s+\/\/.*$/, '');
            if (/^(?:import|export)\s+(?:type\s+)?(?:\w+\s*,\s*)?\{/.test(chunk))
                pending = { text: '', line: i + 1 };
            if (pending)
                pending.text += ' ' + chunk;
            const declaration = pending ? pending.text.trim() : chunk;
            if (!pending || /}/.test(chunk) || pending.text.length > 16384) {
                m = /^(?:import|export)\s+(?:(type)\s+)?(?:([^;'"]*?)\bfrom\s*)?['"]([^'"]+)['"]/.exec(declaration);
                if (m) {
                    const parts = m[2]?.trim().match(/^\{(.*)\}$/)?.[1].split(',').filter(part => part.trim());
                    const type = !!m[1] || !!(parts?.length && parts.every(part => /^\s*type\s+\w/.test(part)));
                    result.imports.push({ ref: m[3], type, line: pending?.line ?? i + 1 });
                }
                pending = undefined;
            }
            for (const call of chunk.matchAll(/\b(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
                add(call[1], /^(?:export\s+)?type\s+\w+\s*=/.test(chunk));
            }
        }
        else if (lang === 'Python') {
            const chunk = s.split('#', 1)[0].trimEnd();
            m = /^from\s+([\w.]+)\s+import\s+(.+)/.exec(chunk);
            if (m || pythonGroup) {
                const prefix = m?.[1] ?? pythonGroup;
                const body = m?.[2] ?? chunk;
                for (const item of body.split(',')) {
                    const name = item.match(/[\w*]+/)?.[0];
                    if (name)
                        add(prefix + (prefix.endsWith('.') ? '' : '.') + name);
                }
                pythonGroup = (pythonGroup || body.includes('(')) && !body.includes(')') ? prefix : undefined;
            }
            else if (/^import\s/.test(chunk)) {
                for (const item of chunk.slice(7).split(','))
                    add(item.trim().match(/^[\w.]+/)?.[0]);
            }
        }
        else if (lang === 'Go') {
            if (goGroup || /^import\b/.test(s)) {
                const chunk = s.split('//', 1)[0];
                for (const spec of chunk.matchAll(/["\x60]([^"\x60]+)["\x60]/g))
                    add(spec[1]);
                goGroup = (goGroup || chunk.includes('(')) && !chunk.includes(')');
            }
        }
        else if (lang === 'Rust') {
            const chunk = s.split('//', 1)[0];
            const directive = /^(?:pub(?:\([^)]*\))?\s+)?(use|mod)\s+(.+)/.exec(chunk);
            if (directive?.[1] === 'mod') {
                const external = /^(\w+)\s*;/.exec(directive[2]);
                if (external)
                    add('self::' + external[1]);
                continue;
            }
            m = directive;
            if (m || pending) {
                if (m)
                    pending = { text: m[2], line: i + 1 };
                else
                    pending.text += ' ' + chunk;
                if (pending.text.includes(';')) {
                    rustImports(pending.text.split(';', 1)[0], ref => {
                        result.imports.push({ ref, type: false, line: pending.line });
                    });
                    pending = undefined;
                }
                else if (pending.text.length > 16384)
                    pending = undefined;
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
                if (phpUse[2]) {
                    for (const item of phpUse[2].split(',')) {
                        const sub = item.trim().split(/\s+as\s+/i, 1)[0].replaceAll('\\', '/');
                        if (sub)
                            add(base + '/' + sub);
                    }
                }
                else
                    add(base);
            }
            else {
                add(s.match(/^(?:require(?:_once)?|include(?:_once)?)\s*\(?\s*['"]?([\w./-]+)/)?.[1]);
            }
        }
        else if (lang === 'Shell' || lang === 'Ruby' || lang === 'Lua') {
            add(s.match(/^(?:source|\.|require(?:_relative|_once)?|include(?:_once)?)\s*\(?\s*['"]?([\w./-]+)/)?.[1]);
        }
        else if (lang === 'C#') {
            add(s.match(/^(?:global\s+)?using\s+(?:static\s+)?(?:\w+\s*=\s*)?([\w.]+)\s*;/)?.[1]);
        }
        result.complexity += s.match(/\b(?:if|elif|for|while|case|catch|except|guard|when)\b|&&|\|\|/g)?.length || 0;
        if (/\b(?:def|fn|fun|func|function|class|interface|struct|trait|enum|record|protocol|typealias)\s+\w|=>/.test(s))
            result.symbols++;
        if (/\b(?:var|mut)\s+\w/.test(s) || (script && /\blet\s+\w/.test(s)))
            result.mutable++;
    }
    finish();
}
function readConfig(file, text) {
    const name = path.basename(file);
    if (!/^(?:package|(?:js|ts)config(?:\.[\w-]+)?)\.json$/.test(name))
        return;
    try {
        const data = ts ? ts.parseConfigFileTextToJson(file, text).config : JSON.parse(text);
        if (name === 'package.json') {
            if (typeof data?.name !== 'string')
                return;
            const entries = {};
            const exports = data.exports;
            function target(value, depth = 0) {
                if (typeof value === 'string')
                    return value;
                if (!value || depth > 3)
                    return;
                for (const key of ['source', 'import', 'default', 'require', 'types']) {
                    const out = target(value[key], depth + 1);
                    if (out)
                        return out;
                }
            }
            if (exports && typeof exports === 'object') {
                for (const [key, val] of Object.entries(exports)) {
                    if (key.startsWith('.'))
                        entries[key] = target(val);
                }
            }
            entries['.'] ??= target(exports) || target(data.module) || target(data.main);
            return { name: data.name, entries };
        }
        const opts = data?.compilerOptions;
        if (opts?.paths && typeof opts.paths === 'object') {
            return { aliases: opts.paths, base: typeof opts.baseUrl === 'string' ? opts.baseUrl : '.' };
        }
    }
    catch { /* 允许编辑中的不完整配置 */ }
}
export function analyze(file, text, budget) {
    const language = languageOf(file) || 'Text';
    const loc = sourceLines(text.split(/\r?\n/), language);
    const metrics = {
        complexity: loc ? 1 : 0, symbols: 0, mutable: 0, cognitive: 0,
        cognitivePeak: 0, cognitiveTotal: 0, abstracts: 0, declarations: 0, leaks: 0,
    };
    const result = { language, loc, ...metrics, imports: [] };
    if (language === 'JSON') {
        const config = readConfig(file, text);
        if (config)
            result.config = config;
    }
    const decision = selectAstBudget(language, text, budget);
    if (decision.skip)
        return result;
    const structured = structuredLanguages.has(language) && decision.allowAst;
    if (!structured && decision.truncateBytes) {
        try {
            text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(text).subarray(0, decision.truncateBytes));
        }
        catch {
            return result;
        }
    }
    if (ts && structured && jsLanguages.has(language)) {
        try {
            analyzeScript(file, text, result);
            return result;
        }
        catch {
            for (const key of ['definitions', 'calls', 'writes'])
                delete result[key];
            Object.assign(result, metrics, { imports: [] });
        }
    }
    if (decision.allowAst && analyzeWithTreeSitter(language, text, result, remember)) {
        return result;
    }
    if (['Python', 'Swift', 'Kotlin', 'Java'].includes(language))
        text = identifierSource(text, language);
    analyzeRules(text, result);
    if (!structured) {
        lineScore(text, result);
        result.astEngine = decision.reason === 'budget-exhausted' ? 'budget-line' : 'rules';
    }
    else {
        result.astEngine = 'rules';
    }
    return result;
}
const webExt = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.json'];
const extByLanguage = {
    Python: ['.py', '.pyi'], Java: ['.java'], Kotlin: ['.kt', '.java'], Scala: ['.scala', '.java'],
    Swift: ['.swift'], Rust: ['.rs'], Ruby: ['.rb'], CSS: ['.css', '.scss', '.less'],
    Lua: ['.lua'], 'C#': ['.cs'], Shell: ['.sh'], PHP: ['.php'], Dart: ['.dart'],
};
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
const commonNames = new Set(['types', 'utils', 'error', 'proto', 'common', 'config', 'errors',
    'tokens', 'camera', 'schema', 'constants', 'palette', 'i18n']);
const ignoredReceivers = new Set(['mod', 'lib', 'api', 'main', 'test', 'index', 'types', 'utils',
    'state', 'store', 'hooks', 'tests', 'config', 'client', 'common', 'shared', 'errors', 'helpers', 'constants']);
function classifyReference(from, to, ref, source, target) {
    const stem = path.basename(to, path.extname(to));
    const common = commonNames.has(stem.toLowerCase());
    const internal = !common && path.dirname(from) !== path.dirname(to) &&
        /super::super::|\/(?:internal|private)\//.test(ref);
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
// 路径解析完全基于传入快照，不访问宿主文件系统。历史快照与工作区走同一路径。
export function resolveImports(files) {
    const modules = new Map();
    const aliases = new Map();
    const swift = new Map();
    const suffixes = new Map();
    const packageMembers = new Map();
    const edges = [];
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
            aliases.get(dir).push([
                path.join(dir, config.base || '.'),
                Object.entries(config.aliases).sort((a, b) => b[0].length - a[0].length),
            ]);
        }
        if (language === 'Swift') {
            const name = file.match(/(?:^|\/)Sources\/([^/]+)\//)?.[1];
            if (name) {
                const old = swift.get(name);
                if (!old || file.split('/').length < old.split('/').length ||
                    (file.split('/').length === old.split('/').length && file < old))
                    swift.set(name, file);
            }
        }
        if (['Java', 'Scala', 'Kotlin', 'Go', 'C', 'C++', 'Objective-C', 'C#', 'PHP', 'Ruby'].includes(language)) {
            const key = language === 'Go' ? dir : file;
            for (let index = 0; index >= 0;) {
                const suffix = key.slice(index);
                const old = suffixes.get(suffix);
                if (!old || file < old)
                    suffixes.set(suffix, file);
                const sep = key.indexOf('/', index);
                index = sep < 0 ? -1 : sep + 1;
            }
        }
    }
    function resolve(from, language, ref, dirs) {
        const dir = dirs[0];
        const ext = extByLanguage[language] || webExt;
        function lookup(candidate) {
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
        if (language === 'Swift')
            return swift.get(ref.split('.')[0]);
        if (language === 'Python') {
            const depth = ref.match(/^\.+/)?.[0].length || 0;
            const parts = ref.slice(depth).split('.');
            const roots = depth ? [dirs[depth - 1]] : ['.', 'src', dir];
            for (const root of roots) {
                if (!root)
                    continue;
                const key = path.join(root, ...parts);
                const found = lookup(key) || (parts.length > 1 ? lookup(path.dirname(key)) : undefined);
                if (found)
                    return found;
            }
            return;
        }
        if (language === 'Rust') {
            const parts = ref.split('::');
            const filename = path.basename(from, '.rs');
            const self = ['main', 'lib', 'mod'].includes(filename) ? dir : path.join(dir, filename);
            let root = self;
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
                    return found;
                parts.pop();
            }
            return;
        }
        if (language === 'Go') {
            const parts = ref.split('/');
            while (parts.length) {
                const found = suffixes.get(parts.join('/'));
                if (found?.endsWith('.go'))
                    return found;
                parts.shift();
            }
            return;
        }
        if (['Java', 'Kotlin', 'Scala', 'C#'].includes(language)) {
            const parts = ref.split('.');
            while (parts.length) {
                if (language === 'Java' || language === 'Kotlin' || language === 'C#') {
                    const key = parts.join('.');
                    if (packageMembers.has(key))
                        return packageMembers.get(key) ?? undefined;
                }
                const key = parts.join('/');
                for (const s of ext)
                    if (suffixes.has(key + s))
                        return suffixes.get(key + s);
                parts.pop();
            }
            return;
        }
        if (['C', 'C++', 'Objective-C'].includes(language))
            return lookup(path.join(dir, ref)) || suffixes.get(ref);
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
                    if (suffixes.has(key + s))
                        return suffixes.get(key + s);
                parts.shift();
            }
            return;
        }
        if (['Shell', 'Zig', 'Dart', 'Lua', 'CSS'].includes(language)) {
            return lookup(path.join(dir, ref)) || lookup(ref);
        }
        for (const d of dirs) {
            for (const [base, patterns] of aliases.get(d) || []) {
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
        const tokens = ref.split('/');
        const name = tokens.splice(0, ref.startsWith('@') ? 2 : 1).join('/');
        const pkg = modules.get(name);
        const sub = tokens.join('/');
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
                        const index = lookup(path.join(pkg.dir, 'src/index')) || lookup(path.join(pkg.dir, 'index'));
                        return { to: found, manifestEntry: true, index };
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
                memo.set(key, resolve(from, language, ref, dirs));
            const resolved = memo.get(key);
            const targets = typeof resolved === 'object' && resolved?.manifestEntry
                ? [resolved.to, resolved.index]
                : [typeof resolved === 'string' ? resolved : undefined];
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
            Object.assign(edge, {
                routeWeight: 2 + (edge === representative ? calls + writes : 0), secondary, strong,
            });
    }
    return edges;
}
