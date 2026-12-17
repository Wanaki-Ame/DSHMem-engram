/**
 * Native persistence through the DSH storage domain: one plugin-owned domain,
 * one `records` table, one document per record (`per-record` layout) under the
 * profile's storage root. Records are validated by the same zod schema the
 * service uses.
 * @module dshmem/storage/domain-store
 */

import { compactRecord, memoryRecordSchema } from '../memory/record.js'
import type { MemoryRecord } from '../memory/record.js'
import type {
  StorageDomainSpec,
  StorageDomainFacilityLike,
  StorageDomainLike,
  StorageTableLike,
} from '../host/types.js'
import type { RecordStore } from './store.js'

/**
 * The one domain this plugin owns. `per-record` keeps each write to one
 * document. The literal matches what host `defineDomain` validates (the host
 * test accepts it through the real helper), but building it without importing
 * the host package keeps the fallback path loadable in a plain Node test.
 */
export const DOMAIN_SPEC: StorageDomainSpec = {
  name: 'dshmem',
  version: 1,
  layout: 'per-record',
  // A single unreadable document must not take the whole memory store offline:
  // the backend moves it aside and logs the cause.
  invalidRecords: 'backup-and-skip',
  tables: {
    records: { valueSchema: memoryRecordSchema },
  },
}

/** Storage-domain backend for memory records. */
export class DomainStore implements RecordStore {
  readonly kind = 'domain' as const
  readonly location: string

  private constructor(
    private readonly domain: StorageDomainLike,
    private readonly table: StorageTableLike<MemoryRecord>,
  ) {
    this.location = `domain:${DOMAIN_SPEC.name}`
  }

  /**
   * Open the plugin domain on the profile's storage facility.
   * @param facility - `ctx.storageDomain`.
   * @returns the opened store.
   * @throws when the domain cannot be opened; the caller may fall back.
   */
  static async open(facility: StorageDomainFacilityLike): Promise<DomainStore> {
    const domain = await facility.open(DOMAIN_SPEC)
    return new DomainStore(domain, domain.table('records') as StorageTableLike<MemoryRecord>)
  }

  /** @inheritdoc */
  loadAll(): Promise<MemoryRecord[]> {
    return Promise.resolve([...this.table.entries()].map(([, record]) => record))
  }

  /** @inheritdoc */
  async put(record: MemoryRecord): Promise<void> {
    await this.table.put(record.id, compactRecord(record))
  }

  /** @inheritdoc */
  delete(id: string): Promise<boolean> {
    return this.table.delete(id)
  }

  /** @inheritdoc */
  close(): Promise<void> {
    return this.domain.close()
  }
}
