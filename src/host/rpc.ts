/**
 * Authenticated Host RPC channel for the Engram memory page. The channel rides
 * the Host Connection's authenticated browser transport, so the page can list
 * memories and submit create/update/forget actions without exposing a public
 * HTTP route. Writes delegate to the same MemoryService paths used by the
 * model-facing memory tools, with provenance fixed to the page actor.
 * @module dshmem/host/rpc
 */

import { MemoryError } from '../memory/errors.js'
import { MEMORY_KINDS, MEMORY_SCOPES } from '../memory/record.js'
import type { MemoryKind, MemoryScope } from '../memory/record.js'
import type {
  ForgetResult,
  MemoryInventory,
  MemoryInventoryQuery,
  MemoryService,
  OwnerForgetInput,
  OwnerRememberInput,
  OwnerUpdateInput,
  RememberResult,
  UpdateResult,
} from '../memory/service.js'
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

/** Values returned by the memory page RPC endpoints. */
export type MemoryRpcValue = MemoryInventory | RememberResult | UpdateResult | ForgetResult

/** Wire result shape expected by the Host Connection RPC adapter. */
export type MemoryRpcResult =
  | { readonly ok: true; readonly value: MemoryRpcValue }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string; readonly details: Record<string, unknown> } }

/** Narrow a value read through `ctx.get('connection')`. */
export function asConnection(value: unknown): HostConnectionLike | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const rpc = (value as { rpc?: unknown }).rpc
  if (typeof rpc !== 'object' || rpc === null) return undefined
  if (typeof (rpc as { handle?: unknown }).handle !== 'function') return undefined
  return value as HostConnectionLike
}

/** Require one RPC body to be a plain object. */
function objectOf(payload: unknown): Record<string, unknown> {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new MemoryError('INVALID_INPUT', 'request body must be an object')
  }
  return payload as Record<string, unknown>
}

/** Read one required non-empty string field. */
function requiredString(input: Record<string, unknown>, name: string): string {
  const value = input[name]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new MemoryError('INVALID_INPUT', `${name} must be a non-empty string`)
  }
  return value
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

/** Read one required integer field from an RPC body. */
function requiredInteger(input: Record<string, unknown>, name: string): number {
  const value = input[name]
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new MemoryError('INVALID_INPUT', `${name} must be an integer`)
  }
  return value
}

/** Read one optional boolean field from an RPC body. */
function optionalBoolean(input: Record<string, unknown>, name: string): boolean | undefined {
  const value = input[name]
  if (value === undefined) return undefined
  if (typeof value !== 'boolean') throw new MemoryError('INVALID_INPUT', `${name} must be a boolean`)
  return value
}

/** Read one optional string-array field from an RPC body. */
function optionalStringArray(input: Record<string, unknown>, name: string): string[] | undefined {
  const value = input[name]
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new MemoryError('INVALID_INPUT', `${name} must be an array of strings`)
  }
  return [...value] as string[]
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
  const includeInvalidated = optionalBoolean(input, 'includeInvalidated') ?? false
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

/** Convert a create body into an owner-page remember input. */
function rememberInputOf(payload: unknown, signal?: AbortSignal): OwnerRememberInput {
  const input = objectOf(payload)
  const content = requiredString(input, 'content')
  const kind = requiredString(input, 'kind')
  if (!MEMORY_KINDS.includes(kind as MemoryKind)) {
    throw new MemoryError('INVALID_INPUT', `unknown kind "${kind}"`)
  }
  const scope = requiredString(input, 'scope')
  if (scope !== 'global' && scope !== 'project') {
    throw new MemoryError('INVALID_INPUT', 'scope must be "global" or "project"')
  }
  const projectKey = optionalString(input, 'projectKey')
  const tags = optionalStringArray(input, 'tags')
  const importance = optionalNumber(input, 'importance')
  const ttlSeconds = optionalNumber(input, 'ttlSeconds')
  return {
    content,
    kind: kind as MemoryKind,
    scope,
    ...projectKey === undefined ? {} : { projectKey },
    ...tags === undefined ? {} : { tags },
    ...importance === undefined ? {} : { importance },
    ...ttlSeconds === undefined ? {} : { ttlSeconds },
    ...signal === undefined ? {} : { signal },
  }
}

/** Convert an update body into an owner-page update input. */
function updateInputOf(payload: unknown, signal?: AbortSignal): OwnerUpdateInput {
  const input = objectOf(payload)
  const memoryId = requiredString(input, 'memoryId')
  const expectedRev = requiredInteger(input, 'expectedRev')
  const content = optionalString(input, 'content')
  const tags = optionalStringArray(input, 'tags')
  const importance = optionalNumber(input, 'importance')
  const ttlSeconds = optionalNumber(input, 'ttlSeconds')
  const invalidate = optionalBoolean(input, 'invalidate')
  const invalidReason = optionalString(input, 'invalidReason')
  return {
    memoryId,
    expectedRev,
    ...content === undefined ? {} : { content },
    ...tags === undefined ? {} : { tags },
    ...importance === undefined ? {} : { importance },
    ...ttlSeconds === undefined ? {} : { ttlSeconds },
    ...invalidate === undefined ? {} : { invalidate },
    ...invalidReason === undefined ? {} : { invalidReason },
    ...signal === undefined ? {} : { signal },
  }
}

/** Convert a forget body into an owner-page forget input. */
function forgetInputOf(payload: unknown, signal?: AbortSignal): OwnerForgetInput {
  const input = objectOf(payload)
  const memoryId = requiredString(input, 'memoryId')
  const expectedRev = requiredInteger(input, 'expectedRev')
  const mode = optionalString(input, 'mode')
  if (mode !== undefined && mode !== 'delete' && mode !== 'invalidate') {
    throw new MemoryError('INVALID_INPUT', 'mode must be "delete" or "invalidate"')
  }
  const reason = optionalString(input, 'reason')
  return {
    memoryId,
    expectedRev,
    ...mode === undefined ? {} : { mode },
    ...reason === undefined ? {} : { reason },
    ...signal === undefined ? {} : { signal },
  }
}

/**
 * Build the memory page RPC handler. `list` reads the owner inventory while
 * `create`, `update`, and `forget` delegate to the owner MemoryService entry
 * points that share implementation with the memory tools. Unknown endpoints
 * return a structured NOT_FOUND failure.
 * @param service - the live memory service.
 * @returns a connection-compatible RPC handler.
 */
export function createMemoryRpcHandler(
  service: MemoryService,
): (endpoint: string, payload: unknown, signal?: AbortSignal) => Promise<MemoryRpcResult> {
  return async (endpoint, payload, signal) => {
    try {
      switch (endpoint) {
        case 'list':
          return { ok: true, value: service.inventory(queryOf(payload)) }
        case 'create':
          return { ok: true, value: await service.rememberAsOwner(rememberInputOf(payload, signal)) }
        case 'update':
          return { ok: true, value: await service.updateAsOwner(updateInputOf(payload, signal)) }
        case 'forget':
          return { ok: true, value: await service.forgetAsOwner(forgetInputOf(payload, signal)) }
        default:
          return {
            ok: false,
            error: { code: 'NOT_FOUND', message: `unknown memory endpoint "${endpoint}"`, details: {} },
          }
      }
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
