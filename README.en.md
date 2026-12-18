[简体中文](README.md) | **English**

# Engram (dsh-engram)

[![CI](https://github.com/Wanaki-Ame/DSHMem-engram/actions/workflows/ci.yml/badge.svg)](https://github.com/Wanaki-Ame/DSHMem-engram/actions/workflows/ci.yml)

A long-term memory plugin for DeepSeek Harness, also available as a standalone MCP-compatible stdio server. Engram treats every memory injection as a replayable, auditable "compiled result": within the token budget it selects memories, renders them into a block, and hands the budget, layers, drops, degradation diagnostics, and a stable view id to the host and UI.

- Current version: **0.4.0**; for changes see [CHANGELOG.md](CHANGELOG.md)
- Tested / validated host: **DSH 0.3.0-rc.2**; `engines.dsh`: `>=0.2.2-rc.2 <0.4.0-0`
- Repository: <https://github.com/Wanaki-Ame/DSHMem-engram>
- Releases: <https://github.com/Wanaki-Ame/DSHMem-engram/releases>
- License: MIT (see [LICENSE](LICENSE))

Zero external services by default: local records + an n-gram inverted index + token-budgeted blocks with a view envelope. Vector recall and LLM distillation are optional providers, off by default; when unavailable, the plugin automatically falls back to the lexical path without affecting the main reasoning chain.

## Features at a Glance

- **Memory and task tools**: five core memory tools plus `memory_checkpoint_save` / `memory_checkpoint_resume` / `memory_feedback`, with stable error codes, optimistic version checks, and traceable feedback.
- **MCP server**: the same memory and task tools are available as a standalone MCP stdio server (`engram-mcp` / `dist/mcp/cli.js`) for MCP-compatible agents; it shares the default `~/.dsh/dshmem` Markdown store and sends MCP instructions that guide the agent to use the memory tools when appropriate.
- **Direct memory-command capture and natural-expression capture**: when users make memory requests explicitly or naturally — such as “记住：”, “帮我记一下”, “别忘了”, “remember that”, or “keep in mind that” — the plugin saves the original text directly and confirms it; durable preferences of the form “以后都… / from now on…” and project decisions of the form “我们决定… / we decided…” are also saved directly and classified automatically. When enabled, the plugin also registers a lightweight capture guidance with the system prompt, so the current model considers calling `memory_remember` for genuinely implicit durable preferences, corrections, or project facts; ordinary chit-chat is not written deterministically by direct capture.
- **Three scopes**: `session` → `project` → `global`; recall and by-id operations use the same visibility check.
- **Automatic recall**: injected once before each new real user input, deduplicated by message id; tool loops, retries, and rejected steps neither repeat nor swallow recall.
- **Auditable context views**: each recall / injection produces an immutable `view` (budget, layers, drops, stubs, diagnostic codes, stable `view.id`).
- **Budget v2**: recounting over the final rendered string; tiered rendering (a full record that does not fit degrades to a one-line summary), truncation disclosure, first-hit budget ratio, layered stable budget, and token calibration.
- **Optional enhancements**: an OpenAI-compatible vector channel (RRF fusion) and LLM distillation, both loaded on demand, degradable, and off by default.
- **Client experience**: a plugin-page configuration card, injected-message `source.view`, an expandable "this-turn memory" card at the tail of each chat turn, and a sidebar "Engram Memory" browse page (stats, search, filtering, pagination, and direct create/edit/invalidate/delete).

## Version and Compatibility

### 0.4.0 Update Summary

- Adapted to **DSH 0.3.0** (including 0.3.0-rc.2): host tests now use the root tool registry `dsh-tool-registry-native`, and the `session-data-persisted` + `session-projection` dependency chain is complete; added `evaluatePluginCompatibility` host tests to validate `engines.dsh`.
- Client module id matches the package name (`dsh-engram`); config slots cover `dsh-engram` / `dsh-engram#dshmem`; the card prefers reading the `ConfigPageForm` passed in the 0.3.0 slot.
- The turn-tail view now uses the 0.3.0 standard `useChat` prop and reads the memory view from the current Turn's Chat `context` node.
- `engines.dsh` expanded to `>=0.2.2-rc.2 <0.4.0-0`; host peer dependencies are optional, so a clean install only pulls `zod`, `typescript`, and `@types/node`.
- Added `scripts/package.mjs`, CI, and the Release workflow; the build output `dist/` is committed, so installing from the GitHub repo no longer needs a build.

See [CHANGELOG.md](CHANGELOG.md) for the full changelog.

### Identifiers

The identifiers used by the plugin are as follows (kept stable across upgrades):

| Item | Value |
|---|---|
| Package / bundle name | `dsh-engram` |
| Plugin row id / profile override id | `dshmem` |
| Tool names | The five core `memory_*` tools, plus `memory_checkpoint_save`, `memory_checkpoint_resume`, and `memory_feedback` |
| MCP entry / command | `dist/mcp/cli.js` / `engram-mcp` (stdio, newline-delimited JSON-RPC 2.0) |
| Storage domain / settings namespace | `dshmem` |
| Data directory | `~/.dsh/dshmem` (default Markdown records in `memories/`; the JSON fallback is here too); the legacy storage domain `~/.dsh/storages/dshmem/` only serves as the source for the first automatic migration |

### Upgrading

- **Upgrading from an earlier version**: if the profile has no `dsh-engram` dependency yet, remove the old plugin entry and re-add it via "Install"; config overrides written as `id: dshmem` in `cordis.patch.yml` continue to take effect, and data, settings, and tool names stay unchanged.
- **Default storage switched to Markdown**: on first activation with default config, records in the legacy default `domain` storage domain that do not yet exist in Markdown are imported into `~/.dsh/dshmem/memories/`, and a `<dataRoot>/.domain-migration.json` marker is written; legacy domain data is kept. To keep using the storage domain, explicitly set `storage` to `domain` in the profile.
- **DSH upgrade to 0.3.0**: `engines.dsh` now covers `0.3.x` (`includePrerelease` matching, including `0.3.0-rc.2`). The DSH 0.3.0 CLI / running from source requires Node `^24.22.3 || >=26.13.1` (the desktop app bundles Node 24.22.3); the plugin's own `engines.node` is `>=22.19.0`, but Node 24 is recommended for development and testing.
- **0.2.x compatibility**: `engines.dsh` still allows 0.2.x from `0.2.2-rc.2`; the client keeps legacy prop fallbacks. This round's real-machine validation was based on DSH 0.3.0-rc.2; 0.2.x was not re-run through real-machine session regression in this round.

### Environment Requirements

- DSH `>=0.2.2-rc.2 <0.4.0` (validation baseline `0.3.0-rc.2`).
- Node `>=22.19.0`; running the DSH 0.3.0 CLI requires Node `^24.22.3 || >=26.13.1`.
- When running this repository's scripts, install dependencies only inside the project (`npm install`); do not install globally.

## Installation

### Option 1: Install from the GitHub Repository (Recommended)

1. Open DSH's "Plugins → Add plugin".
2. Enter the repository URL `https://github.com/Wanaki-Ame/DSHMem-engram` (or `github:Wanaki-Ame/DSHMem-engram`).
3. After installation, confirm that bundle `dsh-engram` and its row `dshmem` are enabled; reload or restart DSH as prompted, then create a new session to use it.

No build on the user's machine is required: the repository already contains the built `dist/` and `client/`; DSH's plugin manager handles the pnpm install and bundle registration.

### Option 2: Offline Bundle (GitHub Release Assets)

Download the current version (`v0.4.0`) from [Releases](https://github.com/Wanaki-Ame/DSHMem-engram/releases):

| File | Usage |
|---|---|
| `dsh-engram-0.4.0.zip` | Extract to a `dsh-engram-0.4.0/` directory, then select that directory in "Add plugin → Local directory" |
| `dsh-engram-0.4.0.tgz` | Enter as the install spec (or enter a local absolute path) |
| `SHA256SUMS.txt` | Verify the download: `Get-FileHash <文件> -Algorithm SHA256` (where `<文件>` is the downloaded file); on Linux/macOS use `sha256sum -c` |

### Option 3: Install from Source / Development Directory

```powershell
npm install          # install project-local dependencies only
npm run build        # outputs dist/
# then, in DSH "Plugins → Add plugin → Local directory", choose this repository directory
# or npm run package to generate the offline bundle (release/*.tgz, *.zip, SHA256SUMS.txt, RELEASE_NOTES.md)
```

### After Installation

- Find `Engram` (bundle name `dsh-engram`) on the **Plugins** page: the bundle page renders the "Memory Parameters" config card directly; click "Configure" on the `dshmem` row to open the same form.
- Config is snapshotted when the plugin activates; after saving in the config card you must **reload the plugin or restart DSH** for changes to take effect. Secret fields (`vector.apiKey`) are shown masked; the settings API never returns plaintext.
- Disabling row `dshmem` also unloads all memory and task tools, hooks, and the in-memory index; removing the plugin does not automatically delete existing memory data (data lives in `~/.dsh/dshmem` or the storage domain directory).

## Quick Start

Ask the model in a session to remember a convention, then ask about it in a new session:

```text
memory_remember  content="本仓库用 npm test 运行测试" kind="decision" tags=["test"]
memory_recall    query="怎么运行测试"
```

Every time a **new real user input** arrives, the plugin also automatically injects a memory snapshot relevant to the question (`autoRecall` is on by default). On write, `kind` distinguishes fact, decision, preference, lesson, or scratch note: `fact` / `decision` / `preference` / `lesson` / `scratch`.

You can also make memory requests directly in natural language, for example `记住：本仓库用 npm test 运行测试`, `帮我记一下：发布前先跑回归`, `别忘了：我们决定用 pnpm 管理依赖`, `remember that this project uses pnpm`, or `keep in mind that tests run with npm test`. The plugin saves the text after the request (the command prefix and optional kind tag are stripped) and attaches a save confirmation to the current reply context; in the same turn, automatic recall still runs first (if it hits relevant memories), and then the confirmation message is appended. Obvious durable preferences of the form `以后都…`, `从现在开始…`, or `From now on…` are stored wholesale as `preference` together with their context; project decisions of the form `我们决定…`, `我们约定…`, or `We decided…` are stored wholesale as `decision`; a preference stated without "remember", such as `以后回答尽量简洁一点` ("answer more concisely from now on"), is also recognized. Preferences, decisions, and lessons accept a kind tag, e.g. `记住：偏好：回答尽量简洁`; the kind tag is converted into the memory kind rather than written into the body. Questions, negative requests (such as `不要记住：…` or `forget this`), and vague plans like `以后再说` do not trigger direct capture.

With `autoCaptureExplicit` enabled (the default), the plugin also registers a short capture guidance with the system prompt (`dshmem:capture-guidance`): it prompts the current model to consider calling `memory_remember` to save natural or implicit expressions that have no fixed pattern — durable user preferences, corrections, established project facts — at most one per turn, after first comparing against existing memories; it skips duplicates, secrets, transient progress, guesses, assistant self-descriptions, facts merely retrieved from memory, and content the plugin has already saved this turn, and it honors "don't remember" requests. This guidance starts no extra model or background task; it only influences the model's choices within existing tool calls. Ordinary chit-chat is not automatically written by the deterministic direct-capture path. Setting `autoCaptureExplicit` to `false` (in the config card or via the profile patch) disables both direct capture and this model guidance; after that, `memory_remember` can still be called manually.

## Memory and Task Tools

| Tool | Purpose | Key inputs | Main results |
|---|---|---|---|
| `memory_remember` | Write a memory | `content`, `kind`; optional `scope`, `tags`, `importance`, `ttlSeconds` | `status` (created / existing / existing-metadata-differs), `id`, `rev`, `scope`, `warnings` |
| `memory_recall` | Retrieve memories and return them within budget | `query`; optional `topK`, `maxTokens`, `scope`, `tags`, `kind` | `hits`, `text`, `usage`, `truncated`, `hasMore`, `considered`, `view` |
| `memory_update` | Correct or invalidate a memory in place | `memoryId`, `expectedRev`; at least one of `content`, `tags`, `importance`, `ttlSeconds`, `invalidate` (optionally with `invalidReason`) | `id`, `rev`, `scope`, `updatedAt` |
| `memory_forget` | Delete or invalidate a memory | `memoryId`, `expectedRev`; optional `mode` (delete / invalidate), `reason` | `status` (deleted / invalidated / absent), `id` |
| `memory_list` | Browse memories by time / locate memory ids | optional `scope`, `tag`, `kind`, `pageSize`, `cursor`, `includeInvalidated` | `items` (with `preview`), `total`, `nextCursor` |
| `memory_checkpoint_save` | Save a resumable task checkpoint | `task`, `completed`, `next`; optional `blockers`, `scope` | `id`, revision, and scope of the checkpoint memory |
| `memory_checkpoint_resume` | Resume a task checkpoint | `task`; optional `maxTokens` | checkpoint text, nearby record ids, view id |
| `memory_feedback` | Mark whether a recall was useful | `viewId`, `rating`; optional `memoryIds` | whether it was recorded |

The `topK` and `maxTokens` of `memory_recall` can only tighten the configured budget, never exceed it. `memory_list` previews are truncated; use `memory_recall` when you need the full body.

Write failures use stable error codes: `SCOPE_UNAVAILABLE`, `INVALID_INPUT`, `REV_CONFLICT`, `DUPLICATE_MEMORY`, `CAPACITY_REACHED`, `READ_ONLY`, `NOT_FOUND`, `STORE_ERROR`, `CLOSED`, `PROVIDER_UNAVAILABLE`. All write operations require `expectedRev`; only one concurrent correction can succeed.

## MCP Server (MCP-Compatible Agents)

The same Engram memory can also run outside DSH as a standalone **MCP (Model Context Protocol) stdio server** for MCP-compatible agents (Claude Desktop, Cursor, Claude Code, Codex, and others). The DSH plugin and the MCP server share the memory format, tool behavior, and default data directory:

- **Entrypoint**: `dist/mcp/cli.js`; the `package.json` `bin` is `engram-mcp`. From a source checkout, run `npm install && npm run build` first (the only runtime dependency is `zod`), or use `npm run mcp -- --data-root ...`; an extracted offline bundle also needs `npm install` first.
- **Transport**: stdio with newline-delimited JSON-RPC 2.0; stdout carries protocol messages only, while diagnostics go to stderr.
- **Protocol versions**: supports and echoes `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`, and `2024-10-07`; clients that only send the newer `server/discover` probe receive method-not-found and fall back to the compatible `initialize` handshake.
- **Default data root**: `~/.dsh/dshmem` (the same default Markdown store as the DSH plugin), overridable with `--data-root`. The standalone server does not require a DSH installation and does not read the DSH profile config; pass full configuration through `--config <json>`.

### Client Configuration Example

Add this to an MCP client that accepts `mcpServers` (adjust paths for your machine):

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

- The client's working directory determines the `project` scope project key (the repository root); use `--cwd` / `ENGRAM_CWD` to override it.
- Once the package is installed or linked, `engram-mcp` can be invoked directly; from a repository checkout use `node .../dist/mcp/cli.js`.
- By default it reads and writes the same Markdown files under `~/.dsh/dshmem` as the DSH plugin; pass another `--data-root` to give MCP its own memory store.

### Exposed Tools

The MCP server registers the same eight tools as the DSH plugin: `memory_remember`, `memory_recall`, `memory_update`, `memory_forget`, `memory_list`, `memory_checkpoint_save`, `memory_checkpoint_resume`, and `memory_feedback`. Arguments, semantics, and error codes match [Memory and Task Tools](#memory-and-task-tools); the text returned by `memory_recall` and `memory_checkpoint_resume` ends with `view:<id>` (and token usage for recall) so clients can call `memory_feedback`. Validation failures, read-only mode, scope failures, and version conflicts are returned as MCP tool results with `isError: true`.

The `instructions` in the initialize result tell the agent to call `memory_recall` before asking the user to repeat a decision, command, path, or preference, or when the user refers to an earlier session, and to consider `memory_remember` when the user states a durable preference, correction, established project fact, or decision (at most one per turn, after deduplication, skipping secrets/transient progress/guesses, and respecting "don't remember"). The server itself records no ordinary conversation and starts no extra background model; memory is read or written only when the agent calls the tools above.

### Command Line and Configuration

| Flag | Environment variable | Description |
|---|---|---|
| `--config <file>` | `ENGRAM_CONFIG` | JSON config file containing any `DshMemConfig` fields (e.g. `dataRoot`, `defaultScope`, `readOnly`, `persistSessionMemories`, `vector`) |
| `--data-root <dir>` | `ENGRAM_DATA_ROOT` | Data root; defaults to `~/.dsh/dshmem` |
| `--storage <backend>` | `ENGRAM_STORAGE` | `markdown` (default) or `json`; `domain` warns and falls back to JSON when no DSH host is present |
| `--cwd <dir>` | `ENGRAM_CWD` | Working directory used for project scope; defaults to the process cwd |
| `--session-id <id>` | `ENGRAM_SESSION_ID` | Session id used for `session` scope and source records; defaults to `mcp-<pid>` |
| `--project-id <id>` | `ENGRAM_PROJECT_ID` | Fixed project key overriding repository-root detection |
| `--read-only` | `ENGRAM_READ_ONLY` | Read-only: refuses writes while keeping recall and list available |
| `--persist-session-memories` | `ENGRAM_PERSIST_SESSION_MEMORIES` | Persist `session` records as well (they are process-memory only by default) |
| `-h, --help` / `-v, --version` | — | Help / version |

Example JSON config (with optional vector recall; key precedence matches the DSH config: `apiKey` > `apiKeyFile` > `apiKeyEnv`, default environment variable `DSHMEM_EMBEDDING_KEY`):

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

Notes:

- Only the stdio transport is provided; there is no Streamable HTTP server. Repository tests cover the MCP handshake, `tools/list`, `tools/call`, argument/read-only/scope errors, JSON config/environment/CLI precedence, the stdio CLI process, and Markdown persistence; a connection was also verified against the official MCP TypeScript client SDK 2.2.0 (falling back from `server/discover` to `initialize`).
- When used alongside the DSH plugin, each side keeps its own in-memory index: files written by MCP become visible to the DSH plugin after a reload, while in-memory DSH writes are not pushed to an already-running MCP process. The Markdown/JSON backends have no cross-process write lock, so use one writer at a time or give MCP a separate `dataRoot`.
- By default `session` records stay in MCP process memory; keeping them across MCP process restarts requires `persistSessionMemories` and a fixed `--session-id`.

## Scopes

| Scope | Partition key | Rules |
|---|---|---|
| `session` | Current session id | In-memory only by default; cleared when the session is destroyed or the plugin reloads; `scratch` can only use this scope. Setting `persistSessionMemories` to `true` writes the chosen storage, loads across reloads/restarts, and retains records when the session is destroyed (cleanup via `memory_forget` or TTL) |
| `project` | Nearest repository root of the session cwd (normalized cwd when there is no `.git`) | Default write level; shared across subdirectories of the same repository; same-named projects at different paths are isolated |
| `global` | `global` | Visible across the whole profile; writes must specify it explicitly; set `allowGlobal: false` to disable it when multiple people share a profile |

The read order is session → project → global; `scopeFilter` / `scope` can only narrow, never escalate. Updates, deletes, and recalls by id go through the same visibility check, and tags cannot widen the visible range either.

## Retrieval and Budget

### Retrieval and Fusion

1. **Features**: both content and queries are uniformly normalized with NFKC and lowercased; Chinese uses bigrams / trigrams and short whole sentences; English is tokenized by word; commands, paths, and dotted identifiers are additionally stored as complete identifiers and can match exactly.
2. **Scoring**: mainly IDF-weighted query coverage, with the formula `(matched weight / query weight)^0.6 × 0.8`; sublinear compression keeps long questions from being diluted by function words; a complete identifier adds +0.18, and a tag appearing verbatim adds +0.25.
3. **Multi-channel recall**: the lexical channel is always enabled; when vectors are enabled, the vector channel also produces an independent ranking; the two are fused with RRF (k=60), first passing each channel's raw-score threshold and then sorted by fused score; ties are broken in order by importance, update time, scope specificity, and id.
4. **Optional ranking switches**: `dedupeHits` (on by default) discards near-duplicate hits within the same result; `maxHitsPerSession` (default 0, off) caps hits from the same source session; `recencyBand` (default 0, off) prefers newer records when scores fall within the same narrow band; `supersedeOnWrite` (off by default) automatically invalidates old records when writing a conflicting fact.
5. **Session proximity expansion**: after sorting and truncation, `sessionWindow` (default 1; 0 disables) adds to each hit records from the same source session whose `sourceRef.eventSeq` is within the window before or after it; only newly written records that carry a source event sequence can be expanded; added records count toward `view` and produce the `session-window-expanded` diagnostic.
6. **Metering**: the built-in estimator charges 1 token per CJK character and rounds up 0.3 token per other non-whitespace character; if the host provides a `tokenMeter`, the larger of the two is used, and the estimation mode is returned with the result (`usage.estimator`). `tokenCalibration` can calibrate against an actual tokenizer (DeepSeek Chinese is about 0.6–0.7 token/character).

### Context View (view)

Every recall / injection compiles into an immutable **view**. `memory_recall` returns the full `view` in its structured result:

| Field | Meaning |
|---|---|
| `view.id` | `view:<12 hex>` digest; input = kind + query + budget + hit `id@rev` + rendered text + diagnostics; the same input always produces the same id |
| `view.kind` | `inject` (automatic injection) or `tool` (explicit recall) |
| `view.budget` | `{ limit, used, estimator }`, from the same source as `usage` |
| `view.layers` | Number of records contributed by each layer: `profile` (stable layer), `recall` (main recall layer) |
| `view.diagnostics` | Array of `{ code, message }` (messages contain no memory bodies) |
| `view.dropped` / `view.stubbed` | Number of records dropped entirely / appearing only as a summary |

On automatic injection, the host attaches a compact summary of the same view to the injected message's `source`:

```json
{ "kind": "dshmem", "form": "snapshot", "inputId": "…",
  "view": { "id": "view:…", "limit": 512, "used": 233, "estimator": "heuristic-cjk-v1+host-meter",
            "layers": [{ "name": "profile", "records": 1 }, { "name": "recall", "records": 2 }],
            "diagnostics": ["budget-stubbed"], "dropped": 0, "stubbed": 1 } }
```

For injected messages, `source.view.diagnostics` is an array of diagnostic code strings; for `memory_recall`, `view.diagnostics` is an array of objects with `message`.

### Diagnostic Codes

| Diagnostic code | Meaning |
|---|---|
| `vector-degraded` | Vector channel failed or timed out; fell back to lexical results |
| `budget-dropped` | Hits were dropped because the full record did not fit the budget |
| `budget-stubbed` | Hits appeared only as a one-line summary |
| `first-hit-capped` | The first-hit body was truncated by the budget (raise the budget or lower `firstHitRatio`) |
| `profile-budget-capped` | The stable layer was trimmed by the `profileTokens` allowance |
| `dedupe-dropped` | Near-duplicate hits were folded within the same recall |
| `session-cap-dropped` | Hits were dropped because `maxHitsPerSession` was exceeded |
| `profile-truncated` | Some stable candidates did not enter this view |
| `records-truncated` | Lower-ranked records were cut by `topK` / the hit cap |
| `session-window-expanded` | Nearby records were added from the same source session after a hit |

### Budget Strategy

1. **Recounting after rendering** is a hard invariant: headings, per-record fixed fields, committed content, and added lines are all recounted to guarantee that the final rendered string does not exceed the budget.
2. **Tiered rendering**: when a full record does not fit, it first degrades to a one-line summary (`stubChars`, default 40 code points; keeps `scope · kind · id@rev` and a preview, and structured hits carry `stub: true`); only when the summary does not fit either is it dropped. `stubChars: 0` disables summary degradation.
3. **Truncation disclosure** (`discloseTruncation`, on by default): when anything is dropped, appends “另有 N 条未展示” (N more items not shown) at the end of the block, and **reserves tokens for this line in advance**, so the block still stays within budget after appending.
4. **First-hit and per-record caps**: `firstHitRatio` (0.05–1, default 1) caps the share of the budget the first hit may occupy; the default `1` means "one deep read", while lowering it (e.g. 0.55) gives budget to more hits.
5. **Marginal utility threshold** `scoreDecay` (0–0.95, default 0, off): stops filling when the next score is below `highest score × decay^position`; off by default so calibrated recall is not changed.
6. **Layered stable budget** `profileTokens` (default 128; 0 = no separate reservation): when `autoProfile` is on and stable memories hit, the stable layer is rendered first within `profileTokens` and the main recall layer automatically uses the remaining allowance; both layers are still one message with the same hard budget. When the stable layer is trimmed, `profile-budget-capped` is returned.
7. **Body length**: in automatic injection, non-first bodies are at most 280 code points; the first hit is relaxed according to `firstHitChars` (default 900) and the budget. Explicit recall caps the body at `maxContentChars` (default 1000) code points. Truncation slices by Unicode code point and never splits a surrogate pair; the estimator carries a `+1` fixed overhead, with the meaning "rather under than over".

> `firstHitChars` is measured in **characters**, while `injectTokens` is measured in **tokens**: for Chinese, 512 tokens is about 512 characters, so the default `firstHitChars` of 900 characters actually never reaches 900 in automatic injection; the first hit is first truncated by the budget at around 500 characters (diagnostic `first-hit-capped`). To "read deeper", raise `injectTokens`; to "read more", lower `firstHitRatio`. Measurements below.

### Automatic Injection and Deduplication

- Triggered once only on a **new real user input**: take the latest `source.kind === 'user'` message of this step and use its message id as the deduplication key; input shorter than 2 characters does not trigger.
- A snapshot is recorded as injected only when it is observed to be actually committed (this plugin's source appears in `session/event`); tool loops, retries, and rejected steps neither repeat nor swallow recall.
- The injected block looks like:

```text
【记忆参考】
[project · decision · m0k3x9q2ab@1] 本仓库用 npm test 运行测试
```

Newlines and control characters in the body are collapsed to spaces, so records cannot forge new source lines.

### Client Visualization

The browser half provides two memory visualizations; styles use DSH theme tokens and visible text goes through the client locale service:

1. **This-turn memory card** (`conversation.chat.turnTail`, id `dshmem-turn-view`, order 90). In DSH 0.3.0 it reads `source.view` and the injected body from the current Turn's Chat `context` node via the standard `useChat` prop (falling back to scanning `snapshot.legacy.nodes` when the Turn index is not loaded; legacy prop shapes remain supported). Collapsed, it is a single line:

   ```text
   Engram 本回合记忆 · 3 条 · 233/512 tokens · 诊断: budget-stubbed
   ```

   Clicking the whole line expands details: the budget usage bar, view id, estimator, per-layer counts, Chinese and English explanations of every diagnostic code, and the list of `[scope · kind · id@rev]` records parsed from the injected block body; when no body can be parsed, an explanation is shown. When there is no degradation, the diagnostics segment is omitted; when data is unavailable, the component returns `null` and leaves no empty line in the conversation; the expand button carries `aria-expanded` and is keyboard-operable. On older shells without this slot, registration is safely skipped and the config card is unaffected. The card only renders the view the client has already received and makes no requests.
2. **Engram Memory page** (`sidebar.panellist` id `engram`, order 35; `main` key `engram`). The overview card at the top of the page shows the total count of all active memories and the scope distribution (session / project / global, unaffected by the filters below), and reports invalidated, expired, and active partition counts; the toolbar supports searching by content, tag, or ID (auto-applied after a short debounce, or click "Search" to apply immediately), and filtering by scope, kind, and "include invalidated/expired"; records are loaded in pages sorted by update time descending, showing kind, scope, importance, `id@rev`, body, tags, update time, and invalidated/expired status; no memories and no filter results each get their own empty state. The page can edit memories directly: "New memory" at the top right opens a form for content, kind, save target (global or any existing project partition), and tags; every active record offers "Edit" (body / importance / tags, keeping the optimistic version check), "Invalidate" (with an optional reason; kept for audit but removed from recall), and "Delete" (permanent, with a second confirmation). Invalidated/expired records are view-only and offer no edit button; `scratch` and `session` scopes still need to be created in-session via tools. When config enables `readOnly`, the page shows a read-only notice and disables write entries. All reads and writes go through the authenticated Connection channel `ctx.connection.rpc.call('/dsh-engram-memory', ...)`: reads use `list` (the Host `MemoryService.inventory` additionally returns `writable`, `allowGlobal`, and the partition list for the editor to choose a target), writes use `create` / `update` / `forget`, calling `rememberAsOwner` / `updateAsOwner` / `forgetAsOwner` on the Host side, ultimately reusing the same `MemoryService.remember` / `update` / `forget` validation, revision conflict, deduplication, persistence, and audit logic as `memory_remember` / `memory_update` / `memory_forget`, with the source fixed to `user`; no new public HTTP routes were added. The browser half optionally reads the connection via `ctx.get('connection')`; when the connection is unavailable, the page gives a retryable notice; the manifest's `dsh.client.inject` declares `@deepseek-ai/dsh-client-connection` to fix the client module load order.

## Calibration and Evaluation

### Auto-Injection Threshold

`test/calibration.test.mjs` uses a self-built corpus (labeled queries + negatives) as a regression gate; changes to scoring or defaults that lower the metrics fail it directly. `npm run benchmark -- --bm25` provides a lexical comparison; query aliases are supplied via `DSHMEM_QUERY_ALIASES_JSON` (for example `{"最新日志":"日志"}`, i.e. “latest log” → “log”) and only affect that benchmark run, never written back to memory bodies.

Key conclusions (`topK=4`, `budget=512`):

| `autoRecallMinScore` | Lexical reachable recall | False injection on ordinary same-project requests | False injection on chit-chat | Cross-project true probes |
|---:|---:|---:|---:|---:|
| 0.20 | 67.4% | 8.0% (2/25) | 0% | 12.8% |
| 0.24 | 56.5% | 8.0% (2/25) | 0% | 10.1% |
| **0.28** | **52.2%** | **4.0% (1/25)** | **0%** | **6.1%** |
| 0.32 | 30.4% | 0% | 0% | 3.4% |

We keep `0.28`: lowering it by another 0.04 adds only 4 percentage points of recall but injects one more irrelevant memory, while raising it by 0.04 drops recall to 30%. A budget of 512 is conservative: positives use only about 16 tokens on average, recall is unchanged between 96 and 768, and the headroom is left for a single long memory.

### Offline Replay and Vectors

`npm run benchmark` is a LOCOMO-style offline replay (25 memories / 16 questions: single-hop, multi-hop, temporal, negatives): lexical only 13/16, lexical + vector 14/16 (single-hop 3/6 → 4/6; multi-hop and temporal all correct; zero injection on negatives). The measured lower bound of weak vector similarity for unrelated questions is cosine 0.41, so `vector.minScore` is set to 0.45, and automatic injection uses a stricter `minScoreInject=0.60`.

### Layered Budget Measurements

Synthetic corpus: 5,000 memories / 200 queries, with each query paired with "one long stable preference + one target fact":

| Config | Avg tokens | Avg hits | Target hit rate | profile layer | p50 / p95 |
|---|---:|---:|---:|---:|---:|
| `profileTokens=0`, `injectTokens=512` | 418 | 1.4 | **35.5%** | — | 5.9 / 10.3 ms |
| `profileTokens=64`, 512 | 233 | 2.0 | **100%** | 100% | 5.3 / 8.6 ms |
| `profileTokens=128`, 512 | 277 | 2.0 | 100% | 100% | 5.4 / 8.2 ms |
| `profileTokens=256`, 512 | 340 | 2.0 | 100% | 100% | 5.1 / 6.3 ms |
| `profileTokens=0`, `injectTokens=1024` | 485 | 2.0 | 100% | — | 5.3 / 8.9 ms |

Under a tight budget, one 520-character stable preference eats the shared budget; pinning the stable layer to a fixed allowance lets the target fact reliably enter, while average tokens actually drop. Reproduce: `npm run profile-budget -- --records 5000 --queries 200`.

### LongMemEval-S

| Metric | 50 questions × 20 sessions | 100 questions × 50 sessions |
|---|---:|---:|
| Evidence session in top 5 | 48/50 (96%) | 96/100 (96%) |
| Answer @5 / @10 | 74% / 84% | 67% / 76% |
| Answer text among hits | 42% | 42% |
| All evidence hit | 29/32 (91%) | 51/66 (77%) |
| Avg tokens | 2900 | 3025 |
| Records per question | 197 | 477 |

In 100 questions × 50 sessions (about 48,000 dialogue turns), evidence recall stays at 96% (82/100 ranked first), the token p90 is 3702/4000 (only 1/100 questions ≥3900), showing that budget and ranking are no longer the bottleneck; the lower answer coverage comes from distractor sessions per question rising from 20 to 50. Re-running the same questions at 50 questions × 50 sessions: evidence 47/50, answer@5 36/50, @10 41/50, answer among hits 21/50, 2958 tokens. Reproduce: `node scripts/longmem-batch.mjs --limit 100 --sessions 50`. The old reports in `.calib/` were generated on 2026-11-29, before 0.2.0, with different token accounting and cannot be used directly as cross-version baselines.

> Error analysis: evidence-session recall has reached 96%; the main bottleneck is **insufficient coverage of answer turns within hit sessions** — in failed questions about 11/12 of answer turns are actually in sessions already hit, yet did not enter the context; there are also multi-session / temporal combined questions and preference-type semantic gaps. `sessionWindow` (default 1) can add nearby records from the same source session after sorting truncation, but only newly written records carrying `sourceRef.eventSeq` support expansion; the existing data loaded by the LongMemEval script has no event sequences, so this 50×20 re-test matches the baseline (evidence@5 48/50, answer@5 37/50, @10 42/50, multi-evidence 29/32, average 2900 tokens), and the vector channel continues to fill the semantic gaps.

### `scoreDecay` and the First-Hit Budget

`scoreDecay` defaults to 0. Measured on three corpora: 0 / 0.4 / 0.5 / 0.6 all give 13/16 on the 16-question replay, reachable recall 24/46, and unchanged false injections; 0.8 drops to 10/16. On LongMemEval-S (50 questions × 20 sessions), 0.5 / 0.6 leave the metrics unchanged and save only about 0.5% average tokens, so the default stays 0; 0.5–0.6 is a sensible setting only when re-running on your own corpus loses no points and you genuinely need to squeeze tokens. Reproduce: `npm run score-decay`.

First-hit budget measured when a 949-character long memory hits and the answer is at the end of the body:

| Config | Injected body | Answer at end | tokens | Diagnostics |
|---|---|---:|---:|---|
| `injectTokens=512`, `firstHitRatio=1` (default) | 516 chars | lost | 489 | `first-hit-capped` |
| `injectTokens=512`, `firstHitRatio=0.5` | 288 chars | lost | 261 | `first-hit-capped` |
| `injectTokens=512`, `firstHitRatio=0.3` | 185 chars | lost | 158 | `first-hit-capped` |
| `injectTokens=1024`, `firstHitRatio=1` | 658 chars | **retained** | 624 | — |

Conclusion: to read deeper, raising the budget is the only effective lever; `firstHitRatio` only decides how the budget is split. Lowering `firstHitRatio` does not affect the 16-question offline replay (13/16) or the calibration corpus (24/46, 0 chit-chat false injections, 2/25 ordinary false injections).

## Configuration

All fields have defaults; common fields can be filled in on the **Plugins → Engram → Configure** card, and the remaining fields can be set in the profile patch `cordis.patch.yml` (the browser half renders through the `plugins.bundle.config` / `plugins.row.config` slots and directly reads and writes the same settings namespace). Saves are written back to the profile patch; the plugin snapshots config at activation, so **reloading the plugin or restarting DSH is required after saving** for changes to take effect. Secret fields carry `role('secret')`: the input box is masked, and the settings API structurally strips them when returning, only telling the UI "set / not set" and never returning plaintext.

### Basics and Storage

| Config | Default | Description |
|---|---|---|
| `enabled` | `true` | Master switch; when off, no tools or hooks are registered |
| `storage` | `markdown` | Persistence backend: `markdown` (default; one `.md` per memory, read and edited directly under `<dataRoot>/memories`), `domain` (host storage domain), `json` (a single JSON file) |
| `persistSessionMemories` | `false` | Whether `session`-scope records are written to the selected storage; off means in-memory only, on keeps them across plugin reloads/DSH restarts and does not auto-delete them when the session is destroyed |
| `readOnly` | `false` | Read-only mode: writes forbidden; recall, list, and automatic recall still work |
| `defaultScope` | `project` | Level used when a write does not specify `scope` |
| `allowGlobal` | `true` | Whether `global`-scope writes are allowed |
| `dataRoot` | `""` (→ `~/.dsh/dshmem`) | Data root for the Markdown record directory (`<dataRoot>/memories`) and the JSON fallback |
| `projectId` | `""` | Fixed project key; when empty, projects are distinguished by the nearest `.git` root of the cwd |
| `header` | `【记忆参考】` | Header line above the injected block and recall results |

### Auto-Recall and Injection

| Config | Default | Description |
|---|---|---|
| `autoRecall` | `true` | Automatically inject a snapshot before each new real user input |
| `autoCaptureExplicit` | `true` | Direct-save for explicit or natural memory requests (“记住：”, “帮我记一下”, “别忘了”, “以后都…”, “remember that”, “keep in mind that”, etc.) and obvious durable preferences / project decisions; also guides the current model in the system prompt to call `memory_remember` for implicit expressions. Turning it off disables both; the tools can still be called manually |
| `autoRecallMinScore` | `0.28` | Minimum relevance for automatic injection (0–1, calibrated value) |
| `autoProfile` | `false` | Automatically inject stable global preferences and high-importance project decisions |
| `profileTopK` | `1` | Maximum number of stable memories to inject |
| `profileTokens` | `128` | Fixed token budget for the stable layer; 0 = no separate reservation |
| `profileMinScore` | `0.15` | Minimum relevance for stable memories to enter automatic recall |
| `injectTopK` | `4` | Maximum number of automatic injection hits |
| `injectTokens` | `512` | Automatic injection token cap; 0 disables automatic injection |
| `firstHitChars` | `900` | Character cap for the first-hit body in automatic injection; constrained by the budget |
| `firstHitRatio` | `1` | Maximum share of the budget the first hit may occupy (0.05–1); 1 = one deep read |
| `showDates` | `false` | Prefix each memory in the injected block with its date (helps with “how many days ago” questions) |
| `dedupeHits` | `true` | Discard near-duplicate hits within the same recall |
| `maxHitsPerSession` | `0` | Maximum hits kept from the same source session; 0 = unlimited |
| `recencyBand` | `0` | Prefer newer records when RRF scores fall within the same narrow band (0 disables) |
| `supersedeOnWrite` | `false` | Automatically invalidate similar conflicting old records when writing a new fact |
| `supersedeThreshold` | `0.7` | Similarity threshold for judging the same fact (0.5–0.99) |
| `stubChars` | `40` | Summary preview length (code points) when the budget is insufficient; 0 disables summary degradation |
| `discloseTruncation` | `true` | When anything is dropped, append “另有 N 条未展示” (N more items not shown) at the end of the block (tokens reserved) |
| `scoreDecay` | `0` | Marginal utility threshold (0–0.95); 0 disables |
| `tokenCalibration` | `1` | Token estimation calibration factor (0.3–1.5); lower it against an actual tokenizer to fill the budget more fully |

### Tools and Governance

| Config | Default | Description |
|---|---|---|
| `toolTopK` | `8` | Maximum number of hits returned by `memory_recall` at once |
| `toolTokens` | `800` | Token cap for `memory_recall` results |
| `sessionWindow` | `1` | Number of nearby records added before and after each hit from the same source session; 0 disables; requires records to carry a source event sequence |
| `listPageSize` | `20` | Default page size for `memory_list` |
| `maxContentChars` | `1000` | Maximum code points per memory body; excess is rejected with a hint to split |
| `defaultImportance` | `3` | Default importance (1–5) when a write does not specify one |
| `maxRecordsPerScope` | `2000` | Memory cap per partition |
| `eviction` | `safe` | Capacity policy: `safe` only reclaims expired / invalidated / scratch older than 1 hour; `off` rejects outright |
| `defaultTtlSeconds` | `0` | Default TTL (seconds); 0 never expires |
| `nearDuplicateThreshold` | `0.7` | Character-bigram Jaccard at or above this value triggers a “near-duplicate” hint (0.5–0.999) |
| `lexicalMode` | `coverage` | Lexical ranking mode; `coverage` is the default calibrated mode, `bm25` is for comparison benchmarks |
| `queryAliases` | `{}` | Query phrase replacements, e.g. `{"最新日志":"日志"}`; does not modify memory bodies |

### Optional Enhancements

| Config | Default | Description |
|---|---|---|
| `vector.enabled` | `false` | Enable vector recall; together with `baseUrl`, uses the built-in OpenAI-compatible provider |
| `vector.baseUrl` | `""` | OpenAI-compatible endpoint (including `/v1`); once set, a provider module is no longer needed |
| `vector.model` | `text-embedding-3-small` | Embedding model name |
| `vector.apiKey` | `""` | API key (stored masked; written into the profile patch in plaintext on this machine) |
| `vector.apiKeyFile` | `""` | Path to a key file (supports `~/`); lower priority than `apiKey` |
| `vector.apiKeyEnv` | `DSHMEM_EMBEDDING_KEY` | Environment variable name for the key; lowest priority |
| `vector.dimensions` | `0` | Requested vector dimensions; 0 uses the model default |
| `vector.topK` | `8` | Number of vector candidates participating in RRF fusion |
| `vector.timeoutMs` | `300000` | Total timeout for one embedding request (ms) |
| `vector.injectTimeoutMs` | `6000` | Maximum wait for vectors during automatic injection; a timeout affects only this round, while background embedding continues and backfills the cache |
| `vector.concurrency` | `5` | Embedding concurrency (capped at 5) |
| `vector.minScore` | `0.45` | Candidate cosine similarity floor; below it, a candidate does not enter fusion |
| `vector.minScoreInject` | `0.60` | Cosine threshold dedicated to automatic injection (stricter than `minScore`) |
| `vector.maxCandidates` | `200` | Maximum number of recently updated memory bodies embedded per recall |
| `vector.provider` | `""` | Custom vector provider module path (only used when there is no `baseUrl`) |
| `distill.enabled` | `false` | Enable background LLM distillation (asynchronous, does not block the main path) |
| `distill.allowPromotion` | `false` | Allow the provider to promote candidates with evidence to project / global; by default it only writes session |
| `distill.provider` | `""` | Distillation provider module path; nothing is written automatically without a provider |
| `distill.maxRecords` | `3` | Maximum records distilled per turn |
| `distill.timeoutMs` | `20000` | Timeout for one distillation call (ms) |
| `audit.enabled` | `false` | Append a JSONL audit file in addition to the in-memory ring buffer |
| `audit.path` | `""` | Absolute path of the audit JSONL; required when file auditing is enabled |
| `audit.maxEntries` | `500` | In-memory audit ring size |
| `observe.toolErrors` | `false` | Count repeated failures of the same tool |
| `observe.threshold` | `3` | After this many repeats of the same error, inject a reminder (does not write memory automatically) |

## Storage and Governance

### Storage Backends

| `storage` | Location / format | Description |
|---|---|---|
| `markdown` (default) | `${dataRoot}/memories/<id>.md` (default `~/.dsh/dshmem/memories/`) | One `.md` file per memory; YAML frontmatter stores the structured fields while the body is kept verbatim; easy to read directly, `grep`, hand-edit, and put in git. On first open it automatically imports the legacy `memories.json` (renamed to `memories.json.migrated`) and merges records with missing ids from the legacy default `domain` storage domain (writes a `.domain-migration.json` marker; legacy domain data is kept). Hand-edited frontmatter supports unquoted scalars and `[tag, tag]` tag lists |
| `domain` | The `records` table of host storage domain `dshmem`, one document per record (`per-record`), typically at `~/.dsh/storages/dshmem/records/<id>.json` | Used when explicitly selected; a corrupt individual document is moved out with `backup-and-skip` and logged, without taking down the whole store; falls back to JSON when the storage domain is unavailable |
| `json` | `${dataRoot}/memories.json` (default `~/.dsh/dshmem/memories.json`) | Temp file + fsync + atomic rename; a failed write never produces a “fake success”; a corrupt file is kept as-is and its path is given in the error message |

Default Markdown file example (the body can be edited directly):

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

- After hand-editing the body or frontmatter, reloading the plugin applies the changes; keeping internal fields such as `id`, `rev`, and `fingerprint` is recommended. Edits through the Engram Memory page or tools still go through version checks and atomic writes.
- Upgrading from the legacy default `domain`: the first time Markdown is opened, ids from the old domain that do not yet exist in Markdown are imported and `<dataRoot>/.domain-migration.json` is written; the import does not repeat afterwards, and old domain data is not deleted. If you explicitly set `storage` back to `domain`, the old domain continues to be read.

### Write Consistency and Fault Tolerance

- All writes within the same host are queued on one queue: "dedupe / version check → single-record commit → index update" runs serially; in-memory state and the index are updated only after commit succeeds.
- The JSON / Markdown backends have no cross-process write lock; the convention is that each writable data root is owned by one host at a time.
- A storage write failure returns `STORE_ERROR` and leaves no ghost record in memory; a single corrupt record file is moved aside with one warning, while the remaining records load normally.

### Lifecycle and Governance

- **TTL**: expired records are immediately invisible on all read paths but still occupy a slot until reclaimed for capacity.
- **Session records**: in process memory only by default; with `persistSessionMemories: true` they are written to the same storage as long-term records, restored across plugin reloads/DSH restarts, and not automatically deleted when the session is destroyed; clean up by TTL or explicit `memory_forget`.
- **Capacity**: when `maxRecordsPerScope` is reached, the `safe` policy reclaims in the order "expired → invalidated → over-age scratch"; when there is nothing to reclaim it returns `CAPACITY_REACHED` and never silently deletes valid facts.
- **Deduplication**: within the same partition and kind, an identical normalized body returns the existing record directly; a near-duplicate body (character-bigram Jaccard ≥ threshold) only triggers a review hint and is still saved separately.
- **Invalidation**: `memory_forget({mode:"invalidate"})` or `memory_update({invalidate:true})` keeps the record for audit but removes it from all read paths; it can be viewed with `memory_list({includeInvalidated:true})`.
- **Audit**: an in-memory ring buffer (default 500 entries), optionally appended to JSONL; entries contain only action, time, source, id, revision, and result — **no memory bodies**.

## Optional Enhancements

Both providers are objects exported as `default`, specified in config by an absolute `file:///…` path or an installed package name; on load failure, timeout, or thrown error, the plugin automatically falls back to the lexical path.

### Built-in Vector Channel (OpenAI-Compatible)

Setting `vector.enabled: true` and filling in `vector.baseUrl` enables the built-in provider without installing an extra package; `vector.provider` only takes effect when there is no `baseUrl`. Pick one of three key sources, in priority order **settings-page `apiKey` > `apiKeyFile` > `apiKeyEnv`**:

- The settings-page `apiKey`: the least effort; the input box is masked and the settings API never returns plaintext, but the value is written into the profile patch (plaintext on this machine).
- `apiKeyFile`: write the token into a file and keep only the path in config; suits launching from a desktop shortcut, where environment variables often cannot be passed in.
- `apiKeyEnv`: keep only the variable name; the key never touches disk.

```yaml
vector:
  enabled: true
  baseUrl: https://your-endpoint.example/v1    # OpenAI-compatible /embeddings endpoint
  model: text-embedding-3-small
  apiKey: ''                                   # fill in on the settings page; leave empty here
  apiKeyEnv: DSHMEM_EMBEDDING_KEY
  apiKeyFile: ~/.dsh/embedding.key             # optional; environment variables often cannot be passed in when launched from a desktop shortcut
  topK: 8
  timeoutMs: 300000
  injectTimeoutMs: 6000
  concurrency: 5
  minScore: 0.45
  minScoreInject: 0.6
  maxCandidates: 200
```

First verify connectivity, then reload the plugin:

```powershell
$env:DSHMEM_EMBEDDING_KEY = '...'; npm run check:embedding
# or node scripts/check-embedding.mjs --key-file ~/.dsh/embedding.key
```

- **Cost**: a cold recall sends at most `maxCandidates` memory bodies plus the query to the endpoint (200 records are about 6k tokens; the cost of `text-embedding-3-small` is negligible); vectors are cached in-process by "provider + dimensions + body fingerprint", and afterwards only the query itself is embedded each time.
- **Failure handling**: network failure, 401, or timeout silently falls back to the lexical channel; an automatic-injection timeout affects only the current round, while background embedding continues and backfills the cache. The `vector-degraded` diagnostic is returned with the `view`.
- **Privacy**: once enabled, memory bodies and user queries are sent to that endpoint; with the default disabled config, the plugin itself makes no network requests.
- **Fusion**: vectors and lexical each rank independently and then go through RRF; a vector hit never bypasses the threshold or the token budget.

Custom vector provider module:

```js
// vector-provider.mjs
export default {
  id: 'my-embedding',
  dimension: 1024,
  async embed(texts, signal) {
    // return a vector array as long as texts; remember to forward signal
  },
}
```

### LLM Distillation

```js
// distill-provider.mjs
export default {
  id: 'my-distiller',
  async extract({ userText, assistantText }, signal) {
    // every candidate must carry evidence, and the evidence must be an excerpt from this turn's original text
    return [{ content: '本仓库用 pnpm test 运行测试', kind: 'decision', evidence: '用 pnpm test 跑测试' }]
  },
}
```

Distillation only enqueues at `agent/turn-stopping` (a bounded queue; when full, items are dropped and counted); extraction completes within its own deadline; a candidate's `evidence` must be found in this turn's original text, otherwise it is dropped. By default only the `session` scope is written; only after enabling `distill.allowPromotion` can the provider explicitly promote candidates with evidence to project / global. With no provider configured, no implicit writes happen.

### Repeated-Failure Observation

With `observe.toolErrors: true`, when the same tool fails with the same error `threshold` times, a reminder is injected at the next pre-step (source `dshmem-observer`); it does not write memory automatically.

## Development, Testing, and Release

### Environment and Dependencies

- Node: project `engines.node >=22.19.0`; Node 24 is recommended for local development and CI (the DSH 0.3.0 CLI requires `^24.22.3 || >=26.13.1`).
- Host tests require the installed DSH runtime environment variables `DSH_NODE_EXECUTABLE` and `DSH_INSTALL_DIR`; when they are missing, `npm run test:host` skips automatically and `npm run test:host:strict` fails.
- Dependencies are installed only inside the project (`node_modules`); host packages are optional peer dependencies, provided by DSH at runtime.

### Common Commands

```powershell
npm run typecheck    # type check (tsc --noEmit)
npm run build        # outputs dist/ (noEmitOnError; writes nothing on failure)
npm test             # build + 151 core tests + 28 host tests (run when DSH env is available)
npm run verify       # type check + core tests (no local DSH install needed)
npm run test:unit    # core tests only (plain node)
npm run test:host    # host tests only (skipped when DSH env is missing)
npm run test:host:strict # host tests in strict mode (fails when env is missing)
# DSH-specific acceptance: natural memory requests, task checkpoints, session proximity expansion, feedback
node scripts/run-host-tests.mjs --strict test/host/explicit-capture.test.mjs test/host/continuity.test.mjs
npm run package      # build and generate release/ offline bundles and checksums
npm run audit:memory         # read-only health check of the current memory store
npm run audit:memory:strict  # pre-release check for duplicates, expired, and stale facts
npm run benchmark            # offline replay on the self-built corpus
npm run profile-budget -- --records 5000 --queries 200   # synthetic large-corpus layered budget experiment
npm run score-decay          # scoreDecay calibration: 16-question replay + calibration corpus
npm run check:embedding      # vector endpoint connectivity check
npm run mcp -- --data-root ~/.dsh/dshmem   # run as a standalone MCP stdio server
```

### Tests

- **151 core tests** (`test/*.test.mjs`): config normalization and get-only volatile wrapper unwrapping, explicit and natural memory-expression parsing and model capture-guidance registration (`test/capture.test.mjs`), default Markdown storage and one-time migration from the legacy `domain`, `persistSessionMemories` session-record persistence, hand-edited frontmatter compatibility (`test/markdown-store.test.mjs` / `test/store.test.mjs` / `test/service.test.mjs`), MCP protocol handshake and `server/discover` fallback, the eight MCP tools and their error/read-only behavior, JSON config/environment/CLI precedence, the stdio CLI process and Markdown persistence (`test/mcp.test.mjs`), retrieval and scoring, session proximity expansion, token budget / tiers / disclosure, view id and diagnostics, deduplication and invalidation, capacity reclamation, distillation and the vector channel, client contracts, memory-page aggregation and read/write RPC / owner-page editing rules (`test/dashboard.test.mjs`), manifest guards (`test/manifest.test.mjs`), etc.; all run under plain Node and do not depend on a DSH installation.
- **28 host tests** (`test/host/*.test.mjs`): through the resolve hook in `test/host/bootstrap.mjs`, load the real `defineTool`, `createUserMessage`, `defineDomain`, and `evaluatePluginCompatibility` directly from the installed DSH. `explicit-capture.test.mjs` verifies explicit and natural memory requests (including running in parallel with automatic recall, ambiguous expressions, and negative requests); `continuity.test.mjs` verifies task checkpoints, resume, and feedback; `plugin.test.mjs` covers default cleanup of session records and `persistSessionMemories` retention across activations. Among them, `runtime.test.mjs` starts a real Cordis composition (storage + storage-json + storage-domain + session-data-persisted + session-projection + system-prompt + tools + tool-registry-native), mounts the plugin the way a profile does, calls memory tools through the real tool registry, triggers the real `agent/pre-step` waterfall, and confirms that records are written to disk as `dshmem/records/<id>.json` under explicit `storage: "domain"` and that the capture-guidance prompt section is registered; `contracts.test.mjs` additionally verifies get-only volatile config unwrapping and uses `evaluatePluginCompatibility` to check that the current manifest accepts the running DSH version.
- **Client**: `test/client.test.mjs` uses a lightweight React mock to check module id = package name, slot registration (config slot, turn-tail, sidebar `engram` icon and `main` page), owner `ConfigPageForm` reading, the turn-tail's `useChat` context-node reading and legacy fallback, expanded diagnostics and injected-record parsing, memory-page stats and record rendering / read-only mode, and drives stateful hooks through the full RPC request flow for create, edit, invalidate, and delete.

### Packaging and Release

```powershell
npm run package
# equivalent to: npm run build && node scripts/package.mjs
```

Outputs to `release/` (ignored in `.gitignore`, not committed to the repository):

| File | Description |
|---|---|
| `dsh-engram-0.4.0.tgz` | Tarball generated by `npm pack`, usable directly as a plugin install spec |
| `dsh-engram-0.4.0.zip` | The same tree with root directory `dsh-engram-0.4.0/`; extract and install from the local directory; written by the script and verified entry by entry with CRC read-back |
| `SHA256SUMS.txt` | SHA-256 checksums of both archives |
| `RELEASE_NOTES.md` | The current version's CHANGELOG section + installation instructions |

`scripts/package.mjs` validates the required runtime entries (`dist/index.js`, `dist/mcp/cli.js`, `client/client.js`, `cordis.patch.yml`, locale, icon, etc.) and confirms the tarball contains no `src/` or `test/`.

The repository includes the `dist/` build output, so it can be installed directly from the GitHub repo; release packages contain only runtime files such as `dist/` and `client/`, not `src/` or `test/`. GitHub Actions:

- **CI** (`.github/workflows/ci.yml`): Ubuntu + Windows, Node 24; `npm ci` → type check → build → verify the committed `dist/` matches the source → core tests → host tests (skipped when the DSH env is absent).
- **Release** (`.github/workflows/release.yml`): on pushing a `v*` tag, runs `npm run verify`, builds, verifies `dist/`, runs the packaging script, and creates a GitHub Release uploading `*.tgz`, `*.zip`, and `SHA256SUMS.txt`, with the body taken from `RELEASE_NOTES.md`.

### Repository Structure

```text
src/
  index.ts             Plugin entry: config, storage, service, tools, hooks, unload
  config.ts            Config interface, defaults, and normalization (pure functions, testable without a host)
  config-schema.ts     Schemastery config declarations (settings page / loader validation)
  host/
    types.ts           Declares only the host shapes this plugin uses
    contracts.d.ts     Environment type declarations for @deepseek-ai/* (checked against DSH 0.3.0-rc.2)
    identity.ts        Session / project identity resolution and caching
    prestep.ts         Automatic recall decisions (pure logic, unit-testable)
    runtime.ts         Tool registration, hooks, session state, failure observation, unload
  memory/
    record.ts          Atomic record schema, fingerprints, aliases, and IDs
    scope.ts           Partitions, visible domains, project root detection
    service.ts         remember / recall / update / forget / list and the write queue
    cursor.ts          List cursor
    errors.ts          Stable error codes
  search/
    tokenize.ts        NFKC / case, CJK n-grams, identifiers, bigrams
    index.ts           Partition inverted index and scoring
    rank.ts            RRF fusion, tie-break rules, Jaccard
    budget.ts          Token estimation, layered budget packing, tiered rendering, and disclosure
  context/
    block.ts           Injected block rendering (full text + summary tiers) and budget calls
    view.ts            Immutable context views: id digest, layers, diagnostics, budget
  storage/             Record storage interface, storage-domain backend, Markdown / JSON backends, selection logic
  governance/          Capacity reclamation, audit
  providers/           Provider contract, lazy loading, vector channel, distillation, bounded queue
  tools/definitions.ts Memory and task tool definitions and rendering
  mcp/
    server.ts          MCP protocol core: JSON-RPC 2.0, initialize, tools/list, tools/call
    tools.ts           Argument schemas, execution, and text rendering for the eight MCP tools
    runtime.ts         Standalone MCP runtime: config, store, vector channel, identity, and tools
    options.ts         JSON config / ENGRAM_* environment / CLI flag merging
    stdio.ts           Newline-delimited JSON-RPC stdio transport
    cli.ts             engram-mcp executable entrypoint (package.json bin)
client/client.js       Browser half: config card + turn-tail memory view (module id = dsh-engram)
locale/               en / zh display metadata
cordis.patch.yml       Plugin row insertion (id: dshmem, name: dsh-engram)
dist/                  Build output (committed in the repo for direct GitHub install; includes dist/mcp/cli.js)
test/
*.test.mjs            151 core tests (including manifest guards, MCP protocol/tools/CLI, natural memory request parsing, storage migration and session persistence)
host/                 28 host contract and plugin behavior tests
  calibration/        Self-built corpus (bank / queries / profile-mix)
scripts/
  benchmark.mjs       Offline replay on the self-built corpus (single-hop / multi-hop / temporal / negatives)
  profile-budget.mjs  Layered budget experiment on a synthetic large corpus
  score-decay.mjs     scoreDecay calibration
  audit-memory.mjs    Read-only memory store health check and pre-release checks
  run-host-tests.mjs  Runs host tests with DSH's bundled Electron runtime
  package.mjs         Generates release offline bundles (tgz + zip + SHA256SUMS + RELEASE_NOTES)
  longmem-batch.mjs   LongMemEval batch retrieval evaluation
  check-embedding.mjs Vector endpoint connectivity check
.github/workflows/    CI and Release pipelines
```

### Design Tradeoffs

- **Record ids**: `m` + 10 base36 characters (11 chars); each reference in the injected block costs only about 3 tokens; retries on collision, so the risk is negligible.
- **Lexical scoring**: IDF-weighted coverage + sublinear compression + exact-match bonus; in calibration its ranking quality beats BM25, Dice, and other candidates (AUC 0.915 vs 0.85–0.88).
- **Text normalization**: storage and rendering keep the original text (including Chinese punctuation); NFKC is done only for matching and fingerprints; otherwise “，：” would be turned into ASCII.
- **Index**: resident in memory and lazily built per partition; at 10,000 records, cold index build is about 300 ms, hot recall p95 is about 22–26 ms, and the resident index heap is about 50 MB, sufficient for the current scale.
- **Writing**: deterministic direct capture triggers only for recognizable memory requests and obvious durable preferences / project decisions; when enabled, the model also receives guidance to consider `memory_remember` when users naturally express durable preferences, corrections, or project facts, but ordinary chit-chat is never automatically persisted by the direct-capture path. A distillation provider can also be configured and loaded successfully for background writes.
- **Task continuity**: `memory_checkpoint_save` saves task state; `memory_checkpoint_resume` recalls the checkpoint by task name and adds nearby records from the same source session within budget.
- **Feedback**: call `memory_feedback` with the `view.id` returned by `memory_recall` or automatic injection; only the rating and record ids are written to audit, with no free text.
- **Privacy note**: when vectors or distillation are enabled, plugin activation explicitly warns in the DSH log about the data types that may be sent externally; with both off by default, the plugin makes no network calls.
- **Details page**: `meta.detail` is not declared; features and usage are written in the plugin description and the README fallback.

## Known Limitations

- The default lexical channel's automatic recall covers about 52% of follow-up questions that share rare words / identifiers with a memory; synonymous rewrites (e.g. “夜间配色” ↔ “深色主题”, “nighttime color scheme” ↔ “dark theme”) can only rely on the optional vector provider; such positives account for 16% of the calibration set.
- Evidence-session recall has reached 96%, while answer-turn coverage had been limited. Nearby records from the same source session can now be added via `sessionWindow`, but only newly written records carrying a source event sequence can be expanded; old records still need explicit recall or re-saving.
- With the vector channel enabled, the first recall embeds at most 200 memory bodies, adding a few hundred milliseconds to a few seconds on a cold start; afterwards it hits the in-process cache and only embeds the query. When the endpoint is unavailable, it automatically falls back to lexical and does not block the conversation.
- Single-character Chinese queries do not get n-gram expansion and only accept tag or verbatim-substring hits, to avoid noisy recall.
- The JSON fallback store rewrites the whole file on every write, suitable for partitions of ≤2000 records; the Markdown backend writes one file per record per write. For larger scale, use the storage-domain backend.
- At 10,000 records, hot recall p95 is about 25 ms and the resident index heap is about 50 MB; for larger scale, switch to inverted candidate sets + storage domain / SQLite rather than scanning the whole partition.
- In automatic injection, non-first bodies longer than 280 code points are truncated (the first hit relaxes this per `firstHitChars`); call `memory_recall` when you need the full original text.
- `firstHitChars` (characters) and `injectTokens` (tokens) are two different units: with the defaults of 900 characters / 512 tokens, a Chinese first hit is actually truncated by the budget at around 500 characters; to improve answer coverage for long answers, raise `injectTokens`.
- The budget only constrains the block rendered by this plugin, excluding host message envelope overhead; `usage.tokens` is an estimate, not a tokenizer measurement.
- Session-level memories are not persisted by default (only written to the selected storage when `persistSessionMemories` is enabled); the host's conversation-history retention policy and the plugin's storage lifecycle are two different things.
- The automatic injection budget only constrains the block contributed by this plugin, not the host's existing conversation.
- The plugin's own LLM distillation and vector calls happen only after a provider is explicitly configured; under the default config, network and model calls are 0.

## License and Links

- License: [MIT](LICENSE)
- Changelog: [CHANGELOG.md](CHANGELOG.md)
- Source repository: <https://github.com/Wanaki-Ame/DSHMem-engram>
- Issues: <https://github.com/Wanaki-Ame/DSHMem-engram/issues>
- Releases: <https://github.com/Wanaki-Ame/DSHMem-engram/releases>

## Reference Project

- dsh-mnemon (omdsh-dev/dsh-mnemon): <https://github.com/omdsh-dev/dsh-mnemon>
