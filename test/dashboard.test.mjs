import assert from 'node:assert/strict'
import { test } from 'node:test'
import { codeOf, fakeClock, identity, makeService } from './helpers/core.mjs'
import { MEMORY_RPC_CHANNEL, createMemoryRpcHandler, registerMemoryRpc } from '../dist/host/rpc.js'

test('inventory reports live, revoked, and expired records with filters and paging', async () => {
  const clock = fakeClock(Date.parse('2026-12-17T00:00:00Z'))
  const { service } = await makeService({ clock })
  const id = identity()
  const fact = await service.remember(id, {
    content: '本仓库用 npm test 运行测试', kind: 'decision', tags: ['test'],
    source: 'agent-tool', sessionId: id.sessionId,
  })
  clock.advance(1000)
  const pref = await service.remember(id, {
    content: '回答尽量简洁', kind: 'preference', scope: 'global',
    source: 'user', sessionId: id.sessionId,
  })
  clock.advance(1000)
  const scratch = await service.remember(id, {
    content: '临时进度', kind: 'scratch', scope: 'session',
    source: 'user', sessionId: id.sessionId,
  })
  clock.advance(1000)
  const expiring = await service.remember(id, {
    content: '过期的临时事实', kind: 'fact', ttlSeconds: 60,
    source: 'agent-tool', sessionId: id.sessionId,
  })
  await service.update(id, {
    memoryId: pref.id, expectedRev: pref.rev, invalidate: true, invalidReason: '被新偏好替代',
  })
  clock.advance(120_000)

  const all = service.inventory()
  assert.deepEqual(all.totals, { live: 2, invalidated: 1, expired: 1, partitions: 2 })
  assert.deepEqual(all.byScope, { session: 1, project: 1, global: 0 })
  assert.deepEqual(all.byKind, { fact: 0, decision: 1, preference: 0, lesson: 0, scratch: 1 })
  assert.equal(all.matched, 2)
  assert.deepEqual(all.items.map(item => item.id).sort(), [fact.id, scratch.id].sort())

  const searched = service.inventory({ query: 'NPM TEST' })
  assert.equal(searched.matched, 1)
  assert.equal(searched.items[0].id, fact.id)
  assert.equal(searched.items[0].status, 'live')

  const inactive = service.inventory({ includeInvalidated: true })
  assert.equal(inactive.matched, 4)
  const byId = new Map(inactive.items.map(item => [item.id, item]))
  assert.equal(byId.get(pref.id).status, 'invalidated')
  assert.equal(byId.get(pref.id).invalidReason, '被新偏好替代')
  assert.equal(byId.get(expiring.id).status, 'expired')

  const global = service.inventory({ scope: 'global', includeInvalidated: true })
  assert.equal(global.matched, 1)
  assert.equal(global.items[0].id, pref.id)
  assert.equal(service.inventory({ scope: 'global' }).matched, 0)
  assert.equal(service.inventory({ kind: 'scratch' }).items[0].id, scratch.id)

  const first = service.inventory({ limit: 1, offset: 0 })
  assert.equal(first.matched, 2)
  assert.equal(first.items.length, 1)
  assert.equal(first.hasMore, true)
  const second = service.inventory({ limit: 1, offset: 1 })
  assert.equal(second.items.length, 1)
  assert.equal(second.hasMore, false)
  assert.notEqual(first.items[0].id, second.items[0].id)
  await service.close()
})

test('the memory RPC handler validates list requests', async () => {
  const { service } = await makeService()
  const id = identity()
  await service.remember(id, {
    content: '本仓库用 npm test 运行测试', kind: 'fact', source: 'agent-tool', sessionId: id.sessionId,
  })
  const handler = createMemoryRpcHandler(service)
  const ok = await handler('list', { query: 'npm', limit: 10 })
  assert.equal(ok.ok, true)
  assert.equal(ok.value.items.length, 1)
  assert.equal(ok.value.items[0].content, '本仓库用 npm test 运行测试')

  const unknown = await handler('write', {})
  assert.equal(unknown.ok, false)
  assert.equal(unknown.error.code, 'NOT_FOUND')
  const badScope = await handler('list', { scope: 'universe' })
  assert.equal(badScope.ok, false)
  assert.equal(badScope.error.code, 'INVALID_INPUT')
  const badKind = await handler('list', { kind: 'rumor' })
  assert.equal(badKind.ok, false)
  assert.equal(badKind.error.code, 'INVALID_INPUT')
  const badShape = await handler('list', [])
  assert.equal(badShape.ok, false)
  assert.equal(badShape.error.code, 'INVALID_INPUT')
  await service.close()
})

test('owner-page writes share service rules and expose partition targets', async () => {
  const { service } = await makeService()
  const id = identity()
  const existing = await service.remember(id, {
    content: '项目已有记忆', kind: 'fact', source: 'agent-tool', sessionId: id.sessionId,
  })
  const inventory = service.inventory()
  assert.equal(inventory.writable, true)
  assert.equal(inventory.allowGlobal, true)
  const projectPartition = inventory.partitions.find(partition => partition.scope === 'project')
  assert.ok(projectPartition)
  assert.equal(typeof projectPartition.scopeId, 'string')
  assert.ok(projectPartition.live >= 1)

  await assert.rejects(
    () => service.rememberAsOwner({ content: '未知项目', kind: 'fact', scope: 'project', projectKey: 'c:\\nope' }),
    error => codeOf(error) === 'INVALID_INPUT',
  )
  await assert.rejects(
    () => service.rememberAsOwner({ content: 'x', kind: 'fact', scope: 'session' }),
    error => codeOf(error) === 'INVALID_INPUT',
  )
  await assert.rejects(
    () => service.rememberAsOwner({ content: 'x', kind: 'scratch', scope: 'global' }),
    error => codeOf(error) === 'INVALID_INPUT',
  )

  const created = await service.rememberAsOwner({
    content: '页面新增全局偏好', kind: 'preference', scope: 'global', importance: 4, tags: ['page'],
  })
  assert.equal(created.status, 'created')
  assert.equal(created.scope, 'global')
  const createdItem = service.inventory().items.find(item => item.id === created.id)
  assert.equal(createdItem.source, 'user')

  const createdProject = await service.rememberAsOwner({
    content: '页面新增项目决定', kind: 'decision', scope: 'project', projectKey: projectPartition.scopeId,
  })
  assert.equal(createdProject.status, 'created')
  assert.equal(createdProject.scope, 'project')
  assert.equal(service.inventory({ scope: 'project' }).items.some(item => item.id === createdProject.id), true)

  const updated = await service.updateAsOwner({
    memoryId: created.id, expectedRev: created.rev,
    content: '页面更新全局偏好', tags: ['page', 'edited'], importance: 5,
  })
  assert.equal(updated.rev, created.rev + 1)
  const editedItem = service.inventory().items.find(item => item.id === created.id)
  assert.equal(editedItem.content, '页面更新全局偏好')
  assert.deepEqual(editedItem.tags, ['page', 'edited'])

  await assert.rejects(
    () => service.updateAsOwner({ memoryId: created.id, expectedRev: created.rev, content: '过期修订' }),
    error => codeOf(error) === 'REV_CONFLICT',
  )
  const revoked = await service.forgetAsOwner({
    memoryId: created.id, expectedRev: updated.rev, mode: 'invalidate', reason: '页面作废',
  })
  assert.deepEqual(revoked, { status: 'invalidated', id: created.id })
  await assert.rejects(
    () => service.updateAsOwner({ memoryId: created.id, expectedRev: updated.rev + 1, content: '不可编辑的作废记录' }),
    error => codeOf(error) === 'NOT_FOUND',
  )
  const deleted = await service.forgetAsOwner({ memoryId: createdProject.id, expectedRev: createdProject.rev })
  assert.deepEqual(deleted, { status: 'deleted', id: createdProject.id })
  const absent = await service.forgetAsOwner({ memoryId: 'missing-id', expectedRev: 1 })
  assert.deepEqual(absent, { status: 'absent' })
  assert.equal(service.inventory({ includeInvalidated: true }).items.some(item => item.id === existing.id), true)
  await service.close()
})

test('the memory RPC handler validates and applies editor writes', async () => {
  const { service } = await makeService()
  const handler = createMemoryRpcHandler(service)
  const created = await handler('create', {
    content: '页面创建偏好', kind: 'preference', scope: 'global', importance: 4, tags: ['page'],
  })
  assert.equal(created.ok, true)
  assert.equal(created.value.status, 'created')
  assert.equal(created.value.scope, 'global')
  const id = created.value.id

  const updated = await handler('update', {
    memoryId: id, expectedRev: created.value.rev, content: '页面更新偏好', importance: 5, tags: [],
  })
  assert.equal(updated.ok, true)
  assert.equal(updated.value.id, id)
  assert.equal(updated.value.rev, created.value.rev + 1)
  const listed = await handler('list', { query: '页面更新偏好' })
  assert.equal(listed.ok, true)
  assert.equal(listed.value.items[0].id, id)

  const badCreate = await handler('create', { content: '缺类型', scope: 'global' })
  assert.equal(badCreate.ok, false)
  assert.equal(badCreate.error.code, 'INVALID_INPUT')
  const badUpdate = await handler('update', { memoryId: id, expectedRev: updated.value.rev })
  assert.equal(badUpdate.ok, false)
  assert.equal(badUpdate.error.code, 'INVALID_INPUT')
  const conflict = await handler('update', { memoryId: id, expectedRev: created.value.rev, content: 'stale' })
  assert.equal(conflict.ok, false)
  assert.equal(conflict.error.code, 'REV_CONFLICT')
  const badMode = await handler('forget', { memoryId: id, expectedRev: updated.value.rev, mode: 'purge' })
  assert.equal(badMode.ok, false)
  assert.equal(badMode.error.code, 'INVALID_INPUT')

  const revoked = await handler('forget', {
    memoryId: id, expectedRev: updated.value.rev, mode: 'invalidate', reason: '测试作废',
  })
  assert.equal(revoked.ok, true)
  assert.deepEqual(revoked.value, { status: 'invalidated', id })
  const absent = await handler('forget', { memoryId: 'missing', expectedRev: 1 })
  assert.equal(absent.ok, true)
  assert.deepEqual(absent.value, { status: 'absent' })
  await service.close()
})

test('owner-page inventory reports writable and global-scope configuration', async () => {
  const readOnly = await makeService({ config: { readOnly: true } })
  assert.equal(readOnly.service.inventory().writable, false)
  await assert.rejects(
    () => readOnly.service.rememberAsOwner({ content: '不应写入', kind: 'fact', scope: 'global' }),
    error => codeOf(error) === 'READ_ONLY',
  )
  await readOnly.service.close()

  const noGlobal = await makeService({ config: { allowGlobal: false } })
  assert.equal(noGlobal.service.inventory().allowGlobal, false)
  await assert.rejects(
    () => noGlobal.service.rememberAsOwner({ content: '禁用全局', kind: 'fact', scope: 'global' }),
    error => codeOf(error) === 'SCOPE_UNAVAILABLE',
  )
  await noGlobal.service.close()
})

test('registerMemoryRpc waits for the optional connection service and owns its disposer', async () => {
  const { service } = await makeService()
  let channel
  let handler
  let disposed = false
  const connection = {
    rpc: {
      handle(name, callback) {
        channel = name
        handler = callback
        return () => { disposed = true }
      },
    },
  }
  const disposers = []
  const ctx = {
    get: () => undefined,
    inject(dependencies, callback) {
      assert.deepEqual(dependencies, ['connection'])
      callback({
        get: name => (name === 'connection' ? connection : undefined),
        effect: run => { disposers.push(run()) },
      })
    },
  }
  registerMemoryRpc(ctx, service)
  assert.equal(channel, MEMORY_RPC_CHANNEL)
  assert.equal(typeof handler, 'function')
  const listed = await handler('list', {})
  assert.equal(listed.ok, true)
  for (const disposer of disposers) await disposer?.()
  assert.equal(disposed, true)
  await service.close()
})
