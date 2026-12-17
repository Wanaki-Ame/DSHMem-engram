/**
 * Native persistence through the DSH storage domain: one plugin-owned domain,
 * one `records` table, one document per record (`per-record` layout) under the
 * profile's storage root. Records are validated by the same zod schema the
 * service uses.
 * @module dshmem/storage/domain-store
 */
import { compactRecord, memoryRecordSchema } from '../memory/record.js';
/**
 * The one domain this plugin owns. `per-record` keeps each write to one
 * document. The literal matches what host `defineDomain` validates (the host
 * test accepts it through the real helper), but building it without importing
 * the host package keeps the fallback path loadable in a plain Node test.
 */
export const DOMAIN_SPEC = {
    name: 'dshmem',
    version: 1,
    layout: 'per-record',
    // A single unreadable document must not take the whole memory store offline:
    // the backend moves it aside and logs the cause.
    invalidRecords: 'backup-and-skip',
    tables: {
        records: { valueSchema: memoryRecordSchema },
    },
};
/** Storage-domain backend for memory records. */
export class DomainStore {
    domain;
    table;
    kind = 'domain';
    location;
    constructor(domain, table) {
        this.domain = domain;
        this.table = table;
        this.location = `domain:${DOMAIN_SPEC.name}`;
    }
    /**
     * Open the plugin domain on the profile's storage facility.
     * @param facility - `ctx.storageDomain`.
     * @returns the opened store.
     * @throws when the domain cannot be opened; the caller may fall back.
     */
    static async open(facility) {
        const domain = await facility.open(DOMAIN_SPEC);
        return new DomainStore(domain, domain.table('records'));
    }
    /** @inheritdoc */
    loadAll() {
        return Promise.resolve([...this.table.entries()].map(([, record]) => record));
    }
    /** @inheritdoc */
    async put(record) {
        await this.table.put(record.id, compactRecord(record));
    }
    /** @inheritdoc */
    delete(id) {
        return this.table.delete(id);
    }
    /** @inheritdoc */
    close() {
        return this.domain.close();
    }
}
