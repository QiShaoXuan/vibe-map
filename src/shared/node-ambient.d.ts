// 零依赖离线环境下的轻量 Node.js 内置模块与可选依赖类型声明。
// 这样即使项目不安装 node_modules / @types/node，也能离线完成完整 TypeScript 类型检查。
declare namespace NodeJS {
  type Signals = 'SIGINT' | 'SIGTERM' | 'SIGHUP' | 'SIGKILL' | string
}

declare const process: {
  argv: string[]
  env: Record<string, string | undefined>
  pid: number
  exitCode?: number
  execPath: string
  cwd(): string
  exit(code?: number): never
  on(event: string, listener: (...args: any[]) => void): any
  off(event: string, listener: (...args: any[]) => void): any
  stdin: AsyncIterable<Buffer> & Record<string, any>
  stdout: { write(chunk: any): boolean; on(event: string, fn: any): any }
}

declare class Buffer extends Uint8Array {
  static alloc(size: number): Buffer
  static from(value: string | ArrayBufferView | number[], encoding?: string): Buffer
  static concat(list: Uint8Array[]): Buffer
  static byteLength(value: string | Uint8Array): number
  toString(encoding?: string, start?: number, end?: number): string
  subarray(start?: number, end?: number): Buffer
  equals(other: Uint8Array): boolean
}

declare module 'node:child_process' { export const execFileSync: any; export const spawn: any }
declare module 'node:crypto' { export const createHash: any; export const randomUUID: any }
declare module 'node:events' { export const once: any }
declare module 'node:fs' {
  export const closeSync: any; export const constants: any; export const cpSync: any
  export const existsSync: any; export const fstatSync: any; export const lstatSync: any
  export const mkdirSync: any; export const openSync: any; export const readFileSync: any; export const readSync: any
  export const readdirSync: any; export const realpathSync: any; export const renameSync: any
  export const rmSync: any; export const statSync: any; export const watch: any; export const writeFileSync: any
}
declare module 'node:fs/promises' {
  export const mkdir: any; export const readFile: any; export const realpath: any
  export const stat: any; export const writeFile: any
}
declare module 'node:http' {
  export interface ServerResponse { write(chunk: any): any; writeHead(status: number, headers?: any): any; end(data?: any): any; on(e: string, fn: any): any }
  export const createServer: any; export const request: any
}
declare module 'node:module' { export const createRequire: any }
declare module 'node:os' { export const constants: any; export const homedir: any; export const tmpdir: any }
declare module 'node:path' {
  export const basename: any; export const dirname: any; export const isAbsolute: any
  export const join: any; export const posix: any; export const relative: any; export const resolve: any
}
declare module 'node:string_decoder' { export class StringDecoder { constructor(enc?: string); write(b: Buffer): string; end(): string } }
declare module 'node:url' { export const fileURLToPath: any }
declare module 'node:worker_threads' {
  export const Worker: any; export const isMainThread: boolean; export const workerData: any; export const parentPort: any
}
declare module 'web-tree-sitter' { const mod: any; export default mod; export const Parser: any }
