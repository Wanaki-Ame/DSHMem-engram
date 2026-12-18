import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseExplicitCapture } from '../dist/host/capture.js'
import { CAPTURE_GUIDANCE, CAPTURE_GUIDANCE_SECTION, registerCaptureGuidance } from '../dist/host/capture-guidance.js'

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

test('captures fuzzy Chinese remember phrasings and durable preference/decision statements', () => {
  assert.deepEqual(parseExplicitCapture('帮我记一下：周五发布前跑回归'), {
    content: '周五发布前跑回归',
    kind: 'fact',
  })
  assert.deepEqual(parseExplicitCapture('对了，麻烦记录一下 决定：发布前先打 tag'), {
    content: '发布前先打 tag',
    kind: 'decision',
  })
  assert.deepEqual(parseExplicitCapture('别忘了：我们决定用 pnpm 管理依赖'), {
    content: '我们决定用 pnpm 管理依赖',
    kind: 'decision',
  })
  assert.deepEqual(parseExplicitCapture('记得提交前先运行测试'), {
    content: '提交前先运行测试',
    kind: 'fact',
  })
  assert.deepEqual(parseExplicitCapture('以后回答尽量简洁一点'), {
    content: '以后回答尽量简洁一点',
    kind: 'preference',
  })
  assert.deepEqual(parseExplicitCapture('从现在开始所有回复都用中文'), {
    content: '从现在开始所有回复都用中文',
    kind: 'preference',
  })
  assert.deepEqual(parseExplicitCapture('我们决定用 pnpm 管理依赖'), {
    content: '我们决定用 pnpm 管理依赖',
    kind: 'decision',
  })
  assert.deepEqual(parseExplicitCapture('以后回答尽量简洁。另外帮我看看这个 bug'), {
    content: '以后回答尽量简洁',
    kind: 'preference',
  })
})

test('captures fuzzy English remember phrasings and durable preference/decision statements', () => {
  assert.deepEqual(parseExplicitCapture("Don't forget: deployment is on Fridays"), {
    content: 'deployment is on Fridays',
    kind: 'fact',
  })
  assert.deepEqual(parseExplicitCapture('Keep in mind that tests run with npm test'), {
    content: 'tests run with npm test',
    kind: 'fact',
  })
  assert.deepEqual(parseExplicitCapture('remember that this project uses pnpm'), {
    content: 'this project uses pnpm',
    kind: 'fact',
  })
  assert.deepEqual(parseExplicitCapture('From now on, answer briefly'), {
    content: 'From now on, answer briefly',
    kind: 'preference',
  })
  assert.deepEqual(parseExplicitCapture('We decided to use pnpm'), {
    content: 'We decided to use pnpm',
    kind: 'decision',
  })
})

test('does not capture questions, refusals, or vague future plans', () => {
  assert.equal(parseExplicitCapture('你记得我们上次说的吗'), undefined)
  assert.equal(parseExplicitCapture('以后都用中文吗？'), undefined)
  assert.equal(parseExplicitCapture('不要记住：这是临时的'), undefined)
  assert.equal(parseExplicitCapture('别记这个'), undefined)
  assert.equal(parseExplicitCapture('forget this'), undefined)
  assert.equal(parseExplicitCapture('以后再说'), undefined)
  assert.equal(parseExplicitCapture('以后我们实现支付功能'), undefined)
  assert.equal(parseExplicitCapture('From now on we might revisit this'), undefined)
  assert.equal(parseExplicitCapture('We decided'), undefined)
})

test('registers Mnemon-style capture guidance only while direct capture is enabled', () => {
  const sections = []
  const effectCleanups = []
  let removed = false
  const prompt = {
    section(section) {
      sections.push(section)
      return () => { removed = true }
    },
    getSectionOrder: name => (name === 'TOOLS_SDK' ? 5000 : 0),
  }
  const scope = {
    get: name => (name === 'systemPrompt' ? prompt : undefined),
    effect: run => { effectCleanups.push(run()) },
  }
  let injected
  const ctx = {
    inject(dependencies, callback) {
      injected = dependencies
      callback(scope)
    },
  }
  registerCaptureGuidance(ctx, { autoCaptureExplicit: true })
  assert.deepEqual(injected, ['systemPrompt'])
  assert.equal(sections.length, 1)
  assert.equal(sections[0].name, CAPTURE_GUIDANCE_SECTION)
  assert.equal(sections[0].order, 5000)
  assert.equal(sections[0].text, CAPTURE_GUIDANCE)
  assert.match(CAPTURE_GUIDANCE, /memory_remember/u)
  assert.match(CAPTURE_GUIDANCE, /at most one/u)
  assert.match(CAPTURE_GUIDANCE, /not to remember/u)
  assert.equal(effectCleanups.length, 1)
  effectCleanups[0]()
  assert.equal(removed, true)

  registerCaptureGuidance({ inject: () => { throw new Error('should not inject') } }, { autoCaptureExplicit: false })
  const noPrompt = { get: () => undefined, effect: () => { throw new Error('should not register') } }
  registerCaptureGuidance({ inject: (_deps, callback) => callback(noPrompt) }, { autoCaptureExplicit: true })
})
