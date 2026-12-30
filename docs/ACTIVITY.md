# 工具活动与 Git 时间轴

## 接入工具活动

启动地图后，在第二个终端运行转发器。两个进程要使用相同的地图根目录和端口。切到「实时」查看提示，路径与现有文件或模块匹配时会定位建筑。

按 F 开启跟随。文件路径优先精确匹配。目录分成多栋时优先匹配模块 ID，再在同目录或下属模块中选择优先级最高的建筑。光圈和相机使用同一定位结果。连续活动会合并取景，视野内重复活动不反复抢镜。手动移动、切换历史或按 T 巡航会暂停跟随并丢弃排队的镜头，回到「实时」后按 F 可恢复。

### 方式一　由转发器启动指定程序

`--` 后填写程序和参数。下列两条命令任选一条，根据本地安装的 CLI 版本调整输出选项。执行示例会启动真正的 Agent，可能联网、消耗额度或修改工作区。只想试验地图时，请用方式二。

```sh
PORT=4174 node src/server/activity.ts /path/to/your/repo -- codex exec --json '阅读项目入口并概括其作用'
PORT=4174 node src/server/activity.ts /path/to/your/repo -- claude -p '阅读项目入口并概括其作用' --output-format stream-json --verbose
```

程序在地图根目录启动。转发器直接传入参数，不额外启动 shell。子进程继承标准输入和标准错误，标准输出经管道逐字节转发，原始输出可能包含敏感内容，请妥善处理。转发器只解析该子进程的标准输出。它保留程序退出码，启动失败返回 127。即便地图没有运行，子程序仍会执行。转发队列满 256 条时会丢弃新活动，子程序退出后最多再等待 1.5 秒完成发送，发送失败会在标准错误中提示。

### 方式二　从标准输入接收 JSONL

以下示例只发送演示事件，可以在任意本地项目里试验。

```sh
PORT=4174 node src/server/activity.ts /path/to/your/repo <<'JSONL'
{"tool_name":"Read","tool_input":{"file_path":"src/index.ts"}}
{"name":"Edit","input":{"file_path":"src/index.ts"}}
{"method":"tools/call","params":{"name":"Grep","arguments":{"path":"src"}}}
{"type":"function_call","name":"exec_command","arguments":"{\"workdir\":\"src\"}"}
JSONL
```

也可以把调用方的 JSONL 输出通过管道接入上述命令。标准输入关闭后打印发送事件数、跳过行数和失败事件数，有发送失败时返回退出码 1。

### 能识别哪些活动

两种方式都按 UTF-8 读取，每行一个事件。下表列出已用本地模拟数据验证的输入结构。不同版本的 Agent 可能省略字段或采用其他格式，尚未用真实 Agent 联机验证。

| 输入 | 识别字段 |
| --- | --- |
| 已归一化事件 | `action` 为 `read`、`write`、`search` 或 `command`，另需 `path` |
| 工具调用 | `tool_name` 和 `tool_input`，或 `name` 和 `input`、`arguments` |
| 嵌套调用 | `params`、`item` 或 `function` 内的工具名和输入，支持 JSON 字符串形式的参数对象 |
| Codex 格式 | `item.started`、`item.updated`、`item.completed` 中的 `file_change`、`command_execution`、`mcp_tool_call`、`dynamic_tool_call`、`collab_tool_call`、`web_search` 和 `function_call` |
| Claude 格式 | `assistant.message.content` 中的 `tool_use` 和 `server_tool_use`，以及 `stream_event` 中分块返回的 `input_json_delta` |
| 函数调用 | `function_call` 或 `response.output_item.done` 内的函数名和参数 |

路径取自 `file_path`、`path`、`filePath`、`directory`、`workdir`、`cwd` 等结构化字段。相对路径以调用方提供的 `cwd` 或地图目录为基准。读取、编辑、写入缺少目标就跳过。搜索、命令和子任务可退回工作目录，目录根用 `.` 表示。转发器不解析补丁正文或命令字符串，无法自动推断它们访问的文件。

Codex 的 `file_change.changes` 按路径拆分，新增归入写入，修改和删除归入编辑。`command_execution` 有结构化 `parsed_command` 时可识别读取、检索和列目录，否则只显示命令活动。Claude 的分块参数在工具块结束时解析，同时最多保留 8 个工具块。最近 2048 组调用 ID、操作类别和路径会在内存中去重，没有 ID 的事件逐条发送。活动代表工具调用，开始后失败的操作也可能已在地图上显示。

| 类型 | 工具名匹配词，忽略大小写，按表从上向下首个匹配生效 | 发出的 action | 可选 kind |
| --- | --- | --- | --- |
| 编辑 | edit、patch、replace | write | edit |
| 写入 | write、create | write | |
| 读取 | read、view、cat | read | |
| 检索 | grep、glob、search、find | search | |
| 命令 | bash、shell、exec、cmd、run、command | command | |
| 子任务 | task、agent | command | agent |

转发器不读取历史日志，不接管已有进程，不安装钩子，不执行事件中的命令，也不改 Agent 配置。只将上表的枚举值和相对路径发送到 `127.0.0.1:$PORT/api/activity`，固定 HTTP 回环地址，不跟随重定向。服务端再次校验并通过 SSE 广播给当前地图页面。命令正文、提示词、结果和补丁正文不会放进请求。路径本身可能含有敏感信息，请只接入可信事件源。

包含上级目录、符号链接、部分敏感文件名、常见依赖目录或非法字符的路径会被拒绝。新文件可以在创建前报告。超过 262144 个 UTF-16 代码单元的单行或分块参数、非 JSON、未知工具和不合规事件会跳过。转发器不持久化或重试，默认端口为 4174。转发器与地图均须在同一台机器运行。

## Git 时间轴

按 ← 从工作区进入最近一次提交，继续按 ← 查看更早的帧。滑块最右侧是末次提交，按 → 再前进一步或点击「实时」回到工作区。切换历史时清空已有活动光圈，停止跟随镜头。回放期间工作区变化只标记有更新，过期的请求不能覆盖最新选择。

取当前 HEAD 可达的最近至多 4000 条记录，含已合并分支。子目录按路径限定。使用作者日期显示，按 Git 的日期拓扑顺序逆序播放，确保父提交先出现。最多显示 240 帧。超过上限时，首尾各保留一条，中间提交按下式映射到中间帧。i 是从零开始的提交序号，N 是窗口内提交数，F 是显示帧数。

```text
frame = 1 + floor((i - 1) * (F - 2) / (N - 2))
```

- `/api/history` 的 `total` 是采样窗口内提交数。每帧的 `count` 为该帧合并的提交数。标题、作者、日期、短哈希和文件树取帧末提交。
- `paths` 合并并去重该帧变动的源文件。多提交帧用 `batches` 保留每个提交对应的路径索引数组，以免把相邻提交误判为共同修改。重命名同时记录新旧路径，合并提交的第一父差异单独供检查，避免共同修改统计再次计入已播放的分支改动。仅在合并时产生的冲突解决可能因此不计入热度。
- `stats` 汇总本帧新增、修改、删除、重命名的文件数。重命名按 Git 50% 相似度识别。使用 `-l500` 限制大批量重命名的模糊匹配开销。跨目录边界、跨帧或被筛选掉的文件不保证能串联重命名。聚合帧的差异以该帧第一条提交的第一父提交为基准。跨分支帧的累计变动与两棵树的净差异可能不同。
- `growth` 为历史文件的生长系数。多次变化时按当前已发生的变化间隔数除以全部间隔数。单次变化时在之后两帧内补齐。系数从 0.45 增至 1。工作区固定为 1。窗口外已存在的文件及重命名之前的历史可能无法完整还原。

## 自动会话监听与测试

除上述主动转发器外，服务端 [src/server/session-watcher.ts](../src/server/session-watcher.ts) 默认以只读方式自动尾读本机 Codex（`~/.codex/sessions`）、Claude Code（`~/.claude/projects`）与 Antigravity（`~/.gemini/antigravity-cli/brain/*/transcript.jsonl`）中属于当前仓库的工具调用，实现零配置实时动效与镜头跟随（设置 `VIBEMAP_NO_SESSION_WATCH=1` 可关闭）。

在项目目录运行 `npm test` 验证 Git 时间轴采样、活动归一化、会话监听与本地 HTTP/SSE 服务。用例均使用临时仓库及随机回环端口，不会影响已运行的地图实例。
