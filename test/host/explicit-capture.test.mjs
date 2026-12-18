/**
 * DSH-host acceptance tests for explicitly requested memory capture.
 * Run with `npm run test:host` in an installed DSH environment.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hostAvailable, hostSkipReason } from './bootstrap.mjs'
import { createFakeHost, makeAgent, toolExec, userMessage } from './helpers/fake-host.mjs'
import { tempDir } from '../helpers/core.mjs'

const skip = hostAvailable ? false : hostSkipReason

/** Apply the plugin to a fake host with a throwaway data root. */
async function activate(config = {}) {
  const { apply } = await import('../../dist/index.js')
  const host = createFakeHost()
  await apply(host.ctx, { dataRoot: tempDir(), ...config })
  return host
}

test('captures explicit remember commands and commits one confirmation', { skip }, async () => {
  const host = await activate({ autoRecall: false })
  const { agent } = makeAgent()
  const messages = [userMessage('记住：本仓库用 npm test 运行测试', 'capture-message-1')]
  const payload = { agent, messages, turn: 1, step: 1, signal: new AbortController().signal }

  const decision = await host.waterfall('agent/pre-step', payload, async () => ({ kind: 'enter', messages }))
  assert.equal(decision.messages.length, 2)
  const confirmation = decision.messages[1]
  assert.equal(confirmation.source.kind, 'dshmem')
  assert.equal(confirmation.source.form, 'snapshot')
  assert.equal(confirmation.source.inputId, 'capture-message-1')
  assert.match(confirmation.content[0].text, /已按你的要求保存/u)

  const listed = await host.tool('memory_list').execute({}, toolExec(agent))
  assert.equal(listed.total, 1)
  assert.equal(listed.items[0].kind, 'fact')
  assert.match(listed.items[0].preview, /本仓库用 npm test/u)

  host.emit('session/event', agent.session, {
    type: 'user/message',
    seq: 1,
    time: Date.now(),
    data: { id: confirmation.id, role: 'user', content: confirmation.content, source: confirmation.source },
  })
  const afterCommit = await host.waterfall('agent/pre-step', payload, async () => ({ kind: 'enter', messages }))
  assert.equal(afterCommit.messages.length, 1, 'committed confirmation deduplicates the explicit capture')
})

test('ordinary messages do not get captured and the feature can be disabled', { skip }, async () => {
  for (const scenario of [
    { config: {}, text: '你可以记住这条信息，不过先回答另一个问题' },
    { config: {}, text: '不要记住：这是临时的' },
    { config: {}, text: '以后再说' },
    { config: { autoCaptureExplicit: false }, text: '记住：本仓库用 npm test 运行测试' },
  ]) {
    const host = await activate({ autoRecall: false, ...scenario.config })
    const { agent } = makeAgent()
    const messages = [userMessage(scenario.text, 'capture-negative')]
    const decision = await host.waterfall(
      'agent/pre-step',
      { agent, messages, turn: 1, step: 1, signal: new AbortController().signal },
      async () => ({ kind: 'enter', messages }),
    )
    assert.equal(decision.messages.length, 1)
    const listed = await host.tool('memory_list').execute({}, toolExec(agent))
    assert.equal(listed.total, 0)
  }
})

test('captures natural remember phrasings and durable preferences or decisions', { skip }, async () => {
  for (const scenario of [
    { text: '帮我记一下：发布前先运行测试', content: '发布前先运行测试', kind: 'fact' },
    { text: '以后回答尽量简洁一点', content: '以后回答尽量简洁一点', kind: 'preference' },
    { text: '我们决定用 pnpm 管理依赖', content: '我们决定用 pnpm 管理依赖', kind: 'decision' },
  ]) {
    const host = await activate({ autoRecall: false })
    const { agent } = makeAgent()
    const messages = [userMessage(scenario.text, 'capture-fuzzy')]
    const decision = await host.waterfall(
      'agent/pre-step',
      { agent, messages, turn: 1, step: 1, signal: new AbortController().signal },
      async () => ({ kind: 'enter', messages }),
    )
    assert.equal(decision.messages.length, 2)
    assert.match(decision.messages[1].content[0].text, /已按你的要求保存/u)
    const listed = await host.tool('memory_list').execute({}, toolExec(agent))
    assert.equal(listed.total, 1)
    assert.equal(listed.items[0].kind, scenario.kind)
    assert.ok(listed.items[0].preview.includes(scenario.content))
  }
})

test('explicit capture and automatic recall both apply to the same user step', { skip }, async () => {
  const host = await activate()
  const { agent } = makeAgent()
  await host.tool('memory_remember').execute({
    content: '本仓库用 npm test 运行测试',
    kind: 'fact',
  }, toolExec(agent))

  const messages = [userMessage('记住：本仓库用 npm test 运行测试', 'capture-and-recall')]
  const decision = await host.waterfall(
    'agent/pre-step',
    { agent, messages, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: 'enter', messages }),
  )
  assert.equal(decision.messages.length, 3)
  const recall = decision.messages[1]
  assert.equal(recall.source.kind, 'dshmem')
  assert.notEqual(recall.source.view, undefined, 'the automatic recall snapshot keeps its view')
  assert.match(recall.content[0].text, /记忆参考/u)
  const confirmation = decision.messages[2]
  assert.equal(confirmation.source.kind, 'dshmem')
  assert.equal(confirmation.source.view, undefined)
  assert.match(confirmation.content[0].text, /已按你的要求保存/u)

  const listed = await host.tool('memory_list').execute({}, toolExec(agent))
  assert.equal(listed.total, 1)
})

test('read-only failures are reported to the model without blocking the turn', { skip }, async () => {
  const host = await activate({ autoRecall: false, readOnly: true })
  const { agent } = makeAgent()
  const messages = [userMessage('记住：本仓库用 npm test 运行测试', 'capture-readonly')]
  const decision = await host.waterfall(
    'agent/pre-step',
    { agent, messages, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: 'enter', messages }),
  )
  assert.equal(decision.kind, 'enter')
  assert.equal(decision.messages.length, 2)
  assert.match(decision.messages[1].content[0].text, /未能自动保存/u)
  assert.ok(host.logs.some(([level, message]) => level === 'warn' && message.includes('explicit memory capture failed')))
})
