import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeService, identity } from './helpers/core.mjs'

test('recall expands nearby records from the same source session', async () => {
  const { service } = await makeService({ config: { sessionWindow: 1, toolTopK: 1, toolTokens: 500 } })
  const source = { sessionId: 'old-session', eventSeq: 10 }
  await service.remember(identity({ eventSeq: 10 }), {
    content: '任务目标是修复登录回调。', kind: 'fact', source: 'agent-tool', sessionId: source.sessionId,
  })
  await service.remember(identity({ eventSeq: 11 }), {
    content: '登录回调的已完成部分是增加状态校验。', kind: 'fact', source: 'agent-tool', sessionId: source.sessionId,
  })
  await service.remember(identity({ eventSeq: 12 }), {
    content: '登录回调的下一步是运行宿主测试。', kind: 'fact', source: 'agent-tool', sessionId: source.sessionId,
  })
  const result = await service.recall(identity(), {
    query: '登录回调', topK: 1, maxTokens: 500, sessionWindow: 1, mode: 'tool', minScore: 0.01,
  })
  assert.ok(result.hits.length >= 2)
  assert.ok(result.view.diagnostics.some(item => item.code === 'session-window-expanded'))
  await service.close()
})
