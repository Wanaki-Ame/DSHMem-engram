/**
 * Read-only Host RPC channel for the Engram memory page. The channel rides the
 * Host Connection's authenticated browser transport, so the page can inspect
 * the memory store without exposing a model tool or a public HTTP route.
 * @module dshmem/host/rpc
 */
import { MemoryError } from '../memory/errors.js';
import { MEMORY_KINDS, MEMORY_SCOPES } from '../memory/record.js';
/** Authenticated logical channel used by the memory page. */
export const MEMORY_RPC_CHANNEL = '/dsh-engram-memory';
/** Narrow a value read through `ctx.get('connection')`. */
export function asConnection(value) {
    if (typeof value !== 'object' || value === null)
        return undefined;
    const rpc = value.rpc;
    if (typeof rpc !== 'object' || rpc === null)
        return undefined;
    if (typeof rpc.handle !== 'function')
        return undefined;
    return value;
}
/** Read one optional string field from an RPC body. */
function optionalString(input, name) {
    const value = input[name];
    if (value === undefined)
        return undefined;
    if (typeof value !== 'string')
        throw new MemoryError('INVALID_INPUT', `${name} must be a string`);
    return value;
}
/** Read one optional finite number field from an RPC body. */
function optionalNumber(input, name) {
    const value = input[name];
    if (value === undefined)
        return undefined;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new MemoryError('INVALID_INPUT', `${name} must be a finite number`);
    }
    return value;
}
/** Convert the wire payload into a validated inventory query. */
function queryOf(payload) {
    if (payload !== undefined && (payload === null || typeof payload !== 'object' || Array.isArray(payload))) {
        throw new MemoryError('INVALID_INPUT', 'request body must be an object');
    }
    const input = (payload ?? {});
    const query = optionalString(input, 'query');
    const scope = optionalString(input, 'scope');
    const kind = optionalString(input, 'kind');
    if (scope !== undefined && !MEMORY_SCOPES.includes(scope)) {
        throw new MemoryError('INVALID_INPUT', `unknown scope "${scope}"`);
    }
    if (kind !== undefined && !MEMORY_KINDS.includes(kind)) {
        throw new MemoryError('INVALID_INPUT', `unknown kind "${kind}"`);
    }
    let includeInvalidated = false;
    if (input.includeInvalidated !== undefined) {
        if (typeof input.includeInvalidated !== 'boolean') {
            throw new MemoryError('INVALID_INPUT', 'includeInvalidated must be a boolean');
        }
        includeInvalidated = input.includeInvalidated;
    }
    const limit = optionalNumber(input, 'limit');
    const offset = optionalNumber(input, 'offset');
    return {
        ...query === undefined ? {} : { query },
        ...scope === undefined ? {} : { scope: scope },
        ...kind === undefined ? {} : { kind: kind },
        includeInvalidated,
        ...limit === undefined ? {} : { limit },
        ...offset === undefined ? {} : { offset },
    };
}
/**
 * Build the `list` endpoint the memory page calls over its Connection channel.
 * Only read operations are exposed; revisions and writes continue to go
 * through the model tools or the settings form.
 * @param service - the live memory service.
 * @returns a connection-compatible RPC handler.
 */
export function createMemoryRpcHandler(service) {
    return async (endpoint, payload) => {
        if (endpoint !== 'list') {
            return {
                ok: false,
                error: { code: 'NOT_FOUND', message: `unknown memory endpoint "${endpoint}"`, details: {} },
            };
        }
        try {
            return { ok: true, value: service.inventory(queryOf(payload)) };
        }
        catch (error) {
            return {
                ok: false,
                error: {
                    code: error instanceof MemoryError ? error.code : 'STORE_ERROR',
                    message: error instanceof Error ? error.message : String(error),
                    details: {},
                },
            };
        }
    };
}
/**
 * Register the memory RPC channel when a Host Connection is present. The
 * service is optional so headless Host compositions keep working unchanged.
 * @param ctx - plugin context.
 * @param service - the live memory service.
 * @returns nothing; the channel disposer is owned by the plugin context.
 */
export function registerMemoryRpc(ctx, service) {
    const handler = createMemoryRpcHandler(service);
    const attach = (scope) => {
        const connection = asConnection(scope.get('connection')) ?? asConnection(scope.connection);
        if (connection?.rpc === undefined)
            return;
        scope.effect(() => connection.rpc.handle(MEMORY_RPC_CHANNEL, handler));
    };
    const inject = ctx.inject;
    if (typeof inject === 'function') {
        inject.call(ctx, ['connection'], attach);
    }
    else {
        attach(ctx);
    }
}
