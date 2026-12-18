/**
 * MCP tool definitions for the standalone Engram server. The tool names,
 * argument shapes, canonical behavior, and model-facing text mirror the DSH
 * plugin tools so a memory saved through either surface is interchangeable.
 * @module dshmem/mcp/tools
 */

import { z } from 'zod'
import type { AuditLog } from '../governance/audit.js'
import { MEMORY_KINDS, MEMORY_SCOPES } from '../memory/record.js'
import type { MemoryKind, MemoryScope } from '../memory/record.js'
import type { MemoryService } from '../memory/service.js'
import type { MemoryIdentity } from '../memory/scope.js'

/** How one MCP tool reports its model-facing outcome. */
export interface McpToolResult {
  readonly text: string
  readonly isError?: boolean
}

/** Execution context for one MCP tools/call request. */
export interface McpToolContext {
  readonly signal: AbortSignal
}

/** One tool registered in the MCP server. */
export interface McpTool {
  readonly name: string
  readonly description: string
  readonly inputSchema: Record<string, unknown>
  readonly annotations?: Record<string, unknown>
  execute(argumentsValue: unknown, context: McpToolContext): Promise<McpToolResult>
}

/** Collaborators the MCP tool layer needs. */
export interface McpToolDeps {
  readonly service: MemoryService
  /** Returns a fresh identity for each call (session id, cwd, event sequence). */
  readonly identity: () => MemoryIdentity
  readonly audit?: AuditLog
}

/** Raised when tool arguments fail the advertised input schema. */
export class McpToolInputError extends Error {
  constructor(message: string) {
    super(`INVALID_INPUT: ${message}`)
    this.name = 'McpToolInputError'
  }
}

const scopeSchema = z.enum(MEMORY_SCOPES)
const kindSchema = z.enum(MEMORY_KINDS)

const rememberInput = z.object({
  content: z.string().describe('One self-contained statement, written so it still makes sense without the current conversation.'),
  kind: kindSchema.describe(
    'fact (stable truth), decision (a chosen convention), preference (how the user wants things), '
    + 'lesson (a mistake worth not repeating), or scratch (this conversation only).',
  ),
  scope: scopeSchema.optional().describe(
    'project (default; this repository), global (every project of this profile), or session (this conversation only). '
    + 'Scratch memories must use session.',
  ),
  tags: z.array(z.string()).optional().describe('Short labels for filtering later, such as "test" or "deploy".'),
  importance: z.number().int().optional().describe('1–5; higher outranks lower on equal relevance. Omit for the configured default.'),
  ttlSeconds: z.number().int().optional().describe('Seconds until this memory expires. Omit to keep it indefinitely.'),
}).strict()

const recallInput = z.object({
  query: z.string().describe('What to look for, in natural language; the terms the user just used work well.'),
  topK: z.number().int().optional().describe('Maximum memories to return; defaults to the configured tool cap.'),
  maxTokens: z.number().int().optional().describe('Token budget for the returned block; can only tighten the configured budget.'),
  sessionWindow: z.number().int().optional().describe('Also include nearby records from the same source session around each hit; can only tighten the configured window.'),
  scope: scopeSchema.optional().describe('Restrict the search to one scope.'),
  tags: z.array(z.string()).optional().describe('Only memories carrying every one of these tags.'),
  kind: kindSchema.optional().describe('Restrict the search to one kind.'),
}).strict()

const updateInput = z.object({
  memoryId: z.string().describe('Id returned by memory_remember, memory_recall, or memory_list.'),
  expectedRev: z.number().int().describe('Revision you read; the write is rejected if the record moved on.'),
  content: z.string().optional().describe('Replacement body; omit to keep the current one.'),
  tags: z.array(z.string()).optional().describe('Replacement tag list; omit to keep the current tags.'),
  importance: z.number().int().optional().describe('Replacement importance from 1 to 5.'),
  ttlSeconds: z.number().int().optional().describe('Seconds until expiry; 0 removes an existing expiry; omit to keep it.'),
  invalidate: z.boolean().optional().describe('true revokes the record instead of correcting it: it stays for audit and disappears from recall and list.'),
  invalidReason: z.string().optional().describe('Short reason recorded with a revocation.'),
}).strict()

const forgetInput = z.object({
  memoryId: z.string().describe('Id of the memory to remove.'),
  expectedRev: z.number().int().describe('Revision you read; a stale revision is rejected.'),
  mode: z.enum(['delete', 'invalidate']).optional().describe('delete (default) removes the record; invalidate keeps it for audit but hides it.'),
  reason: z.string().optional().describe('Short reason recorded for a revocation.'),
}).strict()

const listInput = z.object({
  scope: scopeSchema.optional().describe('Restrict the listing to one scope.'),
  tag: z.string().optional().describe('Only memories carrying this tag.'),
  kind: kindSchema.optional().describe('Restrict the listing to one kind.'),
  pageSize: z.number().int().optional().describe('1–100; defaults to the configured page size.'),
  cursor: z.string().optional().describe('nextCursor from the previous page; repeat the same filters.'),
  includeInvalidated: z.boolean().optional().describe('Also return revoked records, which every other read hides.'),
}).strict()

const checkpointSaveInput = z.object({
  task: z.string().describe('Short stable task name used to resume later.'),
  completed: z.string().describe('What is completed so far.'),
  next: z.string().describe('The next concrete action.'),
  blockers: z.string().optional().describe('Current blocker or empty when there is none.'),
  scope: scopeSchema.optional().describe('Storage scope; project is the default.'),
}).strict()

const checkpointResumeInput = z.object({
  task: z.string().describe('Task name or distinctive phrase from its checkpoint.'),
  maxTokens: z.number().int().optional().describe('Token budget, limited by the configured memory_recall budget.'),
}).strict()

const feedbackInput = z.object({
  viewId: z.string().describe('view.id from memory_recall or the injected source.view.'),
  rating: z.enum(['helpful', 'irrelevant', 'stale', 'missing']).describe('How useful the memory view was.'),
  memoryIds: z.array(z.string()).optional().describe('Memory ids that the feedback refers to.'),
}).strict()

/** Convert one strict object schema to the JSON Schema advertised to MCP clients. */
function inputSchemaFor(schema: z.ZodObject): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>
  delete json['$schema']
  return json
}

/** Validate raw tool arguments and turn failures into a stable model-readable error. */
function parseInput<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw)
  if (parsed.success) return parsed.data
  const detail = parsed.error.issues
    .map(issue => `${issue.path.length === 0 ? 'arguments' : issue.path.join('.')}: ${issue.message}`)
    .join('; ')
  throw new McpToolInputError(detail)
}

/**
 * Build the eight MCP memory tools.
 * @param deps - memory service, identity factory, and optional audit log.
 * @returns tools in stable registration order.
 */
export function createMemoryMcpTools(deps: McpToolDeps): McpTool[] {
  const remember: McpTool = {
    name: 'memory_remember',
    description:
      'Save one durable memory worth recalling in a later session: a fact, decision, preference, lesson, or a conversation-local scratch note. '
      + 'Store one independently correctable statement per call and split compound notes. '
      + 'Returns the id and revision to use in later corrections; an identical body in the same scope returns the existing record instead of a duplicate.',
    inputSchema: inputSchemaFor(rememberInput),
    annotations: { title: 'Save a memory', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async execute(raw, context) {
      const args = parseInput(rememberInput, raw)
      const identity = deps.identity()
      const result = await deps.service.remember(identity, {
        content: args.content,
        kind: args.kind,
        ...args.scope === undefined ? {} : { scope: args.scope },
        ...args.tags === undefined ? {} : { tags: args.tags },
        ...args.importance === undefined ? {} : { importance: args.importance },
        ...args.ttlSeconds === undefined ? {} : { ttlSeconds: args.ttlSeconds },
        source: 'agent-tool',
        sessionId: identity.sessionId,
        signal: context.signal,
      })
      const head = result.status === 'created'
        ? `Saved ${result.id}@${result.rev} in ${result.scope} scope.`
        : `Already stored as ${result.id}@${result.rev} in ${result.scope} scope.`
      return { text: [head, ...result.warnings.map(warning => `Note: ${warning}`)].join('\n') }
    },
  }

  const recall: McpTool = {
    name: 'memory_recall',
    description:
      'Search saved memories and return the best matches that fit a token budget. '
      + 'Use it before asking the user to repeat a decision, command, path, or preference, and when the user refers to something from an earlier session. '
      + 'The returned block is trimmed to the budget; the structured fields report what was considered and whether more matches exist.',
    inputSchema: inputSchemaFor(recallInput),
    annotations: { title: 'Recall memories', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async execute(raw, context) {
      const args = parseInput(recallInput, raw)
      const result = await deps.service.recall(deps.identity(), {
        query: args.query,
        ...args.topK === undefined ? {} : { topK: args.topK },
        ...args.maxTokens === undefined ? {} : { maxTokens: args.maxTokens },
        ...args.sessionWindow === undefined ? {} : { sessionWindow: args.sessionWindow },
        ...args.scope === undefined ? {} : { scopeFilter: args.scope },
        ...args.tags === undefined ? {} : { tags: args.tags },
        ...args.kind === undefined ? {} : { kind: args.kind },
        signal: context.signal,
      })
      const footer = `[${result.view.id} · ${result.usage.tokens}/${result.usage.budget} tokens${result.hasMore ? ' · more matches available' : ''}]`
      return { text: `${result.hits.length === 0 ? 'No matching memories.' : result.text}\n\n${footer}` }
    },
  }

  const update: McpTool = {
    name: 'memory_update',
    description:
      'Correct or revoke one saved memory in place. Pass the id and the revision you read; the call fails with REV_CONFLICT when another writer got there first, so read again with memory_recall. '
      + 'The id stays stable and retrieval immediately reflects the new body.',
    inputSchema: inputSchemaFor(updateInput),
    annotations: { title: 'Update a memory', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    async execute(raw, context) {
      const args = parseInput(updateInput, raw)
      const identity = deps.identity()
      const result = await deps.service.update(identity, {
        memoryId: args.memoryId,
        expectedRev: args.expectedRev,
        ...args.content === undefined ? {} : { content: args.content },
        ...args.tags === undefined ? {} : { tags: args.tags },
        ...args.importance === undefined ? {} : { importance: args.importance },
        ...args.ttlSeconds === undefined ? {} : { ttlSeconds: args.ttlSeconds },
        ...args.invalidate === undefined ? {} : { invalidate: args.invalidate },
        ...args.invalidReason === undefined ? {} : { invalidReason: args.invalidReason },
        source: 'agent-tool',
        sessionId: identity.sessionId,
        signal: context.signal,
      })
      return { text: `Updated ${result.id} to revision ${result.rev} in ${result.scope} scope.` }
    },
  }

  const forget: McpTool = {
    name: 'memory_forget',
    description:
      'Remove one saved memory. delete is permanent; invalidate keeps the record for audit but hides it from every read. '
      + 'Pass the revision you read; a stale revision is rejected and an already-missing memory reports absent.',
    inputSchema: inputSchemaFor(forgetInput),
    annotations: { title: 'Forget a memory', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    async execute(raw, context) {
      const args = parseInput(forgetInput, raw)
      const identity = deps.identity()
      const result = await deps.service.forget(identity, {
        memoryId: args.memoryId,
        expectedRev: args.expectedRev,
        ...args.mode === undefined ? {} : { mode: args.mode },
        ...args.reason === undefined ? {} : { reason: args.reason },
        source: 'agent-tool',
        sessionId: identity.sessionId,
        signal: context.signal,
      })
      const text = result.status === 'deleted'
        ? `Deleted ${result.id ?? 'the memory'}.`
        : result.status === 'invalidated'
          ? `Revoked ${result.id ?? 'the memory'}; it is kept for audit and hidden from reads.`
          : 'No visible memory with that id; nothing changed.'
      return { text }
    },
  }

  const list: McpTool = {
    name: 'memory_list',
    description:
      'Browse saved memories newest first with short previews, filtered by scope, tag, or kind. '
      + 'Use it to audit what is stored, or to find an id before memory_update or memory_forget. '
      + 'Previews are truncated; call memory_recall for full bodies.',
    inputSchema: inputSchemaFor(listInput),
    annotations: { title: 'List memories', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async execute(raw, context) {
      const args = parseInput(listInput, raw)
      const result = await deps.service.list(deps.identity(), {
        ...args.scope === undefined ? {} : { scope: args.scope },
        ...args.tag === undefined ? {} : { tag: args.tag },
        ...args.kind === undefined ? {} : { kind: args.kind },
        ...args.pageSize === undefined ? {} : { pageSize: args.pageSize },
        ...args.cursor === undefined ? {} : { cursor: args.cursor },
        ...args.includeInvalidated === undefined ? {} : { includeInvalidated: args.includeInvalidated },
        signal: context.signal,
      })
      if (result.items.length === 0) return { text: 'No memories match those filters.' }
      const lines = result.items.map(item =>
        `${item.id}@${item.rev} [${item.scope} · ${item.kind} · ${item.importance}]${item.invalidated ? ' [revoked]' : ''} ${item.preview}`)
      const footer = result.nextCursor === undefined
        ? `(${result.items.length} of ${result.total})`
        : `(${result.items.length} of ${result.total}) next page cursor: ${result.nextCursor}`
      return { text: [...lines, footer].join('\n') }
    },
  }

  const checkpointSave: McpTool = {
    name: 'memory_checkpoint_save',
    description:
      'Save a resumable task checkpoint with the task name, completed work, next step, and blockers. '
      + 'Use this at the end of a substantial task or before switching projects.',
    inputSchema: inputSchemaFor(checkpointSaveInput),
    annotations: { title: 'Save a task checkpoint', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async execute(raw, context) {
      const args = parseInput(checkpointSaveInput, raw)
      const identity = deps.identity()
      const task = args.task.trim()
      const result = await deps.service.remember(identity, {
        content: `任务：${task}\n已完成：${args.completed}\n下一步：${args.next}\n阻塞：${args.blockers?.trim() || '无'}`,
        kind: 'decision',
        ...args.scope === undefined ? {} : { scope: args.scope },
        tags: ['checkpoint', task],
        importance: 5,
        source: 'agent-tool',
        sessionId: identity.sessionId,
        signal: context.signal,
      })
      return { text: `Checkpoint ${result.status} as ${result.id}@${result.rev} in ${result.scope} scope.` }
    },
  }

  const checkpointResume: McpTool = {
    name: 'memory_checkpoint_resume',
    description: 'Find the latest resumable checkpoint for a task and return it with nearby task memories.',
    inputSchema: inputSchemaFor(checkpointResumeInput),
    annotations: { title: 'Resume a task checkpoint', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async execute(raw, context) {
      const args = parseInput(checkpointResumeInput, raw)
      const result = await deps.service.recall(deps.identity(), {
        query: args.task,
        tags: ['checkpoint'],
        kind: 'decision',
        mode: 'tool',
        topK: 3,
        ...args.maxTokens === undefined ? {} : { maxTokens: args.maxTokens },
        sessionWindow: 1,
        signal: context.signal,
      })
      if (result.hits.length === 0) return { text: 'No checkpoint found.' }
      return { text: `${result.text}\n\n[${result.view.id}]` }
    },
  }

  const feedback: McpTool = {
    name: 'memory_feedback',
    description: 'Record whether a memory view helped, was irrelevant, stale, or missed the needed memory.',
    inputSchema: inputSchemaFor(feedbackInput),
    annotations: { title: 'Rate a memory view', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async execute(raw) {
      const args = parseInput(feedbackInput, raw)
      const identity = deps.identity()
      deps.audit?.record({
        action: 'feedback',
        result: 'recorded',
        viewId: args.viewId,
        feedback: args.rating,
        recordIds: args.memoryIds?.slice(0, 32),
        sessionId: identity.sessionId,
      })
      return { text: `Feedback recorded for ${args.viewId}.` }
    },
  }

  return [remember, recall, update, forget, list, checkpointSave, checkpointResume, feedback]
}

/** Re-exported for callers that construct scope/kind values outside the service. */
export type { MemoryKind, MemoryScope }
