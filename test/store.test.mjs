import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { FileStore } from '../dist/storage/file-store.js'
import { codeOf, identity, makeService, tempDir } from './helpers/core.mjs'

test('storage configuration keeps explicit Markdown and uses JSON when domain is unavailable', async () => {
  const { resolveConfig } = await import('../dist/config.js')
  const { openRecordStore } = await import('../dist/storage/open-store.js')
  assert.equal(resolveConfig({}).storage, 'markdown')
  assert.equal(resolveConfig({}).persistSessionMemories, false)
  assert.equal(resolveConfig({ persistSessionMemories: true }).persistSessionMemories, true)
  assert.equal(resolveConfig({ storage: 'markdown' }).storage, 'markdown')
  const defaultRoot = tempDir()
  const defaultStore = await openRecordStore({ get: () => undefined }, resolveConfig({ dataRoot: defaultRoot }), () => {})
  assert.equal(defaultStore.kind, 'markdown')
  assert.match(defaultStore.location, /memories$/u)
  await defaultStore.close()
  const store = await openRecordStore({ get: () => undefined }, resolveConfig({ storage: 'domain', dataRoot: tempDir() }), () => {})
  assert.equal(store.kind, 'file')
  assert.match(store.location, /memories\.json$/u)
  await store.close()
})

test('default Markdown storage imports legacy storage-domain records once', async () => {
  const { resolveConfig } = await import('../dist/config.js')
  const { openRecordStore } = await import('../dist/storage/open-store.js')
  const record = {
    id: 'm1', rev: 2, kind: 'decision', scope: 'project', scopeId: 'e:\\codex\\dshmem',
    content: '部署必须先跑 pnpm verify：失败就停。', tags: ['发布', '流程'], importance: 4,
    createdAt: '2026-11-23T08:00:00.000Z', updatedAt: '2026-11-23T09:30:00.000Z',
    source: 'agent-tool', sourceRef: { sessionId: 'session-a', eventSeq: 3 }, fingerprint: 'abc123',
  }
  const sessionRecord = {
    ...record, id: 'm2', scope: 'session', scopeId: 'session-a', content: '会话记录', tags: [],
  }
  const rows = new Map([[record.id, record], [sessionRecord.id, sessionRecord]])
  let opened = 0
  let closed = false
  const table = {
    entries: () => rows.entries(),
    get: id => rows.get(id),
    keys: () => rows.keys(),
    size: rows.size,
    put: async () => {},
    delete: async () => false,
    deleteMany: async () => 0,
    update: async () => { throw new Error('not used') },
  }
  const facility = {
    open: async spec => {
      opened += 1
      assert.equal(spec.name, 'dshmem')
      return {
        name: 'dshmem',
        table: name => { assert.equal(name, 'records'); return table },
        close: async () => { closed = true },
      }
    },
  }
  const root = tempDir()
  const warnings = []
  const ctx = { get: name => (name === 'storageDomain' ? facility : undefined) }
  const store = await openRecordStore(ctx, resolveConfig({ dataRoot: root }), message => warnings.push(message))
  assert.equal(store.kind, 'markdown')
  assert.deepEqual((await store.loadAll()).map(item => item.id).sort(), ['m1'])
  assert.match(warnings.join('\n'), /migrated 1 record/u)
  assert.equal(closed, true)
  const marker = JSON.parse(await readFile(join(root, '.domain-migration.json'), 'utf8'))
  assert.equal(marker.version, 1)
  assert.equal(marker.imported, 1)
  await store.close()

  const reopened = await openRecordStore(ctx, resolveConfig({ dataRoot: root }), () => {})
  assert.equal(reopened.kind, 'markdown')
  assert.equal(opened, 1, 'the migration marker prevents reopening the legacy domain')
  assert.deepEqual((await reopened.loadAll()).map(item => item.id).sort(), ['m1'])
  await reopened.close()
})

test('records survive a close and reopen of the JSON store', async () => {
  const file = join(tempDir(), 'memories.json')
  const store = await FileStore.open(file)
  const first = await makeService({ store })
  const created = await first.service.remember(identity(), {
    content: '本仓库用 pnpm test 运行测试',
    kind: 'decision',
    source: 'agent-tool',
    sessionId: 'session-a',
  })
  await first.service.close()

  const document = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(document.version, 1)
  assert.equal(document.records.length, 1)
  assert.equal(document.records[0].id, created.id)

  const reopened = await FileStore.open(file)
  const second = await makeService({ store: reopened })
  const hit = await second.service.recall(identity(), { query: '运行测试' })
  assert.equal(hit.hits.length, 1)
  assert.equal(hit.hits[0].id, created.id)
  assert.equal(hit.hits[0].rev, 1)
})

test('a corrupt store file is reported instead of overwritten', async () => {
  const file = join(tempDir(), 'memories.json')
  await writeFile(file, '{ this is not json', 'utf8')
  const error = await FileStore.open(file).then(() => undefined, caught => caught)
  assert.equal(codeOf(error), 'STORE_ERROR')
  assert.match(error.message, /not valid JSON/u)
  assert.match(error.message, /memories\.json/u)
  assert.equal(await readFile(file, 'utf8'), '{ this is not json')
})

test('an unexpected document shape is rejected', async () => {
  const file = join(tempDir(), 'memories.json')
  await writeFile(file, JSON.stringify({ version: 1 }), 'utf8')
  const error = await FileStore.open(file).then(() => undefined, caught => caught)
  assert.equal(codeOf(error), 'STORE_ERROR')
})

test('one invalid record is skipped with a warning and the rest load', async () => {
  const file = join(tempDir(), 'memories.json')
  const store = await FileStore.open(file)
  const first = await makeService({ store })
  await first.service.remember(identity(), {
    content: '可加载的记录',
    kind: 'fact',
    source: 'agent-tool',
    sessionId: 'session-a',
  })
  await first.service.close()

  const document = JSON.parse(await readFile(file, 'utf8'))
  document.records.push({ id: 'broken', rev: 'not-a-number' })
  await writeFile(file, JSON.stringify(document), 'utf8')

  const warnings = []
  const reopened = await FileStore.open(file, message => warnings.push(message))
  assert.equal((await reopened.loadAll()).length, 1)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /invalid record/u)
})
