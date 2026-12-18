**简体中文** | [English](README.en.md)

# Engram（dsh-engram）

[![CI](https://github.com/Wanaki-Ame/DSHMem-engram/actions/workflows/ci.yml/badge.svg)](https://github.com/Wanaki-Ame/DSHMem-engram/actions/workflows/ci.yml)

DeepSeek Harness 的长期记忆插件，同时提供兼容 MCP 的独立 stdio 服务。Engram 把每一次记忆注入当作一次可回放、可审计的“编译结果”：在 token 预算内选出记忆、渲染成块，并把预算、分层、丢弃、降级诊断和稳定视图 id 一起交给宿主与界面。

- 当前版本：**0.4.0**，变更见 [CHANGELOG.md](CHANGELOG.md)
- 联调 / 验证宿主：**DSH 0.3.0-rc.2**；`engines.dsh`：`>=0.2.2-rc.2 <0.4.0-0`
- 仓库：<https://github.com/Wanaki-Ame/DSHMem-engram>
- 发布包：<https://github.com/Wanaki-Ame/DSHMem-engram/releases>
- 许可：MIT（见 [LICENSE](LICENSE)）

默认零外部服务：本地记录 + n-gram 倒排索引 + 带视图信封的 token 预算块。向量召回与 LLM 蒸馏是可选 provider，默认关闭；不可用时自动退回词法路径，不影响主推理链路。

## 特性一览

- **记忆与任务工具**：五个基础记忆工具加 `memory_checkpoint_save` / `memory_checkpoint_resume` / `memory_feedback`，带稳定错误码、乐观版本检查和可追踪反馈。
- **MCP 服务**：同一套记忆与任务工具可作为独立 MCP stdio 服务（`engram-mcp` / `dist/mcp/cli.js`）接入兼容 MCP 的 Agent；默认共享 `~/.dsh/dshmem` 的 Markdown 记忆库，启动时通过 MCP instructions 提示 Agent 在合适时调用记忆工具。
- **记忆指令直存与自然表达捕获**：用户以“记住：”“帮我记一下”“别忘了”“remember that”“keep in mind that”等明确或自然表达提出记忆请求时，插件直接保存原文并确认；“以后都…/from now on…”类持久偏好和“我们决定…/we decided…”类项目决定也会直存并自动归类。开启时另向系统提示注册一段轻量记录引导，让当前模型对真正隐含的持久偏好、纠正或项目事实考虑调用 `memory_remember`；普通漫谈不会被确定性直存写入。
- **三级作用域**：`session` → `project` → `global`，召回与按 id 操作使用同一套可见性检查。
- **自动召回**：每次新的真实用户输入前注入一次，按消息 id 去重；工具循环、重试、被拒步骤不会重复或吞掉召回。
- **可审计的上下文视图**：每次召回 / 注入产生不可变 `view`（预算、层、丢弃、stub、诊断码、稳定 `view.id`）。
- **预算 v2**：对最终渲染串重新计数；分档渲染（整条放不下降级为一行摘要）、截断披露、首条预算比例、分层稳定预算与 token 校准。
- **可选增强**：OpenAI 兼容向量通道（RRF 融合）与 LLM 蒸馏，均按需加载、可降级、默认关闭。
- **客户端体验**：插件页配置卡、注入消息 `source.view`、对话回合尾部可展开的“本回合记忆”卡片，以及侧栏“Engram 记忆”浏览页（统计、检索、过滤、分页、直接新建/编辑/作废/删除）。

## 版本与兼容性

### 0.4.0 更新摘要

- 适配 **DSH 0.3.0**（含 0.3.0-rc.2）：宿主测试改用根工具注册表 `dsh-tool-registry-native`，补齐 `session-data-persisted` + `session-projection` 依赖链；新增 `evaluatePluginCompatibility` 宿主测试校验 `engines.dsh`。
- 客户端模块 id 与包名一致（`dsh-engram`）；配置槽位覆盖 `dsh-engram` / `dsh-engram#dshmem`；卡片优先读取 0.3.0 槽位传入的 `ConfigPageForm`。
- 回合尾部视图改用 0.3.0 的 `useChat` 标准 prop，从当前 Turn 的 Chat `context` 节点读取记忆视图。
- `engines.dsh` 扩为 `>=0.2.2-rc.2 <0.4.0-0`；宿主 peer 依赖设为 optional，干净安装只剩 `zod`、`typescript`、`@types/node`。
- 新增 `scripts/package.mjs`、CI 与 Release workflow；仓库纳入构建产物 `dist/`，从 GitHub 仓库安装无需再构建。

完整变更见 [CHANGELOG.md](CHANGELOG.md)。

### 标识

插件使用的标识如下（升级时保持不变）：

| 项 | 值 |
|---|---|
| 包名 / bundle 名 | `dsh-engram` |
| 插件行 id / profile 覆盖 id | `dshmem` |
| 工具名 | 五个基础 `memory_*` 工具，以及 `memory_checkpoint_save`、`memory_checkpoint_resume`、`memory_feedback` |
| MCP 入口 / 命令名 | `dist/mcp/cli.js` / `engram-mcp`（stdio，newline-delimited JSON-RPC 2.0） |
| 存储域 / 设置命名空间 | `dshmem` |
| 数据目录 | `~/.dsh/dshmem`（默认 Markdown 记录在 `memories/`；JSON 回退也在此）；旧存储域 `~/.dsh/storages/dshmem/` 仅作首次自动迁移来源 |

### 升级

- **从较早版本升级**：如果 profile 中还没有 `dsh-engram` 依赖，移除旧插件条目后按“安装”重新添加即可；`cordis.patch.yml` 中按 `id: dshmem` 写的配置覆盖继续生效，数据、设置与工具名不变。
- **默认存储改为 Markdown**：首次以默认配置激活时，会在 `~/.dsh/dshmem/memories/` 导入旧默认 `domain` 存储域中尚未存在于 Markdown 的记录，并写入 `<dataRoot>/.domain-migration.json` 标记；旧域数据保留不删。想继续使用存储域可在 profile 把 `storage` 显式设为 `domain`。
- **DSH 升级到 0.3.0**：`engines.dsh` 已覆盖 `0.3.x`（`includePrerelease` 匹配，包含 `0.3.0-rc.2`）。DSH 0.3.0 的 CLI / 源码运行要求 Node `^24.22.3 || >=26.13.1`（桌面版内置 Node 24.22.3）；本插件自身 `engines.node` 为 `>=22.19.0`，但开发与测试建议使用 Node 24。
- **0.2.x 兼容**：`engines.dsh` 仍允许 `0.2.2-rc.2` 起的 0.2.x；客户端保留了旧版 props 回退。本轮实机验证基于 DSH 0.3.0-rc.2，0.2.x 未在本轮重新做实机会话回归。

### 环境要求

- DSH `>=0.2.2-rc.2 <0.4.0`（验证基线 `0.3.0-rc.2`）。
- Node `>=22.19.0`；运行 DSH 0.3.0 CLI 需要 Node `^24.22.3 || >=26.13.1`。
- 运行本仓库脚本时只在项目内安装依赖（`npm install`），不写全局。

## 安装

### 方式一：从 GitHub 仓库安装（推荐）

1. 打开 DSH 的「插件 → 添加插件」。
2. 填入仓库地址 `https://github.com/Wanaki-Ame/DSHMem-engram`（或 `github:Wanaki-Ame/DSHMem-engram`）。
3. 安装完成后确认 bundle `dsh-engram` 与其行 `dshmem` 已启用；按页面提示重载或重启 DSH，新建会话后即可使用。

无需在用户机器上构建：仓库内已包含构建好的 `dist/` 与 `client/`；DSH 的插件管理器负责 pnpm 安装与 bundle 注册。

### 方式二：离线包（GitHub Release 资产）

在 [Releases](https://github.com/Wanaki-Ame/DSHMem-engram/releases) 下载当前版本（`v0.4.0`）：

| 文件 | 用法 |
|---|---|
| `dsh-engram-0.4.0.zip` | 解压出 `dsh-engram-0.4.0/` 目录，在「添加插件 → 本地目录」选择该目录 |
| `dsh-engram-0.4.0.tgz` | 作为安装 spec 填入（或填本地绝对路径） |
| `SHA256SUMS.txt` | 校验下载：`Get-FileHash <文件> -Algorithm SHA256`，Linux/macOS 用 `sha256sum -c` |

### 方式三：从源码 / 开发目录安装

```powershell
npm install          # 只安装项目内依赖
npm run build        # 输出 dist/
# 然后在 DSH「插件 → 添加插件 → 本地目录」选择本仓库目录
# 或 npm run package 生成离线包（release/*.tgz、*.zip、SHA256SUMS.txt、RELEASE_NOTES.md）
```

### 安装后

- 在 **插件** 页找到 `Engram`（bundle 名 `dsh-engram`）：bundle 页直接渲染「记忆参数」配置卡；点行 `dshmem` 的「配置」打开同一份表单。
- 配置在插件激活时快照；在配置卡保存后需要**重载插件或重启 DSH** 才生效。密钥字段（`vector.apiKey`）以掩码显示，设置接口不回传明文。
- 停用行 `dshmem` 会同时卸载全部记忆与任务工具、钩子和内存索引；移除插件不会自动删除已有的记忆数据（数据在 `~/.dsh/dshmem` 或存储域目录中）。

## 快速上手

在会话中让模型记住一条约定，再在新会话里提问：

```text
memory_remember  content="本仓库用 npm test 运行测试" kind="decision" tags=["test"]
memory_recall    query="怎么运行测试"
```

每次**新的真实用户输入**到达时，插件也会自动注入一段与问题相关的记忆快照（`autoRecall` 默认开启）。写入时用 `kind` 区分事实、决定、偏好、教训或临时笔记：`fact` / `decision` / `preference` / `lesson` / `scratch`。

也可以直接用自然语言发出记忆请求，例如 `记住：本仓库用 npm test 运行测试`、`帮我记一下：发布前先跑回归`、`别忘了：我们决定用 pnpm 管理依赖`、`remember that this project uses pnpm`、`keep in mind that tests run with npm test`。插件会保存请求后的原文（指令前缀和可选类型标签会被去掉），并在当前回复上下文中附上保存确认；同一回合仍会先执行自动召回（若命中相关记忆），再追加确认消息。`以后都…`、`从现在开始…`、`From now on…` 这类明显的持久偏好会连同语境整体存为 `preference`，`我们决定…`、`我们约定…`、`We decided…` 这类项目决定会整体存为 `decision`；省略了“记住”但明显是在提偏好的 `以后回答尽量简洁一点` 也会被识别。偏好、决定和教训可以加类型标签，例如 `记住：偏好：回答尽量简洁`，类型标签会转换为记忆类型而不写入正文。疑问句、否定请求（如 `不要记住：…`、`forget this`）和 `以后再说` 这类空泛计划不会触发直存。

开启 `autoCaptureExplicit`（默认）时，插件还会向系统提示注册一小段记录指引（`dshmem:capture-guidance`）：提示当前模型对没有固定句式的自然或隐含表达——持久用户偏好、纠正、已确立的项目事实——考虑调用 `memory_remember` 保存，每回合至多一条，先对比已有记忆；跳过重复、秘密、临时进展、猜测、助手自述、仅从记忆检索出的事实以及插件本回合已经保存的内容，并尊重“不要记住”的请求。该指引不启动额外模型或后台任务，只影响模型在已有工具调用中的选择。普通闲聊不会被确定性直存路径自动写入。将 `autoCaptureExplicit` 设为 `false`（配置卡或 profile 补丁）会同时关闭直存与这段模型指引；关闭后仍可手动调用 `memory_remember`。

## 记忆与任务工具

| 工具 | 用途 | 关键输入 | 主要结果 |
|---|---|---|---|
| `memory_remember` | 写入一条记忆 | `content`、`kind`；可选 `scope`、`tags`、`importance`、`ttlSeconds` | `status`（created / existing / existing-metadata-differs）、`id`、`rev`、`scope`、`warnings` |
| `memory_recall` | 检索记忆并按预算返回 | `query`；可选 `topK`、`maxTokens`、`scope`、`tags`、`kind` | `hits`、`text`、`usage`、`truncated`、`hasMore`、`considered`、`view` |
| `memory_update` | 原地修正或作废一条记忆 | `memoryId`、`expectedRev`；至少一项 `content`、`tags`、`importance`、`ttlSeconds`、`invalidate`（可带 `invalidReason`） | `id`、`rev`、`scope`、`updatedAt` |
| `memory_forget` | 删除或作废一条记忆 | `memoryId`、`expectedRev`；可选 `mode`（delete / invalidate）、`reason` | `status`（deleted / invalidated / absent）、`id` |
| `memory_list` | 按时间浏览 / 定位记忆 id | 可选 `scope`、`tag`、`kind`、`pageSize`、`cursor`、`includeInvalidated` | `items`（含 `preview`）、`total`、`nextCursor` |
| `memory_checkpoint_save` | 保存可恢复的任务检查点 | `task`、`completed`、`next`；可选 `blockers`、`scope` | 检查点记忆的 `id`、版本和范围 |
| `memory_checkpoint_resume` | 恢复任务检查点 | `task`；可选 `maxTokens` | 检查点文本、邻近记录 id、视图 id |
| `memory_feedback` | 标记一次召回是否有用 | `viewId`、`rating`；可选 `memoryIds` | 是否已记录 |

`memory_recall` 的 `topK` 与 `maxTokens` 只能收紧配置预算，不能突破。`memory_list` 的预览会被截断，需要完整正文时用 `memory_recall`。

写入失败使用稳定错误码：`SCOPE_UNAVAILABLE`、`INVALID_INPUT`、`REV_CONFLICT`、`DUPLICATE_MEMORY`、`CAPACITY_REACHED`、`READ_ONLY`、`NOT_FOUND`、`STORE_ERROR`、`CLOSED`、`PROVIDER_UNAVAILABLE`。所有写操作都要求 `expectedRev`，并发修正只有一个能成功。

## MCP 服务（兼容 MCP 的 Agent）

同一套 Engram 记忆也可以脱离 DSH，作为独立的 **MCP（Model Context Protocol）stdio 服务**提供给兼容 MCP 的 Agent（Claude Desktop、Cursor、Claude Code、Codex 等）。DSH 插件与 MCP 服务共用记忆格式、工具行为和默认数据目录：

- **入口**：`dist/mcp/cli.js`；`package.json` 的 `bin` 为 `engram-mcp`。从源码目录使用时先执行 `npm install && npm run build`（运行时仅依赖 `zod`），或直接 `npm run mcp -- --data-root ...`；解压离线包后也需要先 `npm install`。
- **传输**：stdio，newline-delimited JSON-RPC 2.0；stdout 只写协议消息，诊断信息写 stderr。
- **协议版本**：支持并回显 `2025-11-25`、`2025-06-18`、`2025-03-26`、`2024-11-05`、`2024-10-07`；只发新版 `server/discover` 探测的客户端会收到 method-not-found，再回退到兼容的 `initialize` 握手。
- **默认数据根**：`~/.dsh/dshmem`（与 DSH 插件默认的 Markdown 存储一致），可用 `--data-root` 覆盖。独立服务不依赖 DSH 安装，也不读取 DSH profile 配置；完整配置由 `--config <json>` 提供。

### 客户端配置示例

把下面这段加入支持 `mcpServers` 的 MCP 客户端配置（路径按本机调整）：

```json
{
  "mcpServers": {
    "engram": {
      "command": "node",
      "args": [
        "C:\\path\\to\\DSHMem\\dist\\mcp\\cli.js",
        "--data-root",
        "C:\\Users\\you\\.dsh\\dshmem"
      ],
      "env": {
        "ENGRAM_SESSION_ID": "my-agent"
      }
    }
  }
}
```

- 客户端启动进程的 cwd 决定 `project` 作用域的项目键（取仓库根）；也可以用 `--cwd` / `ENGRAM_CWD` 指定。
- 安装/链接本包后可直接用 `engram-mcp`；从仓库使用时用 `node .../dist/mcp/cli.js`。
- 默认读写 `~/.dsh/dshmem` 下与 DSH 插件相同的 Markdown 文件；给 MCP 指定另一个 `--data-root` 即可使用独立记忆库。

### 暴露的工具

MCP 服务注册与 DSH 插件同名的 8 个工具：`memory_remember`、`memory_recall`、`memory_update`、`memory_forget`、`memory_list`、`memory_checkpoint_save`、`memory_checkpoint_resume`、`memory_feedback`。参数、语义与错误码与[记忆与任务工具](#记忆与任务工具)一致；`memory_recall` 和 `memory_checkpoint_resume` 的文本末尾会附带 `view:<id>`（以及 tokens 用量），便于调用 `memory_feedback`。参数校验失败、只读模式、作用域和版本冲突以 MCP `isError: true` 的工具结果返回。

初始化结果的 `instructions` 会提示 Agent：在让用户重复决定、命令、路径或偏好之前，或用户提到早先会话时，调用 `memory_recall`；在用户给出持久偏好、纠正、已确立项目事实或决定时考虑调用 `memory_remember`（每回合至多一条、先去重、跳过秘密/临时进展/猜测、尊重“不要记住”）。服务本身不记录普通对话，也没有额外后台模型；只有 Agent 调用上述工具时才会读写记忆。

### 命令行与配置

| 参数 | 环境变量 | 说明 |
|---|---|---|
| `--config <file>` | `ENGRAM_CONFIG` | JSON 配置文件，可包含任意 `DshMemConfig` 字段（如 `dataRoot`、`defaultScope`、`readOnly`、`persistSessionMemories`、`vector`） |
| `--data-root <dir>` | `ENGRAM_DATA_ROOT` | 数据根目录；默认 `~/.dsh/dshmem` |
| `--storage <backend>` | `ENGRAM_STORAGE` | `markdown`（默认）或 `json`；`domain` 在无 DSH 宿主时会告警并回退到 JSON |
| `--cwd <dir>` | `ENGRAM_CWD` | 项目作用域使用的工作目录；默认进程 cwd |
| `--session-id <id>` | `ENGRAM_SESSION_ID` | `session` 作用域与来源记录使用的会话 id；默认 `mcp-<pid>` |
| `--project-id <id>` | `ENGRAM_PROJECT_ID` | 固定项目键，覆盖仓库根探测 |
| `--read-only` | `ENGRAM_READ_ONLY` | 只读：拒绝写入，保留召回与列举 |
| `--persist-session-memories` | `ENGRAM_PERSIST_SESSION_MEMORIES` | 让 `session` 记录也落盘（默认只驻进程内存） |
| `-h, --help` / `-v, --version` | — | 帮助 / 版本 |

JSON 配置示例（含可选的向量召回；密钥优先级与 DSH 配置相同：`apiKey` > `apiKeyFile` > `apiKeyEnv`，默认环境变量名 `DSHMEM_EMBEDDING_KEY`）：

```json
{
  "dataRoot": "C:\\Users\\you\\.dsh\\dshmem",
  "defaultScope": "project",
  "vector": {
    "enabled": true,
    "baseUrl": "https://api.openai.com/v1",
    "model": "text-embedding-3-small",
    "apiKeyEnv": "DSHMEM_EMBEDDING_KEY"
  }
}
```

注意：

- 当前只提供 stdio 传输，不包含 Streamable HTTP 服务端。仓库测试覆盖 MCP 协议握手、`tools/list`、`tools/call`、参数/只读/作用域错误、JSON 配置/环境变量/CLI 优先级、stdio CLI 进程与 Markdown 持久化；另用官方 MCP TypeScript 客户端 SDK 2.2.0 实测连接（经 `server/discover` 回退到 `initialize`）通过。
- 与 DSH 插件同时使用时，两边各有内存索引：MCP 写入的文件在 DSH 插件重载后可见，DSH 写入的内存状态也不会推送到已启动的 MCP 进程；Markdown/JSON 后端没有跨进程写锁，建议只让一个宿主写入，或给 MCP 指定独立的 `dataRoot`。
- 默认 `session` 只驻 MCP 进程内存；跨 MCP 进程重启保留需开启 `persistSessionMemories` 并固定 `--session-id`。

## 作用域

| 作用域 | 分区标识 | 规则 |
|---|---|---|
| `session` | 当前会话 id | 默认只驻内存；会话销毁或插件重载即清空；`scratch` 只能用这一级。将 `persistSessionMemories` 设为 `true` 后写入所选存储，跨重载/重启加载，且会话销毁时保留（需 `memory_forget` 或 TTL 清理） |
| `project` | 会话 cwd 最近的仓库根（无 `.git` 时取规范化 cwd） | 默认写入级别；同一仓库子目录共享；不同路径的同名项目隔离 |
| `global` | `global` | 整个 profile 可见；写入必须显式指定；多人共享 profile 时用 `allowGlobal: false` 关闭 |

读取顺序是 session → project → global；`scopeFilter` / `scope` 只能收窄，不能越权。按 id 的更新、删除与召回执行同一套可见性检查，标签也不能扩大可见范围。

## 检索与预算

### 检索与融合

1. **特征**：正文与查询统一做 NFKC 和小写；中文取二元 / 三元片段与短整句；英文按词；命令、路径、点号标识符另存为完整标识符，并可精确命中。
2. **打分**：以 IDF 加权的查询覆盖率为主，公式为 `(命中权重 / 查询权重)^0.6 × 0.8`，子线性压缩避免长问句被虚词稀释；完整标识符 +0.18，标签原样出现 +0.25。
3. **多路召回**：词法通道始终启用；启用向量时向量通道也产出独立排名，两路用 RRF（k=60）融合，先按各通道原始分过阈值，再按融合分排序；同分依次比较 importance、更新时间、作用域具体程度、id。
4. **可选排序开关**：`dedupeHits`（默认开）丢弃同次结果的近重复命中；`maxHitsPerSession`（默认 0 关闭）限制同一来源会话的命中数；`recencyBand`（默认 0 关闭）让分数在同一窄带内优先较新记录；`supersedeOnWrite`（默认关）在写入冲突事实时自动作废旧记录。
5. **会话邻近扩展**：`sessionWindow`（默认 1，0 关闭）在排序截断后，为每个命中补入同一来源会话中 `sourceRef.eventSeq` 前后距离不超过窗口的记录；只有带来源事件序号的新写入记录可扩展，补入条数计入 `view` 并产生 `session-window-expanded` 诊断。
6. **计量**：内置估算器按 CJK 1 token/字、其余非空白 0.3 token/字向上取整；若宿主提供 `tokenMeter`，取两者较大值，估算模式随结果返回（`usage.estimator`）。`tokenCalibration` 可按实际分词器校准（DeepSeek 中文约 0.6–0.7 token/字）。

### 上下文视图（view）

每次召回 / 注入都会编译成一个不可变的 **view**。`memory_recall` 在结构化结果里返回完整 `view`：

| 字段 | 含义 |
|---|---|
| `view.id` | `view:<12 hex>` 摘要；输入 = kind + query + 预算 + 命中 `id@rev` + 渲染文本 + 诊断；同样输入必得同样 id |
| `view.kind` | `inject`（自动注入）或 `tool`（显式召回） |
| `view.budget` | `{ limit, used, estimator }`，与 `usage` 同源 |
| `view.layers` | 各层贡献条数：`profile`（稳定层）、`recall`（主召回层） |
| `view.diagnostics` | `{ code, message }` 数组（消息不含正文） |
| `view.dropped` / `view.stubbed` | 被整条丢弃 / 只以摘要出现的条数 |

自动注入时，宿主把同一份视图的紧凑摘要挂到注入消息的 `source` 上：

```json
{ "kind": "dshmem", "form": "snapshot", "inputId": "…",
  "view": { "id": "view:…", "limit": 512, "used": 233, "estimator": "heuristic-cjk-v1+host-meter",
            "layers": [{ "name": "profile", "records": 1 }, { "name": "recall", "records": 2 }],
            "diagnostics": ["budget-stubbed"], "dropped": 0, "stubbed": 1 } }
```

注入消息的 `source.view.diagnostics` 是诊断码字符串数组；`memory_recall` 的 `view.diagnostics` 是带 `message` 的对象数组。

### 诊断码

| 诊断码 | 含义 |
|---|---|
| `vector-degraded` | 向量通道失败或超时，已退回词法结果 |
| `budget-dropped` | 有命中因整条放不进预算而被丢弃 |
| `budget-stubbed` | 有命中只以一行摘要出现 |
| `first-hit-capped` | 首条正文被预算截短（可提高预算或调低 `firstHitRatio`） |
| `profile-budget-capped` | 稳定层被 `profileTokens` 额度裁掉 |
| `dedupe-dropped` | 同次召回折叠了近似重复命中 |
| `session-cap-dropped` | 命中有因 `maxHitsPerSession` 超限被丢弃 |
| `profile-truncated` | 有稳定候选项未进入本次视图 |
| `records-truncated` | 有排序靠后的记录被 `topK` / 命中上限截掉 |
| `session-window-expanded` | 命中后从同一来源会话补入了前后邻近记录 |

### 预算策略

1. **渲染后重新计数**是硬性不变量：标题、每条记录的固定字段、已提交内容与新增行都重新计数，保证最终渲染串不超过预算。
2. **分档渲染**：整条放不下时先降级为一行摘要（`stubChars`，默认 40 码点；保留 `scope · kind · id@rev` 与预览，结构化命中带 `stub: true`）；摘要也放不下才丢弃。`stubChars: 0` 关闭摘要降级。
3. **截断披露**（`discloseTruncation`，默认开）：有丢弃时在块末追加“另有 N 条未展示”，并**预先为这行预留 token**，追加后仍不超预算。
4. **首条与每条上限**：`firstHitRatio`（0.05–1，默认 1）限制首条最多占用预算的比例；默认 `1` 表示“一条深读”，调低（如 0.55）把预算让给更多条。
5. **边际效用门限** `scoreDecay`（0–0.95，默认 0 关闭）：下一条分数低于 `最高分 × decay^位次` 时停止填充；默认关闭以免改变标定召回。
6. **分层稳定预算** `profileTokens`（默认 128，0 = 不单独预留）：开启 `autoProfile` 且命中稳定记忆时，稳定层先按 `profileTokens` 渲染，主召回层自动使用剩余额度；两层仍是一条消息、同一个硬预算。稳定层被裁掉时返回 `profile-budget-capped`。
7. **正文长度**：自动注入中非首条正文最多 280 码点；首条按 `firstHitChars`（默认 900）与预算放宽。显式召回最多 `maxContentChars`（默认 1000）码点。截断按 Unicode 码点切片，不会切开代理对；估算器带 `+1` 固定开销，语义是“宁少勿爆”。

> `firstHitChars` 是**字符**，`injectTokens` 是 **token**：中文下 512 token 约 512 字，所以默认 900 字符的 `firstHitChars` 在自动注入里实际到不了 900，首条会先在约 500 字处被预算截断（诊断 `first-hit-capped`）。要“读得深”应提高 `injectTokens`；要“读得多”应调低 `firstHitRatio`。实测见下文。

### 自动注入与去重

- 只在**新的真实用户输入**上触发一次：取本步最新一条 `source.kind === 'user'` 的消息，用其消息 id 作去重键；输入少于 2 个字符时不触发。
- 只有观察到该快照真正提交（`session/event` 中出现本插件来源）才记为已注入；工具循环、重试、被拒绝的步骤不会重复或吞掉召回。
- 注入块形如：

```text
【记忆参考】
[project · decision · m0k3x9q2ab@1] 本仓库用 npm test 运行测试
```

正文中的换行与控制字符会被压成空格，记录无法伪造新的来源行。

### 客户端可视化

浏览器半边提供两处记忆可视化，样式使用 DSH 主题 token、可见文字走客户端 locale 服务：

1. **本回合记忆卡片**（`conversation.chat.turnTail`，id `dshmem-turn-view`，order 90）。在 DSH 0.3.0 中通过标准 prop `useChat` 从当前 Turn 的 Chat `context` 节点读取 `source.view` 与注入正文（Turn 索引未加载时回退扫描 `snapshot.legacy.nodes`；旧版 props 形态继续兼容）。默认一行：

   ```text
   Engram 本回合记忆 · 3 条 · 233/512 tokens · 诊断: budget-stubbed
   ```

   点击整行展开详情：预算占用条、视图 id、估算器、各层计数、所有诊断码的中英说明，以及从注入块正文解析出的 `[scope · kind · id@rev]` 记录列表；没有可解析正文时给出说明。没有降级时省略诊断段；拿不到数据时组件返回 `null`，不会在对话里留下空行；展开按钮带 `aria-expanded`，键盘可操作。旧版 shell 没有该槽位时注册被安全跳过，配置卡不受影响。卡片只渲染客户端已收到的视图，不发请求。
2. **Engram 记忆页**（`sidebar.panellist` id `engram`，order 35；`main` key `engram`）。页面顶部的总览卡片显示全部有效记忆总数与作用域分布（会话 / 项目 / 全局，不随下方筛选变化），并报告已作废、已过期与活跃分区数；工具条支持按内容、标签或 ID 检索（输入后短暂防抖自动应用，也可点“检索”立即应用），按作用域、类型与“含已作废/过期”过滤；记录按更新时间倒序分页加载，显示类型、作用域、重要度、`id@rev`、正文、标签、更新时间及作废/过期状态；没有记忆与筛选无结果分别给出空状态。页面可直接编辑记忆：右上角“新建记忆”打开表单，可填写内容、类型、保存目标（全局或任一已有项目分区）和标签；每条有效记录提供“编辑”（正文 / 重要度 / 标签，沿用乐观版本检查）、“作废”（可填原因，保留审计但退出召回）和“删除”（永久删除，需二次确认）。作废/过期记录仅查看，不提供编辑按钮；`scratch` 与 `session` 作用域仍需在会话中通过工具创建。配置开启 `readOnly` 时页面显示只读模式提示并禁用写入入口。所有读写经认证后的 Connection 通道 `ctx.connection.rpc.call('/dsh-engram-memory', ...)` 完成：读为 `list`（Host `MemoryService.inventory` 额外返回 `writable`、`allowGlobal` 与分区列表供编辑器选择目标），写为 `create` / `update` / `forget`，在 Host 侧调用 `rememberAsOwner` / `updateAsOwner` / `forgetAsOwner`，最终复用与 `memory_remember` / `memory_update` / `memory_forget` 相同的 `MemoryService.remember` / `update` / `forget` 校验、修订冲突、去重、持久化与审计逻辑，来源固定为 `user`；未新增公开 HTTP 路由。浏览器半边通过 `ctx.get('connection')` 可选读取连接，连接不可用时页面给出可重试的提示；清单的 `dsh.client.inject` 声明 `@deepseek-ai/dsh-client-connection` 以固定客户端模块加载顺序。

## 标定与评测

### 自动注入阈值

`test/calibration.test.mjs` 用自造语料（标注查询 + 负样本）做回归门禁，改动评分或默认值导致指标下降会直接失败。`npm run benchmark -- --bm25` 可做词法对照；查询别名通过 `DSHMEM_QUERY_ALIASES_JSON` 提供（例如 `{"最新日志":"日志"}`），只影响本次 benchmark，不写回正文。

关键结论（`topK=4`，`budget=512`）：

| `autoRecallMinScore` | 词法可达召回 | 同项目普通请求误注入 | 寒暄误注入 | 跨项目真实探针 |
|---:|---:|---:|---:|---:|
| 0.20 | 67.4% | 8.0%（2/25） | 0% | 12.8% |
| 0.24 | 56.5% | 8.0%（2/25） | 0% | 10.1% |
| **0.28** | **52.2%** | **4.0%（1/25）** | **0%** | **6.1%** |
| 0.32 | 30.4% | 0% | 0% | 3.4% |

保留 `0.28`：再降 0.04 只多 4 个百分点召回却会多注入一条无关记忆，再升 0.04 召回掉到 30%。预算 512 偏保守：正样本平均只用约 16 tokens，96–768 之间召回不变，余量留给单条长记忆。

### 离线回放与向量

`npm run benchmark` 是 LOCOMO 式的离线回放（25 条记忆 / 16 题：单跳、多跳、时序、负例）：纯词法 13/16，词法 + 向量 14/16（单跳 3/6 → 4/6；多跳与时序全中；负例零注入）。向量对无关提问的弱相似下限实测在余弦 0.41，因此 `vector.minScore` 定为 0.45，自动注入另用更严的 `minScoreInject=0.60`。

### 分层预算实测

合成语料：5,000 条记忆 / 200 条查询，每条查询对应“一条长稳定偏好 + 一条目标事实”：

| 配置 | 平均 tokens | 平均命中 | 目标命中率 | profile 层 | p50 / p95 |
|---|---:|---:|---:|---:|---:|
| `profileTokens=0`，`injectTokens=512` | 418 | 1.4 | **35.5%** | — | 5.9 / 10.3 ms |
| `profileTokens=64`，512 | 233 | 2.0 | **100%** | 100% | 5.3 / 8.6 ms |
| `profileTokens=128`，512 | 277 | 2.0 | 100% | 100% | 5.4 / 8.2 ms |
| `profileTokens=256`，512 | 340 | 2.0 | 100% | 100% | 5.1 / 6.3 ms |
| `profileTokens=0`，`injectTokens=1024` | 485 | 2.0 | 100% | — | 5.3 / 8.9 ms |

紧预算下，一条 520 字的稳定偏好会吃掉共享预算，把稳定层钉到固定额度后目标事实稳定进入，平均 token 反而更少。复现：`npm run profile-budget -- --records 5000 --queries 200`。

### LongMemEval-S

| 指标 | 50 题 × 20 会话 | 100 题 × 50 会话 |
|---|---:|---:|
| 证据会话进前 5 | 48/50（96%） | 96/100（96%） |
| 答案 @5 / @10 | 74% / 84% | 67% / 76% |
| 答案文本在命中中 | 42% | 42% |
| 多证据全中 | 29/32（91%） | 51/66（77%） |
| 平均 tokens | 2900 | 3025 |
| 每题记录数 | 197 | 477 |

100 题 × 50 会话（约 4.8 万轮对话）中，证据召回保持 96%（排第 1 的 82/100），token p90 为 3702/4000（仅 1/100 题 ≥3900），说明预算和排序已非瓶颈；答案覆盖下降来自每题干扰会话从 20 增到 50。同题复跑 50 题 × 50 会话：证据 47/50、答案@5 36/50、@10 41/50、答案在命中中 21/50、2958 tokens。复现：`node scripts/longmem-batch.mjs --limit 100 --sessions 50`。`.calib/` 里的旧报告生成于 2026-11-29，早于 0.2.0，token 口径不同，不能直接当跨版本基线。

> 错误分析：证据会话召回已达 96%，主要瓶颈是**命中会话内的答案轮次覆盖不足**——失败题中约 11/12 的答案轮次其实就在已命中的会话里，却没有进入上下文；另有 multi-session / temporal 组合题与偏好类语义缺口。`sessionWindow`（默认 1）可在排序截断后补入同一来源会话的邻近记录，只有带 `sourceRef.eventSeq` 的新写入支持扩展；LongMemEval 脚本加载的现有数据不带事件序号，本次 50×20 复测与基线一致（证据@5 48/50、答案@5 37/50、@10 42/50、多证据 29/32、平均 2900 tokens），向量通道继续补语义缺口。

### `scoreDecay` 与首条预算

`scoreDecay` 默认 0。三套语料实测：0 / 0.4 / 0.5 / 0.6 的 16 题回放均为 13/16、可达召回 24/46、误注入不变；0.8 降到 10/16。LongMemEval-S（50 题 × 20 会话）下 0.5 / 0.6 指标不变、平均 tokens 只省约 0.5%，因此默认保持 0；只有在自己的语料上复跑不丢分且确实需要压 token 时，0.5–0.6 才是合理档位。复现：`npm run score-decay`。

949 字长记忆命中且答案在正文末尾时的首条预算实测：

| 配置 | 注入正文 | 末尾答案 | tokens | 诊断 |
|---|---|---|---:|---|
| `injectTokens=512`，`firstHitRatio=1`（默认） | 516 字 | 丢失 | 489 | `first-hit-capped` |
| `injectTokens=512`，`firstHitRatio=0.5` | 288 字 | 丢失 | 261 | `first-hit-capped` |
| `injectTokens=512`，`firstHitRatio=0.3` | 185 字 | 丢失 | 158 | `first-hit-capped` |
| `injectTokens=1024`，`firstHitRatio=1` | 658 字 | **保留** | 624 | — |

结论：要读得深，提高预算是唯一有效手段；`firstHitRatio` 只决定预算怎么分。降低 `firstHitRatio` 不影响 16 题离线回放（13/16）和标定语料（24/46，寒暄误注入 0，普通误注入 2/25）。

## 配置

所有字段都有默认值；常用字段可在 **插件 → Engram → 配置** 卡片里填写，其余字段可在 profile 补丁的 `cordis.patch.yml` 中设置（浏览器半边通过 `plugins.bundle.config` / `plugins.row.config` 槽渲染，直接读写同一个设置命名空间）。保存写回 profile 补丁；插件在激活时快照配置，因此**保存后需要重载插件或重启 DSH** 才生效。密钥字段带 `role('secret')`：输入框掩码，设置接口返回时被结构性剥离，只告诉界面“已设置 / 未设置”，不会回传明文。

### 基础与存储

| 配置 | 默认 | 说明 |
|---|---|---|
| `enabled` | `true` | 总开关；关闭后不注册任何工具与钩子 |
| `storage` | `markdown` | 持久化后端：`markdown`（默认，一条一个 `.md`，在 `<dataRoot>/memories` 里直接读改）、`domain`（宿主存储域）、`json`（单个 JSON 文件） |
| `persistSessionMemories` | `false` | 是否把 `session` 作用域记录写入所选存储；默认只驻内存，开启后跨插件重载/DSH 重启保留且会话销毁时不自动删除 |
| `readOnly` | `false` | 只读模式：禁止写入；recall、list 与自动召回仍可用 |
| `defaultScope` | `project` | 写入未指定 `scope` 时的级别 |
| `allowGlobal` | `true` | 是否允许 `global` 作用域写入 |
| `dataRoot` | `""`（→ `~/.dsh/dshmem`） | Markdown 记录目录（`<dataRoot>/memories`）与 JSON 回退的数据根目录 |
| `projectId` | `""` | 固定项目键；留空时按 cwd 最近的 `.git` 根区分项目 |
| `header` | `【记忆参考】` | 注入块与召回结果上方的标题行 |

### 自动召回与注入

| 配置 | 默认 | 说明 |
|---|---|---|
| `autoRecall` | `true` | 每次新的真实用户输入前自动注入快照 |
| `autoCaptureExplicit` | `true` | 对明确或自然的记忆请求（“记住：”“帮我记一下”“别忘了”“以后都…”“remember that”“keep in mind that”等）及明显的持久偏好/项目决定直存；同时在系统提示中引导当前模型对隐含表达调用 `memory_remember`。关闭后两者同时关闭，仍可手动调用工具 |
| `autoRecallMinScore` | `0.28` | 自动注入最低相关度（0–1，标定值） |
| `autoProfile` | `false` | 自动注入稳定的 global 偏好和高重要度 project 决策 |
| `profileTopK` | `1` | 稳定记忆最多注入几条 |
| `profileTokens` | `128` | 稳定层的固定 token 预算；0 = 不单独预留 |
| `profileMinScore` | `0.15` | 稳定记忆进入自动召回的最低相关度 |
| `injectTopK` | `4` | 自动注入最多几条 |
| `injectTokens` | `512` | 自动注入 token 上限；0 关闭自动注入 |
| `firstHitChars` | `900` | 自动注入首条正文的字符上限；受预算约束 |
| `firstHitRatio` | `1` | 首条最多占用预算的比例（0.05–1）；1 = 一条深读 |
| `showDates` | `false` | 注入块中每条记忆加日期前缀（利于“多少天前”类问题） |
| `dedupeHits` | `true` | 同次召回丢弃近重复命中 |
| `maxHitsPerSession` | `0` | 同一来源会话最多保留的命中数；0 = 不限制 |
| `recencyBand` | `0` | RRF 分数同一窄带内优先较新记录（0 关闭） |
| `supersedeOnWrite` | `false` | 写入新事实时自动作废相似且冲突的旧记录 |
| `supersedeThreshold` | `0.7` | 判定同一事实的相似度阈值（0.5–0.99） |
| `stubChars` | `40` | 预算不足时摘要预览长度（码点）；0 关闭摘要降级 |
| `discloseTruncation` | `true` | 有丢弃时在块末追加“另有 N 条未展示”（预留 token） |
| `scoreDecay` | `0` | 边际效用门限（0–0.95）；0 关闭 |
| `tokenCalibration` | `1` | token 估算校准系数（0.3–1.5）；按实际分词器调低可更填满预算 |

### 工具与治理

| 配置 | 默认 | 说明 |
|---|---|---|
| `toolTopK` | `8` | `memory_recall` 一次最多返回几条 |
| `toolTokens` | `800` | `memory_recall` 结果 token 上限 |
| `sessionWindow` | `1` | 每个命中前后补入同一来源会话的邻近记录数；0 关闭，需要记录带来源事件序号 |
| `listPageSize` | `20` | `memory_list` 默认每页条数 |
| `maxContentChars` | `1000` | 单条正文最大码点数，超过拒绝并提示拆分 |
| `defaultImportance` | `3` | 写入未指定重要度时的默认值（1–5） |
| `maxRecordsPerScope` | `2000` | 单个分区的记忆上限 |
| `eviction` | `safe` | 容量策略：`safe` 只回收过期 / 作废 / 超 1 小时的 scratch；`off` 直接拒绝 |
| `defaultTtlSeconds` | `0` | 默认有效期（秒）；0 永不过期 |
| `nearDuplicateThreshold` | `0.7` | 字符二元组 Jaccard 达到该值即提示“近似条目”（0.5–0.999） |
| `lexicalMode` | `coverage` | 词法排序模式；`coverage` 为默认标定模式，`bm25` 用于对照评测 |
| `queryAliases` | `{}` | 查询短语替换，例如 `{"最新日志":"日志"}`；不修改记忆正文 |

### 可选增强

| 配置 | 默认 | 说明 |
|---|---|---|
| `vector.enabled` | `false` | 启用向量召回；配合 `baseUrl` 使用内置 OpenAI 兼容 provider |
| `vector.baseUrl` | `""` | OpenAI 兼容端点（含 `/v1`）；填写后不再需要 provider 模块 |
| `vector.model` | `text-embedding-3-small` | 嵌入模型名 |
| `vector.apiKey` | `""` | 密钥（掩码存储；写入 profile 补丁，本机明文） |
| `vector.apiKeyFile` | `""` | 密钥文件路径（支持 `~/`）；优先级低于 `apiKey` |
| `vector.apiKeyEnv` | `DSHMEM_EMBEDDING_KEY` | 密钥环境变量名；优先级最低 |
| `vector.dimensions` | `0` | 请求向量维度；0 使用模型默认值 |
| `vector.topK` | `8` | 参与 RRF 融合的向量候选条数 |
| `vector.timeoutMs` | `300000` | 一次嵌入请求的总超时（毫秒） |
| `vector.injectTimeoutMs` | `6000` | 自动注入等待向量的上限；超时只影响这一轮，后台继续嵌入并回填缓存 |
| `vector.concurrency` | `5` | 嵌入并发数（上限 5） |
| `vector.minScore` | `0.45` | 候选余弦相似度下限，低于不进入融合 |
| `vector.minScoreInject` | `0.60` | 自动注入专用余弦门槛（比 `minScore` 更严） |
| `vector.maxCandidates` | `200` | 每次召回最多嵌入多少条最近更新的记忆正文 |
| `vector.provider` | `""` | 自定义向量 provider 模块路径（仅在没有 `baseUrl` 时使用） |
| `distill.enabled` | `false` | 启用后台 LLM 蒸馏（异步，不阻塞主链路） |
| `distill.allowPromotion` | `false` | 允许 provider 将带证据的候选晋升到 project / global；默认只写 session |
| `distill.provider` | `""` | 蒸馏 provider 模块路径；没有 provider 时不会自动写入 |
| `distill.maxRecords` | `3` | 单轮最多沉淀几条 |
| `distill.timeoutMs` | `20000` | 一次蒸馏调用超时（毫秒） |
| `audit.enabled` | `false` | 除内存环形缓冲外追加 JSONL 审计文件 |
| `audit.path` | `""` | 审计 JSONL 的绝对路径；启用文件审计时必填 |
| `audit.maxEntries` | `500` | 内存审计环大小 |
| `observe.toolErrors` | `false` | 统计同一工具的重复失败 |
| `observe.threshold` | `3` | 同一错误重复多少次后注入一条提醒（不自动写记忆） |

## 存储与治理

### 存储后端

| `storage` | 位置 / 格式 | 说明 |
|---|---|---|
| `markdown`（默认） | `${dataRoot}/memories/<id>.md`（默认 `~/.dsh/dshmem/memories/`） | 一条记忆一个 `.md` 文件，YAML frontmatter 存结构化字段，正文原文照录；便于直接阅读、`grep`、手改和进 git。首次打开时自动导入旧 `memories.json`（改名为 `memories.json.migrated`），并从旧默认 `domain` 存储域合并缺失 id 的记录（写 `.domain-migration.json` 标记，旧域数据保留）。手改 frontmatter 支持未加引号的标量与 `[tag, tag]` 标签列表 |
| `domain` | 宿主存储域 `dshmem` 的 `records` 表，一条一个文档（`per-record`），通常位于 `~/.dsh/storages/dshmem/records/<id>.json` | 显式选择时使用；损坏的单条文档按 `backup-and-skip` 移出并记录日志，不拖垮整库；存储域不可用时回退 JSON |
| `json` | `${dataRoot}/memories.json`（默认 `~/.dsh/dshmem/memories.json`） | 临时文件 + fsync + 原子重命名；写入失败不会产生“假成功”；损坏文件保留原样并在错误信息里给出路径 |

默认 Markdown 文件示例（正文可直接编辑）：

```markdown
---
id: "m1kgwmjr134"
rev: 1
kind: "fact"
scope: "project"
scopeId: "e:\\codex\\dshmem"
importance: 4
tags: ["评测"]
source: "agent-tool"
sourceRef: {"sessionId":"session-a"}
createdAt: "2026-11-23T12:36:50.069Z"
updatedAt: "2026-11-23T12:36:50.069Z"
fingerprint: "..."
---

LongMemEval 难切片（12 题、每题约 300 条正文）：……
```

- 手改正文或 frontmatter 后重载插件即可生效；`id`、`rev`、`fingerprint` 等内部字段建议保留。通过 Engram 记忆页或工具修改时仍走版本检查与原子写入。
- 从旧默认 `domain` 升级：首次以 Markdown 打开时会导入旧域中尚未存在于 Markdown 的 id，并写入 `<dataRoot>/.domain-migration.json`；之后不再重复导入，旧域数据不删除。若显式把 `storage` 设回 `domain`，则继续读取旧域。

### 写一致性与容错

- 同一宿主内所有写入排在同一条队列上：“去重 / 版本检查 → 单条提交 → 索引更新”串行执行；提交成功后才更新内存与索引。
- JSON / Markdown 后端没有跨进程写锁，约定每个可写数据根由一个宿主独占。
- 存储写失败返回 `STORE_ERROR`，内存中不会留下幽灵记录；一个损坏的记录文件被移出并计一条警告，其余记录照常加载。

### 生命周期与治理

- **TTL**：过期记录在所有读路径立即不可见，但仍占位，直到被容量回收。
- **会话记录**：默认只驻进程内存；`persistSessionMemories: true` 时与长期记录写入同一存储，跨插件重载/DSH 重启恢复，会话销毁不自动删除，按 TTL 或显式 `memory_forget` 清理。
- **容量**：达到 `maxRecordsPerScope` 时，`safe` 策略按“过期 → 作废 → 超龄 scratch”回收；没有可回收对象时返回 `CAPACITY_REACHED`，不会静默删除有效事实。
- **去重**：同分区、同类型、同规范化正文直接返回既有记录；正文近似（字符二元组 Jaccard ≥ 阈值）只提示复核，仍然各自保存。
- **作废**：`memory_forget({mode:"invalidate"})` 或 `memory_update({invalidate:true})` 保留记录用于审计，但从所有读路径消失；`memory_list({includeInvalidated:true})` 可查看。
- **审计**：内存环形缓冲（默认 500 条），可选追加 JSONL；条目只含动作、时间、来源、id、版本、结果，**不含正文**。

## 可选增强

两个 provider 都是 `default` 导出的对象，用 `file:///…` 绝对路径或已安装包名在配置里指定；加载失败、超时或抛错时自动退回词法路径。

### 内置向量通道（OpenAI 兼容）

设置 `vector.enabled: true` 并填 `vector.baseUrl` 就会启用内置 provider，不需要额外安装包；`vector.provider` 只在没有 `baseUrl` 时生效。密钥三选一，优先级 **设置页的 `apiKey` > `apiKeyFile` > `apiKeyEnv`**：

- 设置页的 `apiKey`：最省事，输入框掩码、设置接口不回传明文，但值会随配置写进 profile 补丁（本机明文）。
- `apiKeyFile`：把 token 写进一个文件，配置里只留路径，适合桌面快捷方式启动、环境变量带不进来的情况。
- `apiKeyEnv`：只留变量名，密钥不落盘。

```yaml
vector:
  enabled: true
  baseUrl: https://your-endpoint.example/v1    # OpenAI 兼容的 /embeddings 端点
  model: text-embedding-3-small
  apiKey: ''                                   # 设置页填写即可；这里留空
  apiKeyEnv: DSHMEM_EMBEDDING_KEY
  apiKeyFile: ~/.dsh/embedding.key             # 可选；桌面快捷方式启动时环境变量常常带不进来
  topK: 8
  timeoutMs: 300000
  injectTimeoutMs: 6000
  concurrency: 5
  minScore: 0.45
  minScoreInject: 0.6
  maxCandidates: 200
```

先验证连通性，再重载插件：

```powershell
$env:DSHMEM_EMBEDDING_KEY = '...'; npm run check:embedding
# 或 node scripts/check-embedding.mjs --key-file ~/.dsh/embedding.key
```

- **代价**：一次冷召回最多把 `maxCandidates` 条记忆正文和查询一起发给端点（200 条约 6k tokens，`text-embedding-3-small` 的成本可忽略）；向量按“provider + 维度 + 正文指纹”缓存在进程内，之后每次只嵌入查询本身。
- **失败处理**：网络失败、401 或超时静默退回词法通道；自动注入超时只影响当前轮，后台嵌入会继续并回填缓存。诊断 `vector-degraded` 随 `view` 返回。
- **隐私**：启用后记忆正文与用户查询会发到该端点；默认关闭时插件自身不发起任何网络请求。
- **融合**：向量与词法各自排名后走 RRF；不会因为向量命中就绕开阈值或 token 预算。

自定义向量 provider 模块：

```js
// vector-provider.mjs
export default {
  id: 'my-embedding',
  dimension: 1024,
  async embed(texts, signal) {
    // 返回与 texts 等长的向量数组；注意转发 signal
  },
}
```

### LLM 蒸馏

```js
// distill-provider.mjs
export default {
  id: 'my-distiller',
  async extract({ userText, assistantText }, signal) {
    // 每条候选必须带 evidence，且 evidence 必须是本轮原文片段
    return [{ content: '本仓库用 pnpm test 运行测试', kind: 'decision', evidence: '用 pnpm test 跑测试' }]
  },
}
```

蒸馏在 `agent/turn-stopping` 只做入队（有界队列，满则丢弃并计数），抽取在自有截止时间内完成；候选的 `evidence` 必须能在本轮原文中找到，否则丢弃。默认只写 `session` 作用域；开启 `distill.allowPromotion` 后，provider 才能把带证据的候选显式晋升到 project / global。没有配置 provider 时不存在任何隐式写入。

### 重复失败观察

`observe.toolErrors: true` 后，同一工具同一错误重复 `threshold` 次会在下一次 pre-step 注入一条提醒（来源 `dshmem-observer`），不会自动写记忆。

## 开发、测试与发布

### 环境与依赖

- Node：项目 `engines.node >=22.19.0`；本地开发与 CI 推荐 Node 24（DSH 0.3.0 CLI 要求 `^24.22.3 || >=26.13.1`）。
- 宿主测试需要已安装的 DSH 运行时环境变量 `DSH_NODE_EXECUTABLE` 与 `DSH_INSTALL_DIR`；缺少时 `npm run test:host` 自动跳过，`npm run test:host:strict` 会失败。
- 依赖只装在项目内（`node_modules`）；宿主包是可选 peer 依赖，由 DSH 在运行时提供。

### 常用命令

```powershell
npm run typecheck    # 类型检查（tsc --noEmit）
npm run build        # 输出 dist/（noEmitOnError，失败不写半成品）
npm test             # 构建 + 151 个核心测试 + 28 个宿主测试（有 DSH 环境时运行）
npm run verify       # 类型检查 + 核心测试（不需要本机安装 DSH）
npm run test:unit    # 只跑核心测试（普通 node）
npm run test:host    # 只跑宿主测试（缺少 DSH 环境时跳过）
npm run test:host:strict # 宿主测试严格模式（缺少环境即失败）
# DSH 专项验收：自然记忆请求、任务检查点、会话邻近扩展、反馈
node scripts/run-host-tests.mjs --strict test/host/explicit-capture.test.mjs test/host/continuity.test.mjs
npm run package      # 构建并生成 release/ 离线包与校验和
npm run audit:memory         # 只读体检当前记忆库
npm run audit:memory:strict  # 发布前检查重复、过期和旧事实
npm run benchmark            # 自造语料离线回放
npm run profile-budget -- --records 5000 --queries 200   # 合成大语料分层预算实验
npm run score-decay          # scoreDecay 标定：16 题回放 + 标定语料
npm run check:embedding      # 向量端点连通性检查
npm run mcp -- --data-root ~/.dsh/dshmem   # 以独立 MCP stdio 服务运行
```

### 测试

- **151 项核心测试**（`test/*.test.mjs`）：配置归一化与 get-only volatile 包装解包、明确与自然记忆表达解析及模型记录指引注册（`test/capture.test.mjs`）、默认 Markdown 存储与旧 `domain` 一次性迁移、`persistSessionMemories` 会话记录持久化、手改 frontmatter 兼容（`test/markdown-store.test.mjs` / `test/store.test.mjs` / `test/service.test.mjs`）、MCP 协议握手与 `server/discover` 回退、8 个 MCP 工具及错误/只读行为、JSON 配置/环境变量/CLI 优先级、stdio CLI 进程与 Markdown 持久化（`test/mcp.test.mjs`）、检索与打分、会话邻近扩展、token 预算 / 分档 / 披露、视图 id 与诊断、去重与作废、容量回收、蒸馏与向量通道、客户端契约、记忆页聚合与读写 RPC / 归属页编辑规则（`test/dashboard.test.mjs`）、manifest 守卫（`test/manifest.test.mjs`）等，全部可在普通 Node 下运行，不依赖 DSH 安装。
- **28 项宿主测试**（`test/host/*.test.mjs`）：通过 `test/host/bootstrap.mjs` 的解析钩子直接从已安装 DSH 加载真实的 `defineTool`、`createUserMessage`、`defineDomain`、`evaluatePluginCompatibility`。`explicit-capture.test.mjs` 验证明确与自然记忆请求（含与自动召回并行、模糊表达与否定请求），`continuity.test.mjs` 验证任务检查点、恢复和反馈，`plugin.test.mjs` 覆盖会话记录默认清理与 `persistSessionMemories` 跨激活保留；其中 `runtime.test.mjs` 启动真实 Cordis 组合（storage + storage-json + storage-domain + session-data-persisted + session-projection + system-prompt + tools + tool-registry-native），按 profile 的方式挂载插件，经真实工具注册表调用 memory 工具、触发真实 `agent/pre-step` 瀑布，并确认显式 `storage: "domain"` 下记录以 `dshmem/records/<id>.json` 落盘和捕获指引提示段已注册；`contracts.test.mjs` 额外验证 get-only volatile 配置解包并用 `evaluatePluginCompatibility` 检查当前 manifest 接受运行中的 DSH 版本。
- **客户端**：`test/client.test.mjs` 用轻量 React mock 检查模块 id = 包名、槽位注册（配置槽位、turn-tail、侧栏 `engram` 图标与 `main` 页面）、owner `ConfigPageForm` 读取、turn-tail 的 `useChat` 上下文节点读取与 legacy 回退、展开后的诊断与注入记录解析、记忆页统计与记录渲染 / 只读模式，并驱动有状态 hooks 走完新建、编辑、作废和删除的 RPC 请求流程。

### 打包与发布

```powershell
npm run package
# 等价于：npm run build && node scripts/package.mjs
```

输出到 `release/`（已在 `.gitignore` 中忽略，不提交到仓库）：

| 文件 | 说明 |
|---|---|
| `dsh-engram-0.4.0.tgz` | `npm pack` 生成的 tarball，可直接作为插件安装 spec |
| `dsh-engram-0.4.0.zip` | 同一棵树，根目录 `dsh-engram-0.4.0/`；解压后本地目录安装；由脚本写入并逐条 CRC 回读校验 |
| `SHA256SUMS.txt` | 两个归档的 SHA-256 校验和 |
| `RELEASE_NOTES.md` | 当前版本 CHANGELOG 段落 + 安装说明 |

`scripts/package.mjs` 会校验必须存在的运行时条目（`dist/index.js`、`dist/mcp/cli.js`、`client/client.js`、`cordis.patch.yml`、locale、icon 等），并确认 tarball 不包含 `src/` 或 `test/`。

仓库已纳入 `dist/` 构建产物，可以直接从 GitHub 仓库安装；发布包只包含 `dist/`、`client/` 等运行时文件，不包含 `src/` 与 `test/`。GitHub Actions：

- **CI**（`.github/workflows/ci.yml`）：Ubuntu + Windows，Node 24；`npm ci` → 类型检查 → 构建 → 校验已提交 `dist/` 与源码一致 → 核心测试 → 宿主测试（无 DSH 环境时跳过）。
- **Release**（`.github/workflows/release.yml`）：推送 `v*` 标签时执行 `npm run verify`、构建、校验 `dist/`、运行打包脚本，并创建 GitHub Release 上传 `*.tgz`、`*.zip`、`SHA256SUMS.txt`，正文取 `RELEASE_NOTES.md`。

### 仓库结构

```text
src/
  index.ts            插件入口：配置、存储、服务、工具、钩子、卸载
  config.ts           配置接口、默认值与归一化（纯函数，可在无宿主环境测试）
  config-schema.ts    schemastery 配置声明（设置页 / 加载器校验）
  host/
    types.ts          只声明本插件用到的宿主结构
    contracts.d.ts    @deepseek-ai/* 的环境类型声明（按 DSH 0.3.0-rc.2 校对）
    identity.ts       会话 / 项目身份解析与缓存
    prestep.ts        自动召回决策（纯逻辑，可单测）
    runtime.ts        工具注册、钩子、会话状态、失败观察、卸载
  memory/
    record.ts         原子记录 schema、指纹、别名与 ID
    scope.ts          分区、可见域、项目根探测
    service.ts        remember / recall / update / forget / list 与写队列
    cursor.ts         列表游标
    errors.ts         稳定错误码
  search/
    tokenize.ts       NFKC / 大小写、CJK n-gram、标识符、二元组
    index.ts          分区倒排索引与打分
    rank.ts           RRF 融合、同分规则、Jaccard
    budget.ts         token 估算、分层预算装包、分档渲染与披露
  context/
    block.ts          注入块渲染（全文 + 摘要两档）与预算调用
    view.ts           不可变上下文视图：id 摘要、层、诊断、预算
  storage/            记录存储接口、存储域后端、Markdown / JSON 后端、选择逻辑
  governance/         容量回收、审计
  providers/          provider 契约、懒加载、向量通道、蒸馏、有界队列
  tools/definitions.ts 记忆与任务工具的定义与渲染
  mcp/
    server.ts         MCP 协议核心：JSON-RPC 2.0、initialize、tools/list、tools/call
    tools.ts          8 个 MCP 工具的参数 schema、执行与文本渲染
    runtime.ts        独立 MCP 运行时：配置、存储、向量通道、身份与工具装配
    options.ts        JSON 配置 / ENGRAM_* 环境变量 / CLI 参数合并
    stdio.ts          newline-delimited JSON-RPC stdio 传输
    cli.ts            engram-mcp 可执行入口（package.json bin）
client/client.js      浏览器半边：配置卡 + 回合尾部记忆视图（模块 id = dsh-engram）
locale/               en / zh 显示元信息
cordis.patch.yml      插件行插入（id: dshmem，name: dsh-engram）
dist/                 构建产物（仓库纳入，供 GitHub 直接安装；含 dist/mcp/cli.js）
test/
*.test.mjs          151 项核心测试（含 manifest 守卫、MCP 协议/工具/CLI、自然记忆请求解析、存储迁移与会话持久化）
host/               28 项宿主契约与插件行为测试
  calibration/        自造语料（bank / queries / profile-mix）
scripts/
  benchmark.mjs       自造语料离线回放（单跳 / 多跳 / 时序 / 负例）
  profile-budget.mjs  合成大语料分层预算实验
  score-decay.mjs     scoreDecay 标定
  audit-memory.mjs    记忆库只读体检与发布前检查
  run-host-tests.mjs  用 DSH 自带 Electron 运行时跑宿主测试
  package.mjs         生成 release 离线包（tgz + zip + SHA256SUMS + RELEASE_NOTES）
  longmem-batch.mjs   LongMemEval 批量检索评测
  check-embedding.mjs 向量端点连通性检查
.github/workflows/    CI 与 Release 流水线
```

### 设计取舍

- **记录 id**：`m` + 10 位 base36（11 字符），注入块里每条引用只占约 3 tokens；冲突时重试，风险可忽略。
- **词法打分**：IDF 加权覆盖率 + 子线性压缩 + 精确加成；标定中其排名质量优于 BM25、Dice 等候选（AUC 0.915 vs 0.85–0.88）。
- **文本规范化**：存储与渲染保留原文（含中文标点），只在匹配与指纹时做 NFKC；否则“，：”会被改成 ASCII。
- **索引**：常驻内存、按分区懒建；10,000 条时冷建索引约 300 ms、热召回 p95 约 22–26 ms，索引常驻堆约 50 MB，足够当前规模。
- **写入**：确定性直存只对可识别的记忆请求、明显的持久偏好/项目决定触发；开启时模型也会收到指引，在用户自然表达持久偏好、纠正或项目事实时考虑调用 `memory_remember`，但普通闲聊不会由直存路径自动落盘。另可配置并成功加载蒸馏 provider 进行后台写入。
- **任务续接**：`memory_checkpoint_save` 保存任务状态，`memory_checkpoint_resume` 按任务名召回检查点，并在预算内补入同一来源会话的邻近记录。
- **反馈**：对 `memory_recall` 或自动注入返回的 `view.id` 调用 `memory_feedback`，只把分类和记录 id 写入审计，不保存自由文本。
- **隐私提示**：启用向量或蒸馏时，插件激活会在 DSH 日志明确提示可能外发的数据类型；默认关闭两者时插件不发起网络调用。
- **详情页**：不声明 `meta.detail`，功能与用法写在插件描述与 README 回退中。

## 已知限制

- 默认词法通道的自动召回覆盖“与记忆共享稀有词 / 标识符”的追问约 52%；同义改写（如“夜间配色” ↔ “深色主题”）只能靠可选向量 provider，标定中这类正样本占 16%。
- 证据会话召回已达 96%，答案轮次覆盖曾受限。现在可通过 `sessionWindow` 补入同一来源会话的邻近记录，但只有带来源事件序号的新写入记录可扩展，旧记录仍需显式召回或重新保存。
- 启用向量通道后，首次召回最多嵌入 200 条记忆正文，冷启动多几百毫秒到数秒；之后命中进程内缓存，只嵌入查询。端点不可用时自动退回词法，不阻塞对话。
- 单字中文查询不做 n-gram 扩展，仅接受标签或原文子串命中，避免召回噪声。
- JSON 回退存储每次写入重写整文件，适合 ≤2000 条的分区；Markdown 后端每次写入一条文件。更大规模建议使用存储域后端。
- 10,000 条时热召回 p95 约 25 ms、索引常驻堆约 50 MB；再大应改为倒排候选集 + 存储域 / SQLite，而不是全分区扫描。
- 自动注入中非首条正文超过 280 码点会被截断（首条按 `firstHitChars` 放宽）；需要完整原文时调用 `memory_recall`。
- `firstHitChars`（字符）与 `injectTokens`（token）是两套单位：默认 900 字符 / 512 tokens 下，中文首条实际在约 500 字处就被预算截断；要提高长回答的答案覆盖需提高 `injectTokens`。
- 预算只约束本插件渲染出的块，不含宿主消息封装开销；`usage.tokens` 是估算值，不是分词器实测值。
- 会话级记忆默认不落盘（开启 `persistSessionMemories` 后才会写入所选存储）；宿主的对话历史保留策略与插件存储生命周期是两件事。
- 自动注入的预算只约束本插件贡献的块，不包含宿主已有对话。
- 插件自身的 LLM 蒸馏与向量调用只在显式配置 provider 后发生；默认配置下网络与模型调用为 0。

## 许可与链接

- 许可证：[MIT](LICENSE)
- 变更记录：[CHANGELOG.md](CHANGELOG.md)
- 源码仓库：<https://github.com/Wanaki-Ame/DSHMem-engram>
- 问题反馈：<https://github.com/Wanaki-Ame/DSHMem-engram/issues>
- 发布包：<https://github.com/Wanaki-Ame/DSHMem-engram/releases>

## 参考项目

- dsh-mnemon（`omdsh-dev/dsh-mnemon`）：<https://github.com/omdsh-dev/dsh-mnemon>
