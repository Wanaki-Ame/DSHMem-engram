/**
 * Backend selection: readable one-file-per-record Markdown is the default.
 * The DSH storage domain and a whole-file JSON store stay available as
 * explicit choices. When Markdown opens for the first time, durable records
 * left in the legacy default storage domain are imported once so upgrading
 * does not hide existing memories.
 * @module dshmem/storage/open-store
 */

import { access, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ResolvedConfig } from '../config.js'
import type { HostContext, StorageDomainFacilityLike } from '../host/types.js'
import { DomainStore } from './domain-store.js'
import { FileStore } from './file-store.js'
import { MarkdownStore } from './markdown-store.js'
import type { RecordStore } from './store.js'

/** Root-relative marker recording the one-time storage-domain import. */
const DOMAIN_MIGRATION_MARKER = '.domain-migration.json'

/** Default data root inside the DSH home directory. */
export function defaultDataRoot(): string {
  return join(homedir(), '.dsh', 'dshmem')
}

/**
 * Open the record store for this activation.
 * @param ctx - plugin context, used to look up the optional storage facility.
 * @param config - resolved configuration; `dataRoot` overrides the default root.
 * @param warn - diagnostics sink.
 * @returns the selected store, or a JSON fallback when an explicit domain
 * backend cannot be opened.
 */
export async function openRecordStore(
  ctx: HostContext,
  config: ResolvedConfig,
  warn: (message: string) => void,
): Promise<RecordStore> {
  const root = config.dataRoot ?? defaultDataRoot()
  if (config.storage === 'markdown') {
    const store = await MarkdownStore.open(root, warn)
    await importLegacyDomainRecords(ctx, config, store, root, warn)
    return store
  }
  if (config.storage === 'json') return FileStore.open(join(root, 'memories.json'), warn)
  const facility = ctx.get('storageDomain')
  if (isDomainFacility(facility)) {
    try {
      return await DomainStore.open(facility)
    } catch (error: unknown) {
      warn(
        `dshmem: the storage domain could not be opened (${error instanceof Error ? error.message : String(error)}); `
        + 'falling back to a JSON file store',
      )
    }
  }
  warn('dshmem: the storage domain is unavailable; using the JSON file store instead')
  return FileStore.open(join(root, 'memories.json'), warn)
}

/**
 * Import durable records from the DSH storage domain into the Markdown store
 * once. The marker is written after a successful pass; existing Markdown ids
 * always win so manual edits are never overwritten. The legacy domain data is
 * left untouched for recovery or an explicit return to `storage: "domain"`.
 */
async function importLegacyDomainRecords(
  ctx: HostContext,
  config: ResolvedConfig,
  store: MarkdownStore,
  root: string,
  warn: (message: string) => void,
): Promise<void> {
  const marker = join(root, DOMAIN_MIGRATION_MARKER)
  try {
    await access(marker)
    return
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      warn(
        `dshmem: cannot check ${marker} (${error instanceof Error ? error.message : String(error)}); `
        + 'skipping the one-time storage-domain import',
      )
      return
    }
  }
  const facility = ctx.get('storageDomain')
  if (!isDomainFacility(facility)) return

  let domain: DomainStore | undefined
  try {
    domain = await DomainStore.open(facility)
    const stored = await domain.loadAll()
    const legacy = config.persistSessionMemories ? stored : stored.filter(record => record.scope !== 'session')
    let imported = 0
    if (legacy.length > 0) {
      const existing = new Map((await store.loadAll()).map(record => [record.id, record]))
      for (const record of legacy) {
        if (existing.has(record.id)) continue
        await store.put(record)
        existing.set(record.id, record)
        imported += 1
      }
      if (imported > 0) {
        warn(
          `dshmem: migrated ${imported} record${imported === 1 ? '' : 's'} from the DSH storage domain `
          + `into ${store.location}`,
        )
      }
    }
    await writeFile(marker, `${JSON.stringify({
      version: 1,
      migratedAt: new Date().toISOString(),
      imported,
      skippedExisting: legacy.length - imported,
    }, null, 2)}\n`, 'utf8')
  } catch (error: unknown) {
    warn(
      `dshmem: storage-domain import skipped (${error instanceof Error ? error.message : String(error)}); `
      + `using ${store.location}`,
    )
  } finally {
    if (domain !== undefined) {
      try {
        await domain.close()
      } catch {
        // The domain handle is released on a best-effort basis; Markdown is already active.
      }
    }
  }
}

/** Whether a service value exposes the domain facility surface this plugin uses. */
function isDomainFacility(value: unknown): value is StorageDomainFacilityLike {
  return typeof value === 'object'
    && value !== null
    && typeof (value as { open?: unknown }).open === 'function'
}
