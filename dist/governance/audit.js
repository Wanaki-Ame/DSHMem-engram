/**
 * Lightweight audit trail. Entries record what happened to which record id —
 * never the record body or raw tool output — so a diagnostic dump cannot leak
 * user content.
 * @module dshmem/governance/audit
 */
import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
/** Bounded in-memory ring with an optional append-only JSONL mirror. */
export class AuditLog {
    options;
    now;
    entries = [];
    counters = new Map();
    fileReady;
    fileFailed = false;
    /**
     * @param options - ring bound and optional file mirror.
     * @param now - clock, injectable for tests.
     */
    constructor(options, now = Date.now) {
        this.options = options;
        this.now = now;
    }
    /**
     * Record one operation. Never throws: auditing must not fail the operation it
     * observes.
     * @param entry - action, identity, and outcome tag.
     */
    record(entry) {
        const complete = { at: new Date(this.now()).toISOString(), ...entry };
        this.entries.push(complete);
        if (this.entries.length > this.options.maxEntries) {
            this.entries.splice(0, this.entries.length - this.options.maxEntries);
        }
        const counterKey = `${entry.action}:${entry.result}`;
        this.counters.set(counterKey, (this.counters.get(counterKey) ?? 0) + 1);
        if (this.options.fileEnabled && this.options.file !== '' && !this.fileFailed)
            this.append(complete);
    }
    /**
     * Count entries for one `action:result` pair.
     * @param action - audited action.
     * @param result - outcome tag.
     * @returns how many times it happened since activation.
     */
    count(action, result) {
        return this.counters.get(`${action}:${result}`) ?? 0;
    }
    /**
     * Newest entries, oldest first.
     * @param limit - maximum entries to return.
     * @returns up to `limit` entries.
     */
    recent(limit = 20) {
        return this.entries.slice(-Math.max(0, limit));
    }
    /** Wait for in-flight file appends; used by tests and shutdown. */
    async flush() {
        await this.fileReady?.catch(() => { });
    }
    append(entry) {
        const file = this.options.file;
        const write = async () => {
            await mkdir(dirname(file), { recursive: true, mode: 0o700 });
            await appendFile(file, `${JSON.stringify(entry)}\n`, 'utf8');
        };
        this.fileReady = (this.fileReady ?? Promise.resolve()).then(write).catch((error) => {
            if (this.fileFailed)
                return;
            this.fileFailed = true;
            this.options.warn?.(`dshmem: audit file ${file} is not writable: ${String(error)}`);
        });
    }
}
