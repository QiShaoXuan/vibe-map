// 多语言代码静态分析入口：负责语言识别、TypeScript AST 扫描与三层分析管线调度。
import { createRequire } from 'node:module';
import { posix as path } from 'node:path';
import { selectAstBudget } from "./budget.js";
import { analyzeWithTreeSitter } from "./treesitter.js";
import { analyzeRules, identifierSource, jsLanguages, lineScore, remember, scoreKeeper, sourceLines, stateMethods } from "./analyzer-rules.js";
export { createBudget, selectAstBudget, AST_LANGUAGE_MASK, inAstLanguageMask } from "./budget.js";
export { initTreeSitter, registerTreeSitterParser, loadedTreeSitterLanguages } from "./treesitter.js";
export { resolveImports } from "./import-resolver.js";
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
const structuredLanguages = new Set([...jsLanguages, 'Rust', 'Python', 'Go', 'Java', 'C', 'C++']);
function addImportSpec(c, spec, type, node) {
    if (!spec || !ts.isStringLiteralLike(spec))
        return;
    const line = c.ast.getLineAndCharacterOfPosition(node.getStart(c.ast)).line + 1;
    c.result.imports.push({ ref: spec.text, type: !!type, line });
}
function onlyTypes(group) {
    return !!(group?.elements?.length && group.elements.every((el) => el.isTypeOnly));
}
function isNonAssignBinary(node, k) {
    return node?.kind === k.BinaryExpression &&
        node.operatorToken.kind !== k.CommaToken &&
        !(node.operatorToken.kind >= k.FirstAssignment && node.operatorToken.kind <= k.LastAssignment);
}
function handleBinaryExpr(c, node, parent) {
    const { k, ast, result } = c, op = node.operatorToken.kind;
    if ([k.AmpersandAmpersandToken, k.BarBarToken, k.QuestionQuestionToken].includes(op))
        result.complexity++;
    if (op >= k.FirstAssignment && op <= k.LastAssignment) {
        if (!ts.isPropertyAccessExpression(node.left))
            return;
        const target = node.left.getText(ast);
        if (Buffer.byteLength(target) <= 96) {
            if (/^(window|globalThis)\./.test(target))
                result.leaks++;
            remember(result, 'writes', target);
        }
    }
    else if (isNonAssignBinary(node, k) && !isNonAssignBinary(parent, k)) {
        if (/&&|\|\|| and | or /.test(node.getText(ast)))
            c.cognitive++;
    }
}
function visitImportOrCall(c, node) {
    const { k, ast, result } = c;
    if (node.kind === k.ImportDeclaration) {
        const ic = node.importClause;
        addImportSpec(c, node.moduleSpecifier, ic?.isTypeOnly || (!ic?.name && onlyTypes(ic?.namedBindings)), node);
        return true;
    }
    if (node.kind === k.ImportEqualsDeclaration) {
        addImportSpec(c, node.moduleReference.expression, node.isTypeOnly, node);
        return true;
    }
    if (node.kind === k.ExportDeclaration) {
        addImportSpec(c, node.moduleSpecifier, node.isTypeOnly || onlyTypes(node.exportClause), node);
        return true;
    }
    if (node.kind === k.ImportType) {
        addImportSpec(c, node.argument.literal, true, node);
        return true;
    }
    if (node.kind !== k.CallExpression)
        return false;
    if (node.expression.kind === k.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require')) {
        addImportSpec(c, node.arguments[0], false, node);
    }
    else {
        const callee = node.expression.getText(ast);
        remember(result, 'calls', callee);
        if (stateMethods.has(node.expression.name?.text ?? node.expression.text)) {
            result.leaks++;
            remember(result, 'writes', callee);
        }
    }
    return true;
}
function visitDeclOrControl(c, node, depth, parent) {
    const { k, result } = c;
    const has = (mod) => !!node.modifiers?.some((m) => m.kind === mod);
    if ([k.ClassDeclaration, k.InterfaceDeclaration, k.TypeAliasDeclaration, k.EnumDeclaration].includes(node.kind)) {
        if (node.kind !== k.EnumDeclaration)
            remember(result, 'definitions', node.name?.text);
        if (node.kind === k.InterfaceDeclaration || node.kind === k.TypeAliasDeclaration || has(k.AbstractKeyword)) {
            result.abstracts++;
            result.declarations++;
        }
        else if (node.kind === k.ClassDeclaration && has(k.ExportKeyword))
            result.declarations++;
        result.symbols++;
        return { nested: depth };
    }
    if (node.kind === k.FunctionExpression || node.kind === k.ArrowFunction) {
        result.symbols++;
        return { nested: depth + 1 };
    }
    if ([k.FunctionDeclaration, k.MethodDeclaration, k.Constructor, k.GetAccessor, k.SetAccessor].includes(node.kind)) {
        if (!node.body || node.asteriskToken)
            return { nested: depth };
        remember(result, 'definitions', node.name?.text);
        if (node.kind === k.FunctionDeclaration && has(k.ExportKeyword))
            result.declarations++;
        const outer = c.cognitive;
        c.cognitive = 0;
        if (node.kind !== k.GetAccessor && node.kind !== k.SetAccessor)
            result.symbols++;
        return { nested: depth, outer };
    }
    if (node.kind === k.VariableDeclarationList) {
        if (!(node.flags & ts.NodeFlags.Const))
            result.mutable += node.declarations.length;
        return { nested: depth };
    }
    if (node.kind === k.CaseClause || node.kind === k.DoStatement) {
        result.complexity++;
        return { nested: depth };
    }
    if (node.kind === k.SwitchStatement) {
        c.cognitive += 1 + depth;
        return { nested: depth + 1 };
    }
    if ([k.IfStatement, k.ForStatement, k.ForInStatement, k.ForOfStatement, k.WhileStatement, k.CatchClause, k.ConditionalExpression].includes(node.kind)) {
        result.complexity++;
        let nested = depth;
        if (parent?.kind === k.IfStatement && parent.elseStatement === node)
            c.cognitive++;
        else {
            c.cognitive += 1 + depth;
            nested++;
        }
        if (node.elseStatement)
            c.cognitive++;
        return { nested };
    }
    if (node.kind === k.BinaryExpression)
        handleBinaryExpr(c, node, parent);
    return { nested: depth };
}
function visitScriptNode(c, node, depth = 0, parent) {
    const { nested, outer } = visitImportOrCall(c, node) ? { nested: depth, outer: undefined } : visitDeclOrControl(c, node, depth, parent);
    ts.forEachChild(node, (child) => visitScriptNode(c, child, nested, node));
    if (outer !== undefined) {
        c.record(c.cognitive, true);
        c.cognitive = outer;
    }
}
function analyzeScript(file, text, result) {
    const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
    const ctx = { ast, k: ts.SyntaxKind, result, record: scoreKeeper(result), cognitive: 0 };
    visitScriptNode(ctx, ast);
    ctx.record(ctx.cognitive);
    result.astEngine = 'typescript';
}
function resolveExportTarget(value, depth = 0) {
    if (typeof value === 'string')
        return value;
    if (!value || depth > 3)
        return;
    for (const key of ['source', 'import', 'default', 'require', 'types']) {
        const out = resolveExportTarget(value[key], depth + 1);
        if (out)
            return out;
    }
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
            const entries = {}, exports = data.exports;
            if (exports && typeof exports === 'object') {
                for (const [key, val] of Object.entries(exports))
                    if (key.startsWith('.'))
                        entries[key] = resolveExportTarget(val);
            }
            entries['.'] ??= resolveExportTarget(exports) || resolveExportTarget(data.module) || resolveExportTarget(data.main);
            return { name: data.name, entries };
        }
        const opts = data?.compilerOptions;
        if (opts?.paths && typeof opts.paths === 'object')
            return { aliases: opts.paths, base: typeof opts.baseUrl === 'string' ? opts.baseUrl : '.' };
    }
    catch { /* 允许编辑中的不完整配置 */ }
}
export function analyze(file, text, budget) {
    const language = languageOf(file) || 'Text';
    const loc = sourceLines(text.split(/\r?\n/), language);
    const metrics = { complexity: loc ? 1 : 0, symbols: 0, mutable: 0, cognitive: 0, cognitivePeak: 0, cognitiveTotal: 0, abstracts: 0, declarations: 0, leaks: 0 };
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
    if (decision.allowAst && analyzeWithTreeSitter(language, text, result, remember))
        return result;
    if (['Python', 'Swift', 'Kotlin', 'Java'].includes(language))
        text = identifierSource(text, language);
    analyzeRules(text, result);
    if (!structured) {
        lineScore(text, result);
        result.astEngine = decision.reason === 'budget-exhausted' ? 'budget-line' : 'rules';
    }
    else
        result.astEngine = 'rules';
    return result;
}
