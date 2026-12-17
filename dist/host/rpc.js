/**
 * Authenticated Host RPC channel for the Engram memory page. The channel rides
 * the Host Connection's authenticated browser transport, so the page can list
 * memories and submit create/update/forget actions without exposing a public
 * HTTP route. Writes delegate to the same MemoryService paths used by the
 * model-facing memory tools, with provenance fixed to the page actor.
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
/** Require one RPC body to be a plain object. */
function objectOf(payload) {
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new MemoryError('INVALID_INPUT', 'request body must be an object');
    }
    return payload;
}
/** Read one required non-empty string field. */
function requiredString(input, name) {
    const value = input[name];
    if (typeof value !== 'string' || value.trim() === '') {
        throw new MemoryError('INVALID_INPUT', `${name} must be a non-empty string`);
    }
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
/** Read one required integer field from an RPC body. */
function requiredInteger(input, name) {
    const value = input[name];
    if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw new MemoryError('INVALID_INPUT', `${name} must be an integer`);
    }
    return value;
}
/** Read one optional boolean field from an RPC body. */
function optionalBoolean(input, name) {
    const value = input[name];
    if (value === undefined)
        return undefined;
    if (typeof value !== 'boolean')
        throw new MemoryError('INVALID_INPUT', `${name} must be a boolean`);
    return value;
}
/** Read one optional string-array field from an RPC body. */
function optionalStringArray(input, name) {
    const value = input[name];
    if (value === undefined)
        return undefined;
    if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
        throw new MemoryError('INVALID_INPUT', `${name} must be an array of strings`);
    }
    return [...value];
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
    const includeInvalidated = optionalBoolean(input, 'includeInvalidated') ?? false;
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
/** Convert a create body into an owner-page remember input. */
function rememberInputOf(payload, signal) {
    const input = objectOf(payload);
    const content = requiredString(input, 'content');
    const kind = requiredString(input, 'kind');
    if (!MEMORY_KINDS.includes(kind)) {
        throw new MemoryError('INVALID_INPUT', `unknown kind "${kind}"`);
    }
    const scope = requiredString(input, 'scope');
    if (scope !== 'global' && scope !== 'project') {
        throw new MemoryError('INVALID_INPUT', 'scope must be "global" or "project"');
    }
    const projectKey = optionalString(input, 'projectKey');
    const tags = optionalStringArray(input, 'tags');
    const importance = optionalNumber(input, 'importance');
    const ttlSeconds = optionalNumber(input, 'ttlSeconds');
    return {
        content,
        kind: kind,
        scope,
        ...projectKey === undefined ? {} : { projectKey },
        ...tags === undefined ? {} : { tags },
        ...importance === undefined ? {} : { importance },
        ...ttlSeconds === undefined ? {} : { ttlSeconds },
        ...signal === undefined ? {} : { signal },
    };
}
/** Convert an update body into an owner-page update input. */
function updateInputOf(payload, signal) {
    const input = objectOf(payload);
    const memoryId = requiredString(input, 'memoryId');
    const expectedRev = requiredInteger(input, 'expectedRev');
    const content = optionalString(input, 'content');
    const tags = optionalStringArray(input, 'tags');
    const importance = optionalNumber(input, 'importance');
    const ttlSeconds = optionalNumber(input, 'ttlSeconds');
    const invalidate = optionalBoolean(input, 'invalidate');
    const invalidReason = optionalString(input, 'invalidReason');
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
    };
}
/** Convert a forget body into an owner-page forget input. */
function forgetInputOf(payload, signal) {
    const input = objectOf(payload);
    const memoryId = requiredString(input, 'memoryId');
    const expectedRev = requiredInteger(input, 'expectedRev');
    const mode = optionalString(input, 'mode');
    if (mode !== undefined && mode !== 'delete' && mode !== 'invalidate') {
        throw new MemoryError('INVALID_INPUT', 'mode must be "delete" or "invalidate"');
    }
    const reason = optionalString(input, 'reason');
    return {
        memoryId,
        expectedRev,
        ...mode === undefined ? {} : { mode },
        ...reason === undefined ? {} : { reason },
        ...signal === undefined ? {} : { signal },
    };
}
/**
 * Build the memory page RPC handler. `list` reads the owner inventory while
 * `create`, `update`, and `forget` delegate to the owner MemoryService entry
 * points that share implementation with the memory tools. Unknown endpoints
 * return a structured NOT_FOUND failure.
 * @param service - the live memory service.
 * @returns a connection-compatible RPC handler.
 */
export function createMemoryRpcHandler(service) {
    return async (endpoint, payload, signal) => {
        try {
            switch (endpoint) {
                case 'list':
                    return { ok: true, value: service.inventory(queryOf(payload)) };
                case 'create':
                    return { ok: true, value: await service.rememberAsOwner(rememberInputOf(payload, signal)) };
                case 'update':
                    return { ok: true, value: await service.updateAsOwner(updateInputOf(payload, signal)) };
                case 'forget':
                    return { ok: true, value: await service.forgetAsOwner(forgetInputOf(payload, signal)) };
                default:
                    return {
                        ok: false,
                        error: { code: 'NOT_FOUND', message: `unknown memory endpoint "${endpoint}"`, details: {} },
                    };
            }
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
