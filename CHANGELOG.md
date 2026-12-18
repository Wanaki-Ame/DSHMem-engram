# 更新日志

本文件记录 Engram（原 DSHMem）的版本变更。格式参考 Keep a Changelog，版本号遵循语义化版本。

## [Unreleased]

### 新增

- 记忆直存扩展：除“记住：”/“remember:”外，支持“帮我记一下”“别忘了”“记得…”“以后都…”等中文自然表达和 “remember that…”“keep in mind that…”“don't forget: …”“From now on…” 等英文自然表达；明显的持久偏好与项目决定（“以后…”/“from now on…”、“我们决定…”/“We decided…”）整体归类为 `preference` / `decision`，疑问句、否定请求和空泛计划不会触发。
- 新增系统提示段 `dshmem:capture-guidance`：`autoCaptureExplicit` 开启时向当前模型提供轻量记录指引，引导其对隐含表达的持久用户偏好、纠正或已确立项目事实考虑调用 `memory_remember`（每回合至多一条，先对比已有记忆，跳过重复、秘密、临时进展、猜测、助手自述和已由插件保存的内容，尊重“不要记住”请求）；不调用额外模型或后台 Agent。
- 扩展 `test/capture.test.mjs` 覆盖模糊表达解析与指引注册，增加独立的 DSH 宿主验收文件 `test/host/explicit-capture.test.mjs`，覆盖保存、确认、提交去重、只读失败、关闭开关与自然表达；真实组合测试确认提示段注册。
- 增加任务检查点 `memory_checkpoint_save` / `memory_checkpoint_resume`、来源会话邻近扩展 `sessionWindow` 和 `memory_feedback` 反馈工具。
- 配置卡新增 `autoCaptureExplicit` 与 `sessionWindow` 开关；显式记忆指令与自动召回可在同一回合同时生效（召回先于直存评估，确认消息最后注入）。
- 客户端可视化升级：对话回合尾部的“记忆视图”摘要改为可展开的“Engram 本回合记忆”卡片，包含预算条、视图元信息、分层计数、全部诊断码的中英说明，以及从注入快照正文解析出的记录列表。
- 新增侧栏“Engram 记忆”页（`sidebar.panellist` id `engram` order 35 + `main` key `engram`）：汇总有效 / 已作废 / 已过期数量与作用域分布，支持内容 / 标签 / ID 检索、作用域 / 类型 / 状态过滤和分页加载。
- 记忆页支持用户直接编辑：右上角“新建记忆”（内容 / 类型 / 保存到全局或已有项目分区 / 标签）、每条有效记录的“编辑”（正文 / 重要度 / 标签，带修订冲突处理）、“作废”（可选原因）和“删除”（二次确认）；作废与过期记录仅可查看，`readOnly` 配置下禁用编辑入口并展示说明。数据经认证的 Connection RPC 通道 `/dsh-engram-memory` 读写：`list` 调用 `MemoryService.inventory`（新增 `writable`、`allowGlobal`、`partitions`），`create` / `update` / `forget` 调用新增的 `rememberAsOwner` / `updateAsOwner` / `forgetAsOwner`，复用与 `memory_remember` / `memory_update` / `memory_forget` 相同的 `remember` / `update` / `forget` 规则，来源固定为 `user`。
- 客户端清单声明 `@deepseek-ai/dsh-client-connection` 模块加载顺序依赖，页面按可选连接读写（不可用时给出可重试提示）；新增 `test/dashboard.test.mjs` 覆盖聚合、过滤、分页、归属页写入规则与 RPC 校验，并扩展 `test/client.test.mjs` 的槽位、卡片、页面渲染断言及新建 / 编辑 / 作废 / 删除交互流程测试。
- README 改为中英双语：默认显示中文 `README.md`，顶部切换 [English](README.en.md)；离线包与发布包同时包含两份文档。
- **独立 MCP 服务**：新增 `dist/mcp/cli.js`（`bin: engram-mcp`，`npm run mcp`），作为 stdio MCP 服务供兼容 MCP 的 Agent 使用，不依赖 DSH 宿主。注册与 DSH 插件同名的 8 个工具（`memory_remember`、`memory_recall`、`memory_update`、`memory_forget`、`memory_list`、`memory_checkpoint_save`、`memory_checkpoint_resume`、`memory_feedback`），复用 `MemoryService`、Markdown/JSON 存储、向量通道、作用域与身份规则，默认共享 `~/.dsh/dshmem`。协议实现 newline-delimited JSON-RPC 2.0，支持 `2025-11-25` / `2025-06-18` / `2025-03-26` / `2024-11-05` / `2024-10-07`；对新版 `server/discover` 探测返回 method-not-found 以回退 `initialize`；初始化返回 `instructions` 记录指引，不启动额外模型、不自动写入普通对话。支持 `--config`（JSON，完整 `DshMemConfig`）、`--data-root`、`--storage`、`--cwd`、`--session-id`、`--project-id`、`--read-only`、`--persist-session-memories` 与 `ENGRAM_*` 环境变量；新增 `test/mcp.test.mjs`（5 项核心测试），并用官方 MCP TypeScript 客户端 SDK 2.2.0 实连验证通过。
- **默认长期存储改为 Markdown**：长期记忆默认写入 `~/.dsh/dshmem/memories/<id>.md`（YAML frontmatter + 正文，一条一个可读可改的 `.md`）。首次以 Markdown 打开时自动从旧默认 DSH `domain` 存储域导入 Markdown 中不存在的 id，并写入 `<dataRoot>/.domain-migration.json` 标记只迁移一次；旧域数据保留不删除。`storage` 仍可显式设为 `domain` 或 `json`。frontmatter 手改兼容未加引号的标量与 `[tag, tag]` 标签列表，正文可直接编辑后重载。
- **可选的会话记忆落盘**：新增 `persistSessionMemories` 配置（默认 `false`）及配置卡开关；默认仍只驻进程内存，开启后 `session` 作用域记录写入所选存储、跨插件重载与 DSH 重启恢复，且会话销毁时不自动删除（按 TTL 或显式 `memory_forget` 清理）；关闭时若存储中存在已落盘的 session 记录会告警并忽略。

### 修复

- 修复真实 Cordis 组合下整表 `volatile` 配置以仅暴露 `get()` 的包装传入、此前未被解包导致 profile 覆盖/配置卡设置回退默认值的问题；`storage`、`persistSessionMemories` 等配置现在会真正生效。

## [0.4.0] - 2026-12-17

### 适配 DSH 0.3.0（含 0.3.0-rc.2）

- **宿主测试与工具注册表**：安装的 DSH 0.3.0 已将 `@deepseek-ai/dsh-tool-executor-native` 更名为 `@deepseek-ai/dsh-tool-registry-native`（根工具注册表），`ctx.tools.schemas()` 移除。真实 Cordis 组合测试改挂 `dsh-tool-registry-native`，并补齐 `dsh-session-data-persisted` + `dsh-session-projection` 依赖链（0.3.0 的 `SystemPrompt` 注入 `sessionProjections`，`ToolsService` 注入 `systemPrompt`）；工具清单改从 `ctx.tools.getAll()` 读取。新增宿主测试：用安装内 DSH 自带的 `evaluatePluginCompatibility` 验证 `engines.dsh` 接受当前运行版本。
- **客户端模块 id**：`client/client.js` 的 `__ModuleLoader__.load({ id })` 由 `dshmem` 改为包名 `dsh-engram`。DSH 0.3.0 的 `client-modules` 按包名标识浏览器 bundle，id 不匹配会让客户端半边整包加载失败。
- **配置卡片槽位**：`plugins.bundle.config` / `plugins.row.config` 的注册键改为以包名为准（`dsh-engram`、`dsh-engram#dshmem`），同时保留旧别名键 `dshmem`、`dshmem#dshmem`，兼容按旧依赖别名安装的 profile。卡片优先使用 0.3.0 槽位传入的 `ConfigPageForm`（`props.form`），拿不到时回退到插件自己的 `ctx.configForms.get('dshmem')`。
- **回合视图**：`conversation.chat.turnTail` 在 0.3.0 的 owner props 只有 `{ turn, seq, openFile }`，记忆视图改为通过标准 prop `useChat` 从当前 Turn 的对话节点里读取（注入消息在 Chat 里是 `context` 节点，`source.view` 保留不变）；Turn 索引尚未加载时回退扫描 `snapshot.legacy.nodes`，旧版 props 形态继续兼容。
- **版本声明**：`engines.dsh` 改为 `>=0.2.2-rc.2 <0.4.0-0`（DSH 的兼容检查启用 `includePrerelease`，该范围覆盖 0.3.0-rc.2 及 0.3.x 正式版）；三个宿主 peer 依赖同步该范围并标记为 `optional`，安装插件时不再自动拉取旧版宿主包。
- **存储域声明**：`DOMAIN_SPEC` 改为本地字面量（与宿主 `defineDomain` 校验同形），去掉模块顶层对 `@deepseek-ai/dsh-storage-domain` 的静态导入；`openRecordStore` 的 JSON 回退路径因此可在普通 Node 下直接测试，宿主契约测试仍用真实 `defineDomain` 验证接受。运行时真实组合（domain 后端落盘/删除）保持通过。
- **文档与元信息**：README 宿主联调基线更新为 0.3.0-rc.2；locale 元信息标题由 DSHMem 改为 Engram。

### 工程化

- **用户端打包**：新增 `scripts/package.mjs`（`npm run package`）生成 `release/dsh-engram-<version>.tgz`（npm pack，可直接作为插件安装 spec）、`release/dsh-engram-<version>.zip`（同树、根目录 `dsh-engram-<version>/`，解压后本地目录安装）、`SHA256SUMS.txt` 与 `RELEASE_NOTES.md`；打包时校验运行时入口清单与 ZIP 中央目录的逐条 CRC。
- **仓库可直接安装**：仓库纳入构建产物 `dist/`（不再忽略），从 GitHub 仓库地址安装无需在用户机器上构建。
- **CI / 发布**：新增 `.github/workflows/ci.yml`（Node 24，类型检查 + 构建产物一致性检查 + 单元测试）与 `.github/workflows/release.yml`（推送 `v*` 标签时构建、打包并创建 GitHub Release 上传归档与校验和）。
- **测试**：新增 `test/manifest.test.mjs`（manifest 导出、`files`、engines、补丁行、locale 元信息）与客户端 0.3.0 形态测试（模块 id、槽位键、owner form、`useChat` turn-tail），更新宿主测试。核心测试 120 → 125，宿主测试 19 → 20。
- `tsconfig.json` 增加 `noEmitOnError`，编译失败不再写入半成品 `dist/`。
- 清理开发依赖：宿主 peer 设为可选后，干净安装只剩 `zod`、`typescript`、`@types/node` 及其传递依赖；`package-lock.json` 重新生成。

## [0.3.0] - 2026-12-01

### 变更（不兼容）

- **更名**：产品名 DSHMem → **Engram**，包名 `dshmem` → **`dsh-engram`**。内部标识保持不变：插件行 `id` 仍为 `dshmem`、工具名仍为 `memory_*`、存储域与 `dataRoot` 仍为 `dshmem` / `~/.dsh/dshmem`，已有数据与设置命名空间无需迁移。升级时需要把 profile 补丁里的 `name: dshmem` 改成 `name: dsh-engram`（`cordis.patch.yml` 已同步）。

### 新增

- **上下文视图（context view）**：每次召回/注入返回不可变的 `view` 信封——`view.id`（`view:<12 hex>`，输入为 kind、query、预算、命中 `id@rev`、渲染文本与诊断，同输入必得同 id）、`view.budget`、`view.layers`（`recall` / `profile` 各贡献多少条）、`view.diagnostics`、`view.dropped`、`view.stubbed`。自动注入的审计条目记录 `viewId`。
- **预算 v2**：在"对最终渲染串重新计数"的不变量周围增加三条策略——
  - **分档渲染**：整条放不下时降级为一行摘要（`stubChars`，默认 40；保留 `scope · kind · id@rev` 与预览），摘要也放不下才丢弃；结构化命中带 `stub: true`。
  - **截断披露**（`discloseTruncation`，默认开）：有丢弃时在块末追加"另有 N 条未展示"，并**预先为这行预留 token**，保证追加后仍不超预算。
  - **边际效用门限**（`scoreDecay`，默认 0 关闭）：低于 `最高分 × decay^位次` 时停止填充，默认关闭以免改变已标定的召回。
- **诊断码**：`vector-degraded` / `budget-dropped` / `budget-stubbed` / `first-hit-capped` / `profile-budget-capped` / `dedupe-dropped` / `session-cap-dropped` / `profile-truncated` / `records-truncated`。向量通道降级不再只是日志，而是随 `view.diagnostics` 返回。
- **每项预算上限**：`perItemRatio`（打包策略层，默认 1），可防止单条长命中吃掉全部预算。
- **首条预算比例** `firstHitRatio`（0.05–1，默认 1）：首条最多占用预算的比例。默认 1 保持"一条深读"的标定行为；调低（如 0.5）把预算让给更多条，代价是首条正文变浅。实测 16 题离线回放三种比例均为 13/16，标定语料可达召回均为 24/46（52.2%），因此默认不变。
- **首条截断诊断** `first-hit-capped`：首条正文被预算截断时随 `view.diagnostics` 返回，并提示"加预算或调低 firstHitRatio"。
- **分层预算** `profileTokens`（默认 128，0 = 不预留）现在真正生效：开启 `autoProfile` 且命中稳定记忆时，稳定层先按该额度渲染，主召回层使用剩余额度；两层仍是同一条消息、同一个硬预算。打包器为此改为按"层"工作（`packLayers`），每行都以"标题 + 已提交内容 + 新行"重新计数。
- **稳定层截断诊断** `profile-budget-capped`：稳定层被自己的额度裁掉时随 `view.diagnostics` 返回。
- **大语料验证**：新增 `scripts/profile-budget.mjs`（`npm run profile-budget`）。5,000 条合成记忆 / 200 条查询、512 预算下，`profileTokens=0` 的目标命中率 35.5%、平均 418 tokens；`profileTokens=64` 起目标命中率 100%、平均 233 tokens。LongMemEval-S（50 题 × 20 会话）分层改造前后 `evidenceAt5` 48/50、`answerAt10` 42/50、`answerInHits` 21/50 不变，`answerAt5` 37→38，tokens 2891→2898。
- **设置卡补齐预算旋钮**：浏览器配置卡现在渲染 `firstHitChars`、`firstHitRatio`、`stubChars`、`discloseTruncation`、`scoreDecay`、`tokenCalibration`（`profileTokens` 原有），标签走 locale，保存仍写回同一配置命名空间。
- **对话内视图摘要**：自动注入的消息 `source` 新增 `view`（id、limit、used、layers、diagnostics、dropped、stubbed）；浏览器半边注册 `conversation.chat.turnTail`（`dshmem-turn-view`），从槽位数据或会话事件读取并渲染一行"记忆视图 · N 条 · used/limit tokens · 诊断: …"。无数据返回 `null`，旧 shell 缺槽位时安全跳过，不新增 RPC。
- **`scoreDecay` 标定**：新增 `scripts/score-decay.mjs`（`npm run score-decay`）。16 题回放与标定语料在 0/0.4/0.5/0.6 均为 13/16、可达召回 24/46、误注入不变，0.8 降到 10/16；LongMemEval-S 下 0.5/0.6 指标不变而 tokens 仅省约 0.5%。因此默认保持 0，只在自有语料复跑不丢分时再考虑 0.5–0.6。
- **文档准确性**：README 五工具表补回真实返回/参数字段（`scope`、`considered`、`view`、`includeInvalidated`）。
- **token 校准**：`tokenCalibration`（0.3–1.5，默认 1），估算器 id 会带上校准因子（`heuristic-cjk-v1@0.6`）。

### 修复

- **截断不再切开代理对**：预算截断改为按 Unicode 码点切片，含 emoji 的长正文不会产生孤立代理对（`encodeURIComponent` 可验证）。
- **首条放不下时不再直接降级为摘要**：仍优先截断正文，保持"最强命中给出可读正文"的既有语义。

### 测试

- 核心测试 78 → **120**（新增预算策略、分层预算、视图摘要、分档渲染、诊断、码点安全、设置卡与回合视图用例），宿主测试 19 项保持全绿；`npm test` 通过。

### 文档

- README 增加「上下文视图与预算 v2」一节，说明 `view` 字段、三条预算策略、`firstHitChars`（字符）与 `injectTokens`（token）的单位张力，以及分层预算的大语料实测表。


## [0.2.0] - 2026-11-29

### 新增

- **Markdown 存储后端**（`storage: markdown`）：一条记忆一个 `.md` 文件，YAML frontmatter 存结构化字段、正文原文照录，方便用户直接阅读、`grep`、手改和进 git；旧的 `memories.json` 会在首次打开时自动导入并改名为 `.migrated`。默认仍为 `domain`，避免升级后旧数据“看起来消失”。
- **记忆审计工具** `scripts/audit-memory.mjs`（`npm run audit:memory` / `audit:memory:strict`）：检查重复与近似重复、过期记录、旧配置事实、`preference`/`lesson` 缺失、重要度集中度、同主题超过 2 条；支持 Storage Domain、JSON、Markdown 三种后端。
- **浏览器端配置卡片**：通过 `plugins.bundle.config` 槽在插件页渲染「记忆参数」表单，直接读写同一个设置命名空间；`vector.apiKey` 为只写字段，界面掩码、接口不回传明文。
- **向量注入双门槛**：`vector.minScore`（候选，0.45）与 `vector.minScoreInject`（自动注入，0.60）分开标定。
- **嵌入并发**：`vector.concurrency`（默认 5，上限 5），批内顺序保持不变；`vector.timeoutMs` 默认提到 300s，`vector.injectTimeoutMs` 默认 6s——注入超时只降级当前轮，后台继续嵌入并回填缓存，避免“永远超时、缓存永远建不起来”。
- **同会话命中上限** `maxHitsPerSession`（默认 0 = 不限制）：可选治理手段，实测在 top-k=10 下开启会丢掉答案轮次，因此默认关闭。
- **冲突记忆的新近优先** `recencyBand`（实验项，默认 0 = 关闭）：RRF 分数落在同一窄带内时优先较新的记录。MemoryAgentBench 冲突消解 6k 规模上答案进 top-1 从 38/50 提到 42/50、top-5 保持 50/50；但 32k 规模下降到 11/20（基线 15/20），因此不做默认开启。
- **评测驱动的两个新开关**：`dedupeHits`（同一次召回丢弃近重复命中，默认开；LongMemEval 50 题与 MemoryAgentBench 100 题上均为噪声内持平）；`supersedeOnWrite`（写入时作废高相似冲突旧记录，默认关；MemoryAgentBench 100 题无稳定收益）。`showDates`（默认关）可在注入块里给每条记忆加日期前缀，解决“证据在 top-1 但只有 yesterday、算不出多少天前”的判分发现。
- **首条正文预算** `firstHitChars`（默认 900）：注入块给第一条命中更大空间，长回复里的答案（清单类助手回答）不再被 280 字符截断；打包器改为“首条放不下就截断”而不是丢弃整块。12 题样本上答案覆盖 5/12→6/12，平均注入 token 300→359。
- **人工判分样例**：按完整上下文逐题判分 5 题，结论是 2 题可答、3 题不可（缺时间信息、聚合证据不足、长列表被截断）；据此加入了首条正文预算与截断回退。
- **多证据覆盖指标**：LongMemEval 多证据题（≥2 个证据会话）在 top-10 内全部命中 29/32（91%）。- **评测**：`scripts/longmem-batch.mjs` 与 `scripts/slice-longmem.py`，基于 LongMemEval 的 `longmemeval_s` 划分（500 题 × 每题约 50 会话）做检索评测，支持 10%–20% 采样与按题型分层；`scripts/eval-profile-mix.mjs` 对照 `autoProfile` 开关对项目召回的影响；`scripts/mab-convert.py` 与 `scripts/mab-conflict-eval.mjs` 接入 MemoryAgentBench 冲突消解（456–2311 条冲突事实）。

### 变更

- 查询词法过滤通用对话填充词，正文索引不受影响。
- `lexicalMode=bm25`、`queryAliases`、`autoProfile` 作为可选实验项，默认行为不变。
- 配置页字段全部改为中文说明，并由 `volatile` 字段驱动 DSH 设置表单。

### 修复

- 过期/冲突记忆不会与更新后的事实同时注入（`update` 版本冲突拒绝、`invalidate` 作废、TTL 过期）。
- 全角标点在存储与渲染中保持原样（仅匹配时做 NFKC 归一）。
- 审计脚本对「p50 多 0.45 秒」这类表述的误报。

### 已知限制

- 长语料下列表逐轮排序会稀释 top-k：`longmemeval_s` 50 会话/题时证据会话 top-5 约 11/12，100 会话/题时降到 4/6。
- 向量冷启动成本随语料线性增长（约 500 条正文 ≈ 8 秒，1000 条 ≈ 22 秒）。
- 聚合类问题（求和、计数、平均）检索层无法给出答案，只能保证证据进上下文。

## [0.1.0] - 2026-11-23

首个可用版本：五个记忆工具、词法 n-gram 召回 + RRF、token 预算注入、作用域与版本治理、TTL/容量回收、审计与观测、可选向量与 LLM 蒸馏 provider。
