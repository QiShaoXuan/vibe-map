// 零依赖 TypeScript 类型检查与浏览器端构建脚本。
// 自动查找本地或 VS Code 内置的 TypeScript 编译器，执行类型检查并将浏览器所需模块
// （shared / scoring / city / render / ui）编译输出到 dist/public/。
import { createRequire } from 'node:module'
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)

function loadTypeScript(): typeof import('typescript') {
  const candidates = [
    process.env.TS_LIB,
    'typescript',
    '/Applications/Visual Studio Code.app/Contents/Resources/app/extensions/node_modules/typescript/lib/typescript.js',
    '/usr/share/code/resources/app/extensions/node_modules/typescript/lib/typescript.js',
  ]
  for (const id of candidates) {
    if (!id) continue
    try {
      const api = require(id)
      if (api?.createProgram) return api
    } catch { /* 继续尝试下一个候选路径 */ }
  }
  throw new Error('未找到 TypeScript 编译器，请安装 typescript 或设置 TS_LIB 环境变量')
}

const ts = loadTypeScript()
const mode = process.argv.includes('--check') ? 'check' : 'build'

function reportDiagnostics(diagnostics: readonly import('typescript').Diagnostic[]): boolean {
  if (!diagnostics.length) return true
  const host: import('typescript').FormatDiagnosticsHost = {
    getCurrentDirectory: () => root,
    getCanonicalFileName: f => f,
    getNewLine: () => '\n',
  }
  console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, host))
  return false
}

const configPath = join(root, 'tsconfig.json')
const configFile = ts.readConfigFile(configPath, ts.sys.readFile)
if (configFile.error) {
  reportDiagnostics([configFile.error])
  process.exit(1)
}

if (mode === 'check') {
  const parsed = ts.parseJsonConfigFileContent(
    configFile.config,
    ts.sys,
    root,
    { noEmit: true },
    configPath
  )
  const program = ts.createProgram(parsed.fileNames, parsed.options)
  const diagnostics = ts.getPreEmitDiagnostics(program)
  if (!reportDiagnostics(diagnostics)) process.exit(1)
  console.log(`TypeScript 类型检查通过（${parsed.fileNames.length} 个文件，TS ${ts.version}）`)
  process.exit(0)
}

// 浏览器端仅需编译前端与共享纯模块，不输出 server / analysis 到公开静态目录。
const clientConfig = {
  ...configFile.config,
  include: [
    'src/shared/**/*.ts',
    'src/scoring/**/*.ts',
    'src/city/**/*.ts',
    'src/render/**/*.ts',
    'src/ui/**/*.ts',
  ],
  exclude: ['dist', 'node_modules', 'tests'],
}
const outDir = join(root, 'dist', 'public')
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

const parsed = ts.parseJsonConfigFileContent(
  clientConfig,
  ts.sys,
  root,
  { outDir, rootDir: join(root, 'src'), noEmit: false },
  configPath
)
const program = ts.createProgram(parsed.fileNames, parsed.options)
const emitResult = program.emit()
const diagnostics = ts.getPreEmitDiagnostics(program).concat(emitResult.diagnostics)
if (!reportDiagnostics(diagnostics) || emitResult.emitSkipped) process.exit(1)

// 复制前端静态页面与样式表到 dist/public/ui/ 及根目录入口。
const uiSrc = join(root, 'src', 'ui')
const uiDest = join(outDir, 'ui')
mkdirSync(uiDest, { recursive: true })
for (const asset of ['index.html', 'style.css', 'inspector.css', 'reader.css', 'guide.css']) {
  const from = join(uiSrc, asset)
  if (existsSync(from)) cpSync(from, join(uiDest, asset))
}

console.log(`已构建浏览器产物至 dist/public/（${parsed.fileNames.length} 个 TS 模块，TS ${ts.version}）`)
