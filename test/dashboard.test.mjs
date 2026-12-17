import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fakeClock, identity, makeService } from './helpers/core.mjs'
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

test('the memory RPC handler serves only valid read-only list requests', async () => {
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
