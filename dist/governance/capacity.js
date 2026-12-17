/**
 * Capacity governance. The safe policy reclaims only records that are already
 * dead for reads — expired, revoked, or abandoned scratch notes — so a valuable
 * fact is never silently deleted to make room. Anything else fails loud with
 * `CAPACITY_REACHED` and points the caller at `memory_list` / `memory_forget`.
 * @module dshmem/governance/capacity
 */
import { isExpired, isInvalidated } from '../memory/record.js';
/** How long an untouched scratch record is considered abandoned. */
export const SCRATCH_MAX_AGE_MS = 60 * 60 * 1000;
/**
 * Select records to reclaim so one more record fits under `max`.
 * @param records - every record in the target partition.
 * @param nowMs - current time.
 * @param max - partition capacity.
 * @param incoming - how many records the caller is about to add (usually 1).
 * @returns reclaim targets, oldest first, at most the required room; empty when nothing is reclaimable.
 */
export function selectEvictions(records, nowMs, max, incoming = 1) {
    const required = records.length + incoming - max;
    if (required <= 0)
        return [];
    const expired = [];
    const invalidated = [];
    const scratch = [];
    for (const record of records) {
        if (isExpired(record, nowMs))
            expired.push({ record, reason: 'expired' });
        else if (isInvalidated(record)) {
            // An explicit revocation outranks an implicit TTL as reclaim material.
            invalidated.push({ record, reason: 'invalidated' });
        }
        else if (record.kind === 'scratch' && nowMs - Date.parse(record.updatedAt) > SCRATCH_MAX_AGE_MS) {
            scratch.push({ record, reason: 'abandoned-scratch' });
        }
    }
    const byAge = (left, right) => Date.parse(left.record.updatedAt) - Date.parse(right.record.updatedAt) || left.record.id.localeCompare(right.record.id);
    expired.sort(byAge);
    invalidated.sort(byAge);
    scratch.sort(byAge);
    return [...expired, ...invalidated, ...scratch].slice(0, required);
}
