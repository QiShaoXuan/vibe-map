# analysis · 多语言静态分析与增量缓存模块

负责只读扫描目标代码仓库、解析文件指标与跨文件导入依赖、管理 Git 历史快照，并通过 `FileStamp` 与磁盘持久化缓存实现服务重启后的秒级冷启动。

## 文件说明

- [budget.ts](./budget.ts)：解析预算掩码（`selectAstBudgetMask`）。基于单文件 256 KiB 上限、前 4096 字节 NUL 二进制过滤、语言位掩码（`0x73f`）与全局 AST 预算控制解析降级。
- [treesitter.ts](./treesitter.ts)：可选 `web-tree-sitter` WASM 多语言解析挂载层。支持通过 `VIBEMAP_TREE_SITTER_DIR` 或 `registerTreeSitterParser()` 启用真实 Tree-sitter AST；离线或未安装 grammar 时零报错降级。
- [disk-cache.ts](./disk-cache.ts)：`PersistentAnalysisCache`，按仓库路径 SHA-256 哈希将 `FileStamp`（`mtimeMs + size + ino + hash`）与分析摘要原子写入独立缓存目录（默认 `os.tmpdir()/vibemap-cache`，可通过 `VIBEMAP_CACHE_DIR` 指定），不污染目标仓库。
- [analyzer.ts](./analyzer.ts)：整合预算掩码、TypeScript 编译器 AST 与 Tree-sitter 适配器，并对外 re-export 跨文件依赖解析（`resolveImports`）。
- [analyzer-rules.ts](./analyzer-rules.ts)：多语言零依赖静态规则扫描器（Python / Rust / Go / Swift / Java / Kotlin / C / C++ / C# / PHP / Ruby 等的词法屏蔽、认知复杂度与导入提取）。
- [import-resolver.ts](./import-resolver.ts)：纯基于内存快照的跨文件导入路径解析与依赖强度分类。
- [repository.ts](./repository.ts)：只读 Git 历史采样（压缩至 240 帧）、工作区安全文件遍历（逐级拒绝符号链接与私钥文件）以及内存 + 磁盘二级增量缓存调度。

## 数据流

```text
目标仓库文件 / Git Blob
  └─> disk-cache.ts (FileStamp 命中则跳过读盘与哈希)
        └─> budget.ts (256KiB / NUL / 0x73f 语言掩码门控)
              └─> analyzer.ts (TS AST -> Tree-sitter -> 规则兜底)
                    └─> resolveImports() -> RepoSnapshot { files, edges }
```
