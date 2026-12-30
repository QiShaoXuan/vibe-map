import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, parser, resolveImports, supported } from '../../src/analysis/analyzer.ts'

function graph(fixture) {
  return resolveImports(new Map(Object.entries(fixture).map(([path, value]) => [path, analyze(path, value)])))
}

test('代码行数忽略空白、整行注释，忽略独占行块注释，保留含代码的行', () => {
  assert.equal(supported('App.tsx'), true)
  assert.equal(supported('Dockerfile.dev'), true)
  assert.equal(analyze('GNUmakefile', 'all:').language, 'Makefile')
  assert.equal(analyze('CMakeLists.txt', 'project(A)').language, 'CMake')
  assert.equal(analyze('Podfile', '').language, 'Ruby')
  assert.equal(analyze('sample.proto', '').language, 'Protobuf')
  assert.equal(supported('logo.png'), false)
  const code = [' ', '  // ignore', '/* ignored */', 'let a = 1 // ok', 'function f() {', '  if (a && b) a++', '}']
  const result = analyze('src/app.ts', code.join('\r\n'))
  assert.equal(result.language, 'TypeScript')
  assert.equal(result.loc, 4)
  assert.equal(analyze('main.ts','/* ok */ const x=1 /* also ok */\n /**/  ').loc,1)
  assert.equal(result.symbols, 1)
  assert.equal(result.mutable, 1)
  assert.equal(result.complexity, 3)
  assert.equal(analyze('src/app.ts', '// nothing\n').complexity, 0)
  assert.equal(analyze('m.py', '# comment\npass').loc, 1)
})

test('类型依赖、混合导入、重导出、动态引用保留原始行号', () => {
  const code = [
    '// import "ignore"',
    'import type {',
    '  Foo, Bar',
    '} from "./env.js";',
    'export { type A, type B } from "./env.js";',
    'import { type C, run } from "./env.js";',
    'import "./init";',
    'const x = require("./cjs");',
    'const y = import("./dynamic");',
    'type Z = import("./lib").Z;',
    'import(notStatic);',
    'import "node:path";',
  ]
  const edges = graph({
    'main.ts': code.join('\n'), 'env.ts': '', 'init/index.ts': '', 'cjs.cjs': '',
    'dynamic.tsx': '', 'lib/index.ts': '',
  })
  assert.deepEqual(edges.map(({from,to,type,line,kind})=>({from,to,type,line,kind})), [
    ['env.ts', true, 2], ['env.ts', true, 5], ['env.ts', false, 6],
    ['init/index.ts', false, 7], ['cjs.cjs', false, 8], ['dynamic.tsx', false, 9],
    ['lib/index.ts', true, 10],
  ].map(([to, type, line]) => ({ from: 'main.ts', to, type, line, kind: 1 })))
})

test('最外层二元表达式识别逻辑序列，赋值不吞掉右侧表达式', { skip: parser === 'rules' }, () => {
  assert.equal(analyze('a.ts','x = a && b || c').cognitive,1)
  assert.equal(analyze('a.ts','x = (a && b) || c').cognitive,2)
  assert.equal(analyze('a.ts','x = a ?? b').cognitive,0)
})

test('编译器区分字符串、注释和真实表达式', { skip: parser === 'rules' }, () => {
  const result = analyze('a.tsx', [
    'const s = "require(\'ignore\')";',
    '/* import("ignore") */',
    'export const A = () => <b>{import("./b")}</b>;',
  ].join('\n'))
  assert.deepEqual(result.imports, [{ ref: './b', type: false, line: 3 }])
})

test('TS 可变声明与全局写入分开统计，认知复杂度按函数结算', () => {
  const data = analyze('a.ts', [
    'export interface I {}', 'type Key = string', 'abstract class Base {}',
    'class Store extends Base {}', 'enum Kind { X }', 'export let current = 0',
    'export const label = "if (x) {} class Ignore {}"',
    'function f() {',
    '  let local = 1',
    '  if (a && b && c) {',
    '    for (const item of items) { if (item) run() }',
    '  }',
    '}',
    'function g() { if (b) return 2 }',
  ].join('\n'))
  assert.equal(data.cognitive, 7)
  assert.equal(data.cognitiveTotal, 8)
  assert.equal(data.leaks, 0)
  assert.equal(data.mutable, 2)
  assert.equal(analyze('a.ts', 'window.user.name = "a"\nglobalThis.ready = true\ncache.value = 2').leaks, 2)
  assert.equal(data.abstracts, 3)
  assert.equal(data.declarations, 3)
})

test('Swift 识别协议和共享属性，认知复杂度按行首控制词和缩进计分', () => {
  const data = analyze('App.swift', [
    'public protocol Client {}', 'typealias Id = String', 'private var count = 0',
    'final class Cache {', '  var size = 0', '  static var current: Id? = nil',
    '  static var total: Int { count }',
    '  func run() {',
    '    var local = 0',
    '    guard let value = current else { return }',
    '    if enabled { while active { step() } } // guard else',
    '  }',
    '  func stop() { if enabled { cancel() } }',
    '}',
  ].join('\n'))
  assert.equal(data.cognitive, 2)
  assert.equal(data.cognitiveTotal, 2)
  assert.equal(data.leaks, 2)
  assert.equal(data.abstracts, 1)
  assert.equal(data.declarations, 4)
})

test('抽象度分母按各语言的可见性与公开函数统计', () => {
  const cases = [
    ['foo.ts', 'export function run() {}\nfunction hidden() {}\nclass Private {}\ninterface View {}'],
    ['foo.rs', 'pub fn run() {}\nfn hidden() {}\ntrait View {}'],
    ['foo.go', 'func Run() {}\nfunc hidden() {}\ntype view interface {}'],
    ['foo.py', 'class View(Protocol): pass\ndef run(): pass'],
  ]
  for (const [file, text] of cases) {
    const metrics = analyze(file, text)
    assert.equal(metrics.abstracts, 1, file)
    assert.equal(metrics.declarations, 2, file)
  }
})

test('具名函数只累计超过 15 的部分再折半，顶层不参与超额累计', () => {
  const branches = n => 'if (ok) check();\n'.repeat(n)
  const file = analyze('main.ts', [
    branches(20), 'function f() {', branches(17), '}', 'function g() {', branches(18), '}',
  ].join('\n'))
  assert.equal(file.cognitivePeak, 20)
  assert.equal(file.cognitiveTotal, 55)
  assert.equal(file.cognitive, 22)
  assert.equal(analyze('foo.js', 'function f() { if (a && b || c) run(d ?? 0) }').cognitive, 2)
  const closure = analyze('a.ts', 'function f() { if (a) { arr.forEach(x => { if (x) work() }) } }')
  assert.equal(closure.cognitive, 4)
})

test('行规则按字节截断、缩进至多加四，超出语法分析限制仍保留文件行数', () => {
  const fallback = analyze('a.swift', [
    'if x {', '    for i in xs {', '        while x {', '                       match val {',
    'guard ok else { return }', 'if(false) {}', '// if x',
    ' '.repeat(65536), 'if omitted {',
  ].join('\n'))
  assert.equal(fallback.cognitive, 11)
  const large = analyze('big.ts', "import './other'\nif (ok) run()\n" + '字'.repeat(90000))
  assert.equal(large.loc, 3)
  assert.equal(large.imports.length, 0)
  assert.equal(large.cognitive, 0)
  assert.equal(analyze('binary.js', "\0import './other'").imports.length, 0)
})

test('依赖权重分类区分抽象、调用、状态写入和内部路径，保留类型导入标志', () => {
  const edges = graph({
    'main.ts': [
      'import { Foo } from "./format"',
      'import { checkInput } from "./utils"',
      'import * as cache from "./cache"',
      'import { run } from "./private/worker"',
      'import { fetch } from "./volatile"',
      'checkInput(); cache.value = 3; run(); fetch()',
    ].join('\n'),
    'format.ts': 'export interface Foo {}',
    'utils.ts': 'export function checkInput() {}',
    'cache.ts': 'export let value = 0',
    'private/worker.ts': 'export function run() {}',
    'volatile.ts': 'export function fetch() {}\nwindow.a = 1\nglobalThis.b = 2\nwindow.c = 3\nwindow.d = 4',
  })
  assert.deepEqual(edges.map(edge => edge.kind), [0, 1, 2, 3, 2])
  assert.ok(edges.every(edge => !edge.type))
})

test('用于跨文件匹配的定义只保留 64 个，短名和常用名称不影响公开声明统计', () => {
  const names = ['read', 'check', 'String', 'create', '$name', ...Array.from({length: 66}, (_, i) => 'loadFile' + i)]
  const file = analyze('a.ts', names.map(name => 'export function ' + name + '() {}').join('\n'))
  assert.equal(file.declarations, names.length)
  assert.deepEqual([...file.definitions], names.slice(5, 69))
})

test('调用与写入按完整名称分别去重，长名称不占匹配名额', () => {
  const lines = ['obj.' + 'x'.repeat(93) + '()', 'obj.run()', 'obj.run()']
  for (let i = 0; i < 100; i++) lines.push('obj' + i + '.run()', 'obj' + i + '.ready = true')
  const file = analyze('a.ts', lines.join('\n'))
  assert.equal(file.calls.size, 96)
  assert.equal(file.writes.size, 48)
  assert.ok(file.calls.has('obj94.run'))
  assert.ok(file.writes.has('obj47.ready'))
})

test('调用按末段定义或接收者文件名匹配，排除常用文件名和同名局部变量', () => {
  const edges = graph({
    'main.ts': [
      'import "./types"', 'import "./store"', 'import "./state"', 'import "./details"', 'import "./config"',
      'check(); store.value = 2; state.value = 1; details.save(); api.loadNodes()',
    ].join('\n'),
    'types.ts': 'export function check() {}',
    'store.ts': 'export interface Store {}',
    'state.ts': 'export const state = {}',
    'details.ts': 'export type Entity = string',
    'config.ts': 'export function loadNodes() {}',
  })
  assert.deepEqual(edges.map(edge => edge.kind), [0, 0, 1, 1, 1])
})

test('类型导入保留行标志，耦合种类由目标抽象度和实际调用决定', () => {
  const edges = graph({
    'main.ts': 'import type { Foo } from "./logic"\nimport { callNode } from "./logic"\ncallNode()\nimport type { Foo } from "./schema"',
    'logic.ts': 'export interface Foo {}\nexport function callNode() {}',
    'schema.ts': 'export interface Foo {}',
  })
  assert.deepEqual(edges.map(e => [e.type, e.kind]), [[true, 1], [false, 1], [true, 0]])
})

test('重载签名不重复统计公开实现，变量和枚举不参与定义匹配', { skip: parser === 'rules' }, () => {
  const data = analyze('lib.ts', [
    'export function lookup(id: string): string;',
    'export function lookup(id: number): string;',
    'export function lookup(id: number | string) { return String(id) }',
    'export enum Status { Ready }',
    'export const feature = true',
  ].join('\n'))
  assert.equal(data.declarations, 1)
  assert.deepEqual([...data.definitions], ['lookup'])
})

test('Python 按缩进区分函数与控制结构，识别全局状态及跨行导入', () => {
  const source = [
    'from . import (', '  core as c, # ignore', '  helper,', ')',
    'def first():', '    global hits', '    if ok and active:', '        for x in work:', '            run(x)',
    'def second():', '    if ok: done()',
  ].join('\n')
  const file = analyze('app/main.py', source)
  assert.equal(file.cognitive, 4)
  assert.equal(file.cognitiveTotal, 5)
  assert.equal(file.leaks, 1)
  const edges = graph({ 'app/main.py': source, 'app/core.py': '', 'app/helper/__init__.py': '' })
  assert.deepEqual(edges.map(e => e.to), ['app/core.py', 'app/helper/__init__.py'])
})

test('Rust 分组导入与并发状态，Go 别名导入与类型定义', () => {
  const rust = 'use crate::{foo::A,\n bar::{B as T}};\nstatic CACHE: Mutex<u32> = Mutex::new(0);\nfn read() { CACHE.lock(); }'
  const go = 'import (a "proj/lib"; _ "proj/extra")\ntype Worker interface {}\ntype Job struct {}'
  const edges = graph({
    'src/main.rs': rust, 'src/foo.rs': '', 'src/bar/mod.rs': '',
    'go/main.go': go, 'go/lib/a.go': '', 'go/extra/b.go': '',
  })
  assert.deepEqual(edges.map(e => e.to), ['src/foo.rs', 'src/bar/mod.rs', 'go/lib/a.go', 'go/extra/b.go'])
  assert.equal(analyze('a.rs', rust).leaks, 2)
  assert.equal(analyze('a.go', go).abstracts, 1)
  assert.equal(analyze('a.go', go).declarations, 2)
})

test('本地 tsconfig 路径、工作区 exports、目录索引均基于当前快照解析', () => {
  const edges = graph({
    'apps/ui/tsconfig.json': '{"compilerOptions":{"baseUrl":"src","paths":{"~data/*":["data/*"]}}}',
    'apps/ui/src/index.ts': [
      'import "~data/store";',
      'import "@/components";',
      'import "@scope/core/run";',
      'import "./index";',
      'import "../missing";',
    ].join('\n'),
    'apps/ui/src/data/store.ts': '',
    'apps/ui/src/components/index.tsx': '',
    'packages/runtime/package.json': '{"name":"@scope/core","exports":{"./*":{"import":"./source/*.js"}}}',
    'packages/runtime/source/run.ts': '',
  })
  assert.deepEqual(edges.map(e => e.to), [
    'apps/ui/src/data/store.ts', 'apps/ui/src/components/index.tsx', 'packages/runtime/source/run.ts',
  ])
})

test('包根的 index 与显式入口分别保留，显式子路径和直接引用不受影响', () => {
  const edges = graph({
    'consumer.ts': ['import "@scope/core"', 'import "@scope/core/ui"', 'import "extra"',
      'import "./packages/core/generated/main"', 'import "@scope/site"'].join('\n'),
    'packages/core/package.json': '{"name":"@scope/core","exports":{".":"./generated/main.ts","./ui":"./src/ui.ts"}}',
    'packages/core/src/index.ts': '',
    'packages/core/src/ui.ts': '',
    'packages/core/generated/main.ts': '',
    'libs/extra/package.json': '{"name":"extra","main":"./custom.js"}',
    'libs/extra/custom.js': '',
    'apps/site/src/index.ts': '',
  })
  assert.deepEqual(edges.map(e=>[e.line,e.to,e.manifestEntry]),[
    [1,'packages/core/generated/main.ts',true], [1,'packages/core/src/index.ts',false],
    [2,'packages/core/src/ui.ts',undefined], [3,'libs/extra/custom.js',true],
    [4,'packages/core/generated/main.ts',undefined], [5,'apps/site/src/index.ts',undefined],
  ])
})

test('跨语言规则识别包路径、相对导入和头文件', () => {
  const edges = graph({
    'py/m.py': 'from .helper import run', 'py/helper.py': '',
    'src/main.rs': 'use crate::utils::foo;', 'src/utils.rs': '',
    'Tests/T.swift': '@testable import Foo', 'Sources/Foo/A.swift': '',
    'app/main.go': 'import (\n "example.org/app/p"\n)', 'app/p/lib.go': '',
    'src/main.c': '#include "foo.h"', 'include/foo.h': '',
    'src/App.kt': 'import app.lib.Code', 'src/app/lib/Code.java': '',
    'web/app.scss': '@use "./base";', 'web/base.scss': '',
  })
  assert.deepEqual(edges.map(e => e.to), [
    'py/helper.py', 'src/utils.rs', 'Sources/Foo/A.swift', 'app/p/lib.go',
    'include/foo.h', 'src/app/lib/Code.java', 'web/base.scss',
  ])
})
test('路网对同一目标的一组引用只计一次调用，类型导入并非次要引用', () => {
  const edges=graph({
    'src/a.ts': 'import type { X } from "../api/run";\nimport { launchTask } from "../api/run";\nlaunchTask()',
    'api/run.ts': 'export type X = number; export function launchTask(){}',
    'api/b.ts': 'import { launchTask } from "./run";',
  })
  const refs=edges.filter(e=>e.from==='src/a.ts')
  assert.equal(refs.length,2)
  assert.equal(refs.reduce((sum,e)=>sum+e.routeWeight,0),5)
  assert.equal(refs.find(e=>!e.type).routeWeight,3)
  assert.ok(refs.every(e=>!e.secondary && e.strong))
  assert.ok(edges.find(e=>e.from==='api/b.ts').secondary)
})

test('Python 文档示例、注释和字符串不产生导入或控制流，保留整除之后的逻辑式', () => {
  const source = [
    "''' example", 'from .ghost import bad', 'def imaginary():', '    if x: pass', "'''",
    'text = "# if import guide"', 'from .real import run # if False', 'def valid():',
    '    if n // 2 and run(): pass',
  ].join('\n')
  const file = analyze('app/use.py', source)
  assert.deepEqual(file.imports, [{ref: '.real.run', type: false, line: 7}])
  assert.equal(file.cognitive, 2)
  assert.equal(file.declarations, 1)
  assert.equal(file.complexity, 2)
})

test('Swift 按具体声明导入，屏蔽嵌套注释和多行字面量', () => {
  const source = [
    '/* /* nested */', 'import Hidden', '*/',
    'let example = """', 'import Hidden', 'if debug { }', '"""',
    '@preconcurrency import struct Core.Point', 'if ready { render() }',
  ].join('\n')
  assert.equal(analyze('main.swift', source).cognitive, 1)
  const edges = graph({'main.swift': source,'Sources/Hidden/F.swift':'','Sources/Core/P.swift':''})
  assert.deepEqual(edges.map(e => [e.to,e.line]), [['Sources/Core/P.swift',8]])
})

test('Kotlin 和 Java 通过声明包及顶级符号跨目录查找源码，跳过内部类', () => {
  const edges = graph({
    'main.kt': 'import org.ui.Theme as T\nimport org.ui.Button.SIZE\nimport org.ui.Inner',
    'java/ThemeSet.java': 'package org.ui;\ninterface Theme {\n class Inner {}\n}',
    'generated/controls.kt': 'package org.ui\nobject Button { const val SIZE = 24 }',
  })
  assert.deepEqual(edges.map(e => e.to), ['java/ThemeSet.java','generated/controls.kt'])
})

test('Rust 同目录不同源码的 mod 分别指向各自子模块，super 指向父模块', () => {
  const edges = graph({
    'src/alpha.rs':'pub mod child;\nuse super::helper::run;',
    'src/beta.rs':'mod child;\nmod inline { fn run() {} }',
    'src/alpha/child.rs':'use super::super::helper::run;',
    'src/beta/child/mod.rs':'', 'src/helper.rs':'', 'src/inline.rs':'',
  })
  assert.deepEqual(edges.map(e => e.to), [
    'src/alpha/child.rs','src/helper.rs','src/beta/child/mod.rs','src/helper.rs',
  ])
})

test('PHP 命名空间、C# namespace/using、Ruby lib 路径与 C++ 纯虚函数和静态泄漏', () => {
  const edges = graph({
    'app/Http/Controller.php': '<?php\nuse App\\Models\\{User, Team as Group};\n',
    'app/Models/User.php': '<?php\nclass User {}',
    'app/Models/Team.php': '<?php\nclass Team {}',
    'src/Service.cs': 'using Core.Auth;\nusing static Core.Auth.Token;\nnamespace App.Run { class Service {} }',
    'core/Token.cs': 'namespace Core.Auth;\npublic interface Token {}',
    'bin/run.rb': 'require "app/worker"\n',
    'lib/app/worker.rb': 'class Worker\nend',
  })
  assert.deepEqual(edges.map(e => [e.from, e.to]), [
    ['app/Http/Controller.php', 'app/Models/User.php'],
    ['app/Http/Controller.php', 'app/Models/Team.php'],
    ['src/Service.cs', 'core/Token.cs'],
    ['bin/run.rb', 'lib/app/worker.rb'],
  ])
  const cpp = analyze('engine/bus.hpp', 'static int globalCounter = 0;\nclass Bus {\npublic:\n  virtual void send() = 0;\n};')
  assert.ok(cpp.abstracts >= 1)
  assert.ok(cpp.leaks >= 1)
})
