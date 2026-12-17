/**
 * Read-only Host RPC channel for the Engram memory page. The channel rides the
 * Host Connection's authenticated browser transport, so the page can inspect
 * the memory store without exposing a model tool or a public HTTP route.
 * @module dshmem/host/rpc
 */

import { MemoryError } from '../memory/errors.js'
import { MEMORY_KINDS, MEMORY_SCOPES } from '../memory/record.js'
import type { MemoryKind, MemoryScope } from '../memory/record.js'
import type { MemoryInventory, MemoryInventoryQuery, MemoryService } from '../memory/service.js'
import type { HostContext } from './types.js'

/** Authenticated logical channel used by the memory page. */
export const MEMORY_RPC_CHANNEL = '/dsh-engram-memory'

/** The subset of a Host Connection RPC channel this plugin needs. */
export interface HostConnectionRpcLike {
  handle(
    channel: string,
    handler: (endpoint: string, payload: unknown, signal: AbortSignal, peer?: unknown) => Promise<MemoryRpcResult>,
  ): () => void | Promise<void>
}

/** The subset of the Host Connection service this plugin needs. */
export interface HostConnectionLike {
  readonly rpc?: HostConnectionRpcLike
}

/** Wire result shape expected by the Host Connection RPC adapter. */
export type MemoryRpcResult =
  | { readonly ok: true; readonly value: MemoryInventory }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string; readonly details: Record<string, unknown> } }

/** Narrow a value read through `ctx.get('connection')`. */
export function asConnection(value: unknown): HostConnectionLike | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const rpc = (value as { rpc?: unknown }).rpc
  if (typeof rpc !== 'object' || rpc === null) return undefined
  if (typeof (rpc as { handle?: unknown }).handle !== 'function') return undefined
  return value as HostConnectionLike
}

/** Read one optional string field from an RPC body. */
function optionalString(input: Record<string, unknown>, name: string): string | undefined {
  const value = input[name]
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new MemoryError('INVALID_INPUT', `${name} must be a string`)
  return value
}

/** Read one optional finite number field from an RPC body. */
function optionalNumber(input: Record<string, unknown>, name: string): number | undefined {
  const value = input[name]
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new MemoryError('INVALID_INPUT', `${name} must be a finite number`)
  }
  return value
}

/** Convert the wire payload into a validated inventory query. */
function queryOf(payload: unknown): MemoryInventoryQuery {
  if (payload !== undefined && (payload === null || typeof payload !== 'object' || Array.isArray(payload))) {
    throw new MemoryError('INVALID_INPUT', 'request body must be an object')
  }
  const input = (payload ?? {}) as Record<string, unknown>
  const query = optionalString(input, 'query')
  const scope = optionalString(input, 'scope')
  const kind = optionalString(input, 'kind')
  if (scope !== undefined && !MEMORY_SCOPES.includes(scope as MemoryScope)) {
    throw new MemoryError('INVALID_INPUT', `unknown scope "${scope}"`)
  }
  if (kind !== undefined && !MEMORY_KINDS.includes(kind as MemoryKind)) {
    throw new MemoryError('INVALID_INPUT', `unknown kind "${kind}"`)
  }
  let includeInvalidated = false
  if (input.includeInvalidated !== undefined) {
    if (typeof input.includeInvalidated !== 'boolean') {
      throw new MemoryError('INVALID_INPUT', 'includeInvalidated must be a boolean')
    }
    includeInvalidated = input.includeInvalidated
  }
  const limit = optionalNumber(input, 'limit')
  const offset = optionalNumber(input, 'offset')
  return {
    ...query === undefined ? {} : { query },
    ...scope === undefined ? {} : { scope: scope as MemoryScope },
    ...kind === undefined ? {} : { kind: kind as MemoryKind },
    includeInvalidated,
    ...limit === undefined ? {} : { limit },
    ...offset === undefined ? {} : { offset },
  }
}

/**
 * Build the `list` endpoint the memory page calls over its Connection channel.
 * Only read operations are exposed; revisions and writes continue to go
 * through the model tools or the settings form.
 * @param service - the live memory service.
 * @returns a connection-compatible RPC handler.
 */
export function createMemoryRpcHandler(
  service: MemoryService,
): (endpoint: string, payload: unknown) => Promise<MemoryRpcResult> {
  return async (endpoint, payload) => {
    if (endpoint !== 'list') {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: `unknown memory endpoint "${endpoint}"`, details: {} },
      }
    }
    try {
      return { ok: true, value: service.inventory(queryOf(payload)) }
    } catch (error: unknown) {
      return {
        ok: false,
        error: {
          code: error instanceof MemoryError ? error.code : 'STORE_ERROR',
          message: error instanceof Error ? error.message : String(error),
          details: {},
        },
      }
    }
  }
}

/** The optional Context surface used to wait for a Host Connection service. */
interface InjectableContext extends HostContext {
  readonly connection?: unknown
  inject?(dependencies: readonly string[], callback: (scope: HostContext & { readonly connection?: unknown }) => void): unknown
}

/**
 * Register the memory RPC channel when a Host Connection is present. The
 * service is optional so headless Host compositions keep working unchanged.
 * @param ctx - plugin context.
 * @param service - the live memory service.
 * @returns nothing; the channel disposer is owned by the plugin context.
 */
export function registerMemoryRpc(ctx: HostContext, service: MemoryService): void {
  const handler = createMemoryRpcHandler(service)
  const attach = (scope: HostContext & { readonly connection?: unknown }): void => {
    const connection = asConnection(scope.get('connection')) ?? asConnection(scope.connection)
    if (connection?.rpc === undefined) return
    scope.effect(() => connection.rpc!.handle(MEMORY_RPC_CHANNEL, handler))
  }
  const inject = (ctx as InjectableContext).inject
  if (typeof inject === 'function') {
    inject.call(ctx, ['connection'], attach)
  } else {
    attach(ctx)
  }
}
