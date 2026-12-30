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

// 同时编译两套零依赖 ESM 产物：
// 1) dist/public/：浏览器端静态资源与纯前端模块（不暴露 server / analysis）
// 2) dist/{shared,analysis,scoring,city,render,server}/：Node 服务端与 CLI 产物（使 npx 在 node_modules 内直接运行纯 JS）
const distRoot = join(root, 'dist')
rmSync(distRoot, { recursive: true, force: true })

const clientOutDir = join(distRoot, 'public')
mkdirSync(clientOutDir, { recursive: true })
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
const clientParsed = ts.parseJsonConfigFileContent(
  clientConfig,
  ts.sys,
  root,
  { outDir: clientOutDir, rootDir: join(root, 'src'), noEmit: false },
  configPath
)
const clientProgram = ts.createProgram(clientParsed.fileNames, clientParsed.options)
const clientEmit = clientProgram.emit()
const clientDiags = ts.getPreEmitDiagnostics(clientProgram).concat(clientEmit.diagnostics)
if (!reportDiagnostics(clientDiags) || clientEmit.emitSkipped) process.exit(1)

const serverConfig = {
  ...configFile.config,
  include: [
    'src/shared/**/*.ts',
    'src/analysis/**/*.ts',
    'src/scoring/**/*.ts',
    'src/city/**/*.ts',
    'src/render/camera.ts',
    'src/server/**/*.ts',
  ],
  exclude: ['dist', 'node_modules', 'tests'],
}
const serverParsed = ts.parseJsonConfigFileContent(
  serverConfig,
  ts.sys,
  root,
  { outDir: distRoot, rootDir: join(root, 'src'), noEmit: false },
  configPath
)
const serverProgram = ts.createProgram(serverParsed.fileNames, serverParsed.options)
const serverEmit = serverProgram.emit()
const serverDiags = ts.getPreEmitDiagnostics(serverProgram).concat(serverEmit.diagnostics)
if (!reportDiagnostics(serverDiags) || serverEmit.emitSkipped) process.exit(1)

// 复制前端静态页面与样式表到 dist/public/ui/。
const uiSrc = join(root, 'src', 'ui')
const uiDest = join(clientOutDir, 'ui')
mkdirSync(uiDest, { recursive: true })
for (const asset of ['index.html', 'style.css', 'inspector.css', 'reader.css', 'guide.css']) {
  const from = join(uiSrc, asset)
  if (existsSync(from)) cpSync(from, join(uiDest, asset))
}

console.log(`已构建产物至 dist/（浏览器 ${clientParsed.fileNames.length} 个模块 + 服务端 ${serverParsed.fileNames.length} 个模块，TS ${ts.version}）`)
