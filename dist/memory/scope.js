/**
 * Scope identity: which partition a record belongs to and which partitions a
 * caller may see. Names the host supplies (session id, working directory) are
 * trusted; names the model supplies only select a level.
 * @module dshmem/memory/scope
 */
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, parse, resolve, sep } from 'node:path';
/** Every record of the profile-wide scope shares this partition id. */
export const GLOBAL_SCOPE_ID = 'global';
/**
 * Normalize an absolute path into a stable partition id: resolved, without a
 * trailing separator, lowercased on case-insensitive Windows.
 * @param value - absolute directory path.
 * @returns the partition id.
 * @throws when the path is not absolute.
 */
export function normalizeProjectPath(value) {
    if (!isAbsolute(value))
        throw new TypeError(`project path must be absolute: ${value}`);
    const resolved = resolve(value);
    const trimmed = resolved.length > parse(resolved).root.length && resolved.endsWith(sep)
        ? resolved.slice(0, -1)
        : resolved;
    return process.platform === 'win32' ? trimmed.toLowerCase() : trimmed;
}
/**
 * Find the nearest ancestor that owns a repository marker.
 * @param cwd - absolute session working directory.
 * @param marker - repository marker name, `.git` by default.
 * @returns the normalized repository root, or `undefined` outside a repository.
 */
export function findProjectRoot(cwd, marker = '.git') {
    if (!isAbsolute(cwd))
        return undefined;
    let current = resolve(cwd);
    for (;;) {
        if (existsSync(join(current, marker)))
            return normalizeProjectPath(current);
        const parent = dirname(current);
        if (parent === current)
            return undefined;
        current = parent;
    }
}
/** Partition key used by the in-memory indexes. */
export function partitionOf(scope, scopeId) {
    return `${scope}\u0000${scopeId}`;
}
/**
 * Partition key of an addressable target.
 * @param target - scope and partition identity.
 * @returns the key used by indexes and partition maps.
 */
export function partitionKeyOf(target) {
    return partitionOf(target.scope, target.scopeId);
}
/** Whether two targets address the same partition. */
export function sameTarget(left, right) {
    return left.scope === right.scope && left.scopeId === right.scopeId;
}
/**
 * Derive the partitions a caller may read and write.
 * @param identity - host-derived identity.
 * @param allowGlobal - whether the profile-wide scope is enabled.
 * @returns session plus whichever wider scopes exist.
 */
export function availabilityOf(identity, allowGlobal) {
    return {
        session: { scope: 'session', scopeId: identity.sessionId },
        ...identity.projectKey === undefined
            ? {}
            : { project: { scope: 'project', scopeId: identity.projectKey } },
        ...allowGlobal ? { global: { scope: 'global', scopeId: GLOBAL_SCOPE_ID } } : {},
    };
}
/**
 * Ordered read targets, most specific first. Session records win a tie because
 * they describe the current conversation.
 * @param availability - partitions available to the caller.
 * @returns session, project, then global.
 */
export function readTargets(availability) {
    const targets = [availability.session];
    if (availability.project !== undefined)
        targets.push(availability.project);
    if (availability.global !== undefined)
        targets.push(availability.global);
    return targets;
}
/**
 * Resolve the target for a write.
 * @param availability - partitions available to the caller.
 * @param scope - requested scope, or the configured default when omitted.
 * @returns the chosen partition.
 * @throws when the requested scope is unavailable to this caller.
 */
export function writeTarget(availability, scope) {
    switch (scope) {
        case 'session':
            return availability.session;
        case 'project':
            if (availability.project === undefined) {
                throw new ScopeUnavailableError('project scope needs a session working directory inside a repository; pass scope:"session" to keep this memory for the current conversation only');
            }
            return availability.project;
        case 'global':
            if (availability.global === undefined) {
                throw new ScopeUnavailableError('global scope is disabled for this profile; pass scope:"project" or "session"');
            }
            return availability.global;
    }
}
/** Raised when a requested scope cannot be resolved from host identity. */
export class ScopeUnavailableError extends Error {
    /** Stable error code carried into the tool failure message. */
    code = 'SCOPE_UNAVAILABLE';
    /**
     * @param message - why the scope is unavailable and what to do instead.
     */
    constructor(message) {
        super(`SCOPE_UNAVAILABLE: ${message}`);
        this.name = 'ScopeUnavailableError';
    }
}
/** How specific a scope is; used as the last tie-break before the record id. */
export function scopeSpecificity(scope) {
    return scope === 'session' ? 3 : scope === 'project' ? 2 : 1;
}
