/** DSH-host acceptance tests for checkpoints, session windows, and feedback. */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hostAvailable, hostSkipReason } from './bootstrap.mjs'
import { createFakeHost, makeAgent, toolExec } from './helpers/fake-host.mjs'
import { tempDir } from '../helpers/core.mjs'

const skip = hostAvailable ? false : hostSkipReason

async function activate(config = {}) {
  const { apply } = await import('../../dist/index.js')
  const host = createFakeHost()
  await apply(host.ctx, { dataRoot: tempDir(), autoRecall: false, ...config })
  return host
}

test('checkpoint save and resume are usable through the DSH tool registry', { skip }, async () => {
  const host = await activate()
  const { agent } = makeAgent()
  const exec = toolExec(agent)
  const saved = await host.tool('memory_checkpoint_save').execute({
    task: 'DSH release',
    completed: '已完成代码修改',
    next: '交给本机 DSH 验收',
    blockers: '等待测试环境',
  }, exec)
  assert.equal(saved.status, 'created')

  const resumed = await host.tool('memory_checkpoint_resume').execute({ task: 'DSH release' }, exec)
  assert.equal(resumed.hitIds.length, 1)
  assert.equal(resumed.viewId.startsWith('view:'), true)
  assert.match(resumed.text, /交给本机 DSH 验收/u)
})

test('feedback records classification and view id without storing free text', { skip }, async () => {
  const host = await activate()
  const { agent } = makeAgent()
  const result = await host.tool('memory_feedback').execute({
    viewId: 'view:0123456789ab', rating: 'stale', memoryIds: ['m0000000001'],
  }, toolExec(agent))
  assert.deepEqual(result, { accepted: true, viewId: 'view:0123456789ab' })
})
