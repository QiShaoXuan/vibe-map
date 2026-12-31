// 跨模块共享的安全路径过滤规则（供静态分析与本地活动监听共用，避免跨层反向依赖）。
const excluded = /^(?:\.git|\.hg|\.svn|node_modules|bower_components|vendor|dist|build|target|coverage|out|\.next|\.cache|\.turbo|\.venv|venv|__pycache__|\.terraform|\.build|\.gradle|Pods|DerivedData|\.DS_Store)$/i
const sensitive = /^(?:\.env(?:\.|$)|\.ssh$|\.aws$|\.gnupg$|\.kube$|\.docker$)|(?:^|[_.-])(?:secrets?|credentials?|passwords?|private[_-]?keys?|api[_-]?keys?|id_rsa|id_ed25519|service[_-]?account)(?:$|[_.-])/i

export function safePath(filePath: unknown): boolean {
  return typeof filePath === 'string' && !/[\x00-\x1f\\]/.test(filePath) &&
    !filePath.split('/').some(p => !p || p === '.' || p === '..' || excluded.test(p) || sensitive.test(p))
}
