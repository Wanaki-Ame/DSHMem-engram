/**
 * Standalone Engram wiring for the MCP server: resolve config, open the
 * Markdown/JSON store, initialize the memory service (including optional
 * vector recall), build MCP tools, and expose the protocol server.
 * @module dshmem/mcp/runtime
 */

import { readFileSync } from 'node:fs'
import type { DshMemConfig, ResolvedConfig } from '../config.js'
import { resolveConfig } from '../config.js'
import { AuditLog } from '../governance/audit.js'
import { IdentityResolver } from '../host/identity.js'
import type { AgentLike, HostContext } from '../host/types.js'
import { MemoryService } from '../memory/service.js'
import type { MemoryIdentity } from '../memory/scope.js'
import { buildVectorChannels } from '../providers/vector-setup.js'
import { createEstimator } from '../search/budget.js'
import { openRecordStore } from '../storage/open-store.js'
import type { RecordStore } from '../storage/store.js'
import { McpProtocolServer } from './server.js'
import { createMemoryMcpTools } from './tools.js'
import type { McpTool } from './tools.js'

/** Server instructions sent in the MCP initialize result. */
export const ENGRAM_MCP_INSTRUCTIONS = [
  'Engram is a local, auditable long-term memory store for this agent.',
  'Before asking the user to repeat a decision, command, path, or preference — or when the user refers to something from an earlier session — call memory_recall.',
  'When the user states a durable preference, correction, established project fact, or decision, consider saving it with memory_remember; for genuinely implicit durable preferences or corrections, save at most one concise memory for the turn after first checking existing memories. Skip duplicates, secrets, transient progress, guesses, and anything already saved, and respect an explicit request not to remember.',
  'Use memory_list to audit or find ids, memory_update to correct, memory_forget to remove, and memory_checkpoint_save / memory_checkpoint_resume to hand off resumable tasks.',
].join(' ')

/** Options for {@link createEngramMcpRuntime}. */
export interface EngramMcpRuntimeOptions {
  /** Raw configuration; resolved with the same rules as the DSH plugin. */
  readonly config: DshMemConfig
  /** Working directory for project identity; defaults to the process cwd. */
  readonly cwd?: string
  /** Session id for session-scoped memories; defaults to `mcp-<pid>`. */
  readonly sessionId?: string
  /** Optional direct store injection for tests; otherwise opened from config. */
  readonly store?: RecordStore
  /** Diagnostics sink; must be stderr in stdio mode. */
  readonly warn?: (message: string) => void
  /** Override the advertised server version (tests). */
  readonly version?: string
}

/** A ready-to-serve MCP runtime with a close hook for graceful shutdown. */
export interface EngramMcpRuntime {
  readonly config: ResolvedConfig
  readonly server: McpProtocolServer
  readonly service: MemoryService
  readonly tools: readonly McpTool[]
  readonly backend: { readonly kind: string; readonly location: string }
  readonly vectorMode: string
  close(): Promise<void>
}

/** Version string of the installed package, with a safe fallback for tests. */
export function engramPackageVersion(): string {
  try {
    const parsed = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version?: unknown }
    return typeof parsed.version === 'string' && parsed.version !== '' ? parsed.version : '0.0.0'
  } catch {
    return '0.0.0'
  }
}

/**
 * Build the standalone MCP server runtime.
 * @param options - raw config, identity options, and optional test seams.
 * @returns the protocol server and service; call {@link EngramMcpRuntime.close}
 * on shutdown.
 */
export async function createEngramMcpRuntime(options: EngramMcpRuntimeOptions): Promise<EngramMcpRuntime> {
  const config = resolveConfig(options.config)
  if (!config.enabled) throw new Error('dshmem: disabled by configuration (enabled=false)')
  const warn = options.warn ?? ((message: string) => { process.stderr.write(`${message}\n`) })
  const cwd = options.cwd ?? process.cwd()
  const sessionId = options.sessionId ?? `mcp-${process.pid}`

  const audit = new AuditLog({
    fileEnabled: config.audit.enabled && config.audit.path !== '',
    file: config.audit.path,
    maxEntries: config.audit.maxEntries,
    warn,
  })
  const store = options.store
    ?? await openRecordStore({ get: () => undefined } as unknown as HostContext, config, warn)
  const { channels, vectorMode } = await buildVectorChannels(config, warn)
  const estimator = createEstimator(undefined, config.tokenCalibration)
  const service = new MemoryService({ store, config, audit, estimator, channels, warn })
  try {
    await service.init()
  } catch (error) {
    await service.close().catch(() => {})
    throw error
  }

  const resolver = new IdentityResolver({ projectId: config.projectId, warn })
  let sequence = 0
  const identity = (): MemoryIdentity => resolver.resolve({
    session: { id: sessionId, header: { cwd }, seq: ++sequence },
  } as unknown as AgentLike)
  const tools = createMemoryMcpTools({ service, identity, audit })
  const server = new McpProtocolServer({
    serverInfo: {
      name: 'dsh-engram',
      title: 'Engram',
      version: options.version ?? engramPackageVersion(),
      description: 'Local, auditable long-term memory with view-level token budgeting and optional vector recall.',
    },
    instructions: ENGRAM_MCP_INSTRUCTIONS,
    tools,
    warn,
  })

  let closed = false
  return {
    config,
    server,
    service,
    tools,
    backend: { kind: store.kind, location: store.location },
    vectorMode,
    async close(): Promise<void> {
      if (closed) return
      closed = true
      server.abortPending()
      await service.close()
    },
  }
}
