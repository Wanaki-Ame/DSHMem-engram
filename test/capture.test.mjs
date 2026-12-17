import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseExplicitCapture } from '../dist/host/capture.js'

test('captures explicit Chinese remember commands and kind labels', () => {
  assert.deepEqual(parseExplicitCapture('记住：本项目使用 npm test 运行测试'), {
    content: '本项目使用 npm test 运行测试',
    kind: 'fact',
  })
  assert.deepEqual(parseExplicitCapture('请帮我记下来 偏好：回答尽量简洁'), {
    content: '回答尽量简洁',
    kind: 'preference',
  })
})

test('captures explicit English commands and labels', () => {
  assert.deepEqual(parseExplicitCapture('Remember: this project uses npm test'), {
    content: 'this project uses npm test',
    kind: 'fact',
  })
  assert.deepEqual(parseExplicitCapture('Please remember: lesson: verify generated files before release'), {
    content: 'verify generated files before release',
    kind: 'lesson',
  })
})

test('does not capture ordinary conversation or undersized notes', () => {
  assert.equal(parseExplicitCapture('Please remember to check this later'), undefined)
  assert.equal(parseExplicitCapture('我想让你记住，但先回答另一个问题'), undefined)
  assert.equal(parseExplicitCapture('记住：好'), undefined)
})
