/**
 * Contract test for the hand-authored browser half: it must parse, expose the
 * cordis plugin shape, register the bundle/row configuration slots the Plugins
 * page looks up, and render every budget knob the host schema accepts.
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

/** Load the bundle and return the descriptor it registers with the shell. */
async function loadDescriptor() {
  let descriptor
  globalThis.window = { __ModuleLoader__: { load: value => { descriptor = value } } }
  try {
    await import(`../client/client.js?cache=${Date.now()}`)
  } finally {
    delete globalThis.window
  }
  assert.ok(descriptor !== undefined, 'the bundle calls window.__ModuleLoader__.load')
  return descriptor
}

/** Build the module with a minimal React mock and a ready configuration form. */
function buildModule(descriptor, overrides = {}) {
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
    useState: () => [null, () => {}],
    useEffect: () => {},
    useCallback: fn => fn,
    useMemo: fn => fn(),
    useRef: value => ({ current: value }),
    ...overrides,
  }
  return descriptor.factory(name => {
    if (name === 'react') return react
    throw new Error(`unexpected require: ${name}`)
  })
}

/** Depth-first walk over a React-element tree built by the mock. */
function walk(node, visit) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit)
    return
  }
  visit(node)
  if (typeof node.type === 'function') {
    walk(node.type({ ...node.props, children: node.children }), visit)
    return
  }
  walk(node.children, visit)
}

/** Flatten every string child in a mock element tree. */
function textOfTree(node) {
  const texts = []
  walk(node, child => {
    for (const value of child.children) {
      if (typeof value === 'string') texts.push(value)
    }
  })
  return texts.join(' ')
}

test('the client bundle registers the configuration slots', async () => {
  const descriptor = await loadDescriptor()
  // DSH 0.3.0's client module loader identifies the bundle by package name.
  assert.equal(descriptor.id, packageJson.name)
  assert.equal(descriptor.id, 'dsh-engram')

  const exports = buildModule(descriptor)
  assert.equal(typeof exports.apply, 'function')
  assert.deepEqual(exports.inject, ['slots', 'locale', 'configForms'])

  const registered = []
  const ctx = {
    effect: run => { run() },
    locale: { register: () => {}, bind: () => key => key },
    configForms: {
      get: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'loading' }), mutate: async () => true }),
      describe: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'idle', view: undefined }) }),
    },
    slots: {
      inject: (_name, run) => run(),
      register: (options, component) => { registered.push({ ...options, component }); return () => {} },
    },
  }
  exports.apply(ctx)
  assert.deepEqual(registered.map(entry => ({ name: entry.name, key: entry.key, id: entry.id })), [
    { name: 'plugins.bundle.config', key: 'dsh-engram', id: undefined },
    { name: 'plugins.bundle.config', key: 'dshmem', id: undefined },
    { name: 'plugins.row.config', key: 'dsh-engram#dshmem', id: undefined },
    { name: 'plugins.row.config', key: 'dshmem#dshmem', id: undefined },
    { name: 'conversation.chat.turnTail', key: undefined, id: 'dshmem-turn-view' },
    { name: 'sidebar.panellist', key: undefined, id: 'engram' },
    { name: 'main', key: 'engram', id: undefined },
  ])
  const sidebar = registered.find(entry => entry.name === 'sidebar.panellist')
  const main = registered.find(entry => entry.name === 'main')
  assert.equal(typeof sidebar.component, 'function')
  assert.equal(sidebar.label(), 'panelLabel')
  assert.equal(typeof main.component, 'function')
  assert.equal(registered.find(entry => entry.name === 'conversation.chat.turnTail').locale, 'dshmem')
})

test('the turn tail renders the injected memory view and stays quiet without one', async () => {
  const descriptor = await loadDescriptor()
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
    useState: () => [null, () => {}],
    useEffect: () => {},
    useCallback: fn => fn,
  }
  const exports = descriptor.factory(name => {
    if (name === 'react') return react
    throw new Error(`unexpected require: ${name}`)
  })
  let tail
  const ctx = {
    effect: run => { run() },
    locale: { register: () => {}, bind: () => key => key },
    configForms: {
      get: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'loading' }), mutate: async () => true }),
      describe: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'idle', view: undefined }) }),
    },
    slots: {
      inject: (_name, run) => run(),
      register: (options, component) => { if (options.name === 'conversation.chat.turnTail') tail = component; return () => {} },
    },
  }
  exports.apply(ctx)
  assert.equal(typeof tail, 'function')

  const view = {
    id: 'view:abc123abc123',
    limit: 512,
    used: 233,
    layers: [{ name: 'recall', records: 3 }],
    diagnostics: ['budget-stubbed'],
    stubbed: 1,
  }
  const collect = node => {
    const texts = []
    walk(node, child => {
      for (const value of child.children) if (typeof value === 'string') texts.push(value)
    })
    return texts.join(' ')
  }
  const direct = collect(tail({ view }))
  assert.match(direct, /233\/512/u)
  assert.match(direct, /budget-stubbed/u)

  // The same envelope read from a session-event list (the modern shape).
  const fromEvents = collect(tail({ session: { events: [{ type: 'user/message', data: { source: { kind: 'dshmem', view } } }] } }))
  assert.match(fromEvents, /233\/512/u)

  // A clean view has no warning suffix; no view at all renders nothing.
  const clean = collect(tail({ view: { ...view, diagnostics: [], stubbed: 0 } }))
  assert.doesNotMatch(clean, /diagnostics/u)
  assert.equal(tail({ session: {} }), null)

  // DSH 0.3.0: the owner passes the Turn location and the Chat selector hook.
  // The view lives on the injected snapshot's Chat context node.
  const contextNode = { kind: 'context', data: { source: { kind: 'dshmem', form: 'snapshot', view } } }
  const chatSnapshot = {
    locations: { getTurn: turn => (turn === 2 ? ['user-1', 'context-1'] : []) },
    nodes: {
      get: key => (key === 'context-1' ? contextNode : { kind: 'user', data: { source: { kind: 'user' } } }),
    },
    legacy: { nodes: [] },
  }
  const fromChat = collect(tail({
    turn: { turn: 2, steps: [] },
    seq: 20,
    useChat: selector => selector(chatSnapshot),
  }))
  assert.match(fromChat, /233\/512/u)
  assert.match(fromChat, /budget-stubbed/u)

  // A snapshot whose Turn index is not loaded yet still resolves the latest
  // injected context node at or before the closing seq.
  const legacySnapshot = {
    locations: { getTurn: () => [] },
    nodes: { get: () => undefined },
    legacy: {
      nodes: [
        { kind: 'context', seq: 4, source: { kind: 'dshmem', view } },
        { kind: 'context', seq: 30, source: { kind: 'dshmem', view: { ...view, used: 400, limit: 512 } } },
      ],
    },
  }
  const fromLegacy = collect(tail({ turn: 3, seq: 20, useChat: selector => selector(legacySnapshot) }))
  assert.match(fromLegacy, /233\/512/u)
  assert.doesNotMatch(fromLegacy, /400\/512/u)

  const emptyChat = tail({
    turn: 2,
    seq: 20,
    useChat: selector => selector({ locations: { getTurn: () => [] }, nodes: { get: () => undefined }, legacy: { nodes: [] } }),
  })
  assert.equal(collect(emptyChat), '', 'a turn without an injected view renders nothing')
})

test('the settings card renders every budget knob the host accepts', async () => {
  const descriptor = await loadDescriptor()
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
    useState: () => [null, () => {}],
    useEffect: () => {},
    useCallback: fn => fn,
  }
  const exports = descriptor.factory(name => {
    if (name === 'react') return react
    throw new Error(`unexpected require: ${name}`)
  })
  const value = {
    profileTokens: 128,
    autoCaptureExplicit: true,
    persistSessionMemories: false,
    firstHitChars: 900,
    firstHitRatio: 1,
    stubChars: 40,
    discloseTruncation: true,
    scoreDecay: 0,
    tokenCalibration: 1,
    vector: {},
  }
  let card
  const ctx = {
    effect: run => { run() },
    locale: { register: () => {}, bind: () => key => key },
    configForms: {
      get: () => ({
        subscribe: () => () => {},
        getSnapshot: () => ({ status: 'ready', value, revision: 1, writable: true }),
        mutate: async () => true,
      }),
      describe: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'idle', view: undefined }) }),
    },
    slots: {
      inject: (_name, run) => run(),
      register: (options, component) => { if (options.name === 'plugins.bundle.config') card = component; return () => {} },
    },
  }
  exports.apply(ctx)
  assert.equal(typeof card, 'function')

  const ids = []
  const labels = []
  walk(card({ view: 'page' }), node => {
    if (node.type === 'input' && typeof node.props.id === 'string') ids.push(node.props.id)
    if (node.type === 'label') labels.push(...node.children.flat(2).filter(child => typeof child === 'string'))
  })
  for (const knob of ['firstHitChars', 'firstHitRatio', 'stubChars', 'discloseTruncation', 'scoreDecay', 'tokenCalibration']) {
    assert.ok(ids.includes(`dshmem-${knob}`), `the card renders ${knob}`)
  }
  assert.ok(ids.includes('dshmem-profileTokens'), 'the stable-layer budget is still editable')
  assert.ok(ids.includes('dshmem-autoCaptureExplicit'), 'the explicit capture switch is editable')
  assert.ok(ids.includes('dshmem-persistSessionMemories'), 'the session persistence switch is editable')
  assert.ok(ids.includes('dshmem-sessionWindow'), 'the session window size is editable')
  assert.ok(labels.includes('tokenCalibration'), 'labels go through the locale service')

  // DSH 0.3.0's slot owner supplies ConfigPageForm; the card must read it
  // instead of the plugin-owned form when present.
  let ownerMutateCalls = 0
  const ownerIds = []
  walk(card({
    view: 'page',
    form: {
      state: { status: 'ready', value, revision: 7, writable: true },
      mutate: async () => { ownerMutateCalls += 1; return true },
    },
  }), node => {
    if (node.type === 'input' && typeof node.props.id === 'string') ownerIds.push(node.props.id)
  })
  for (const knob of ['firstHitChars', 'profileTokens']) {
    assert.ok(ownerIds.includes(`dshmem-${knob}`), `the owner form renders ${knob}`)
  }
  assert.equal(ownerMutateCalls, 0, 'rendering does not write')
  assert.equal(card({ view: 'summary' }), 'intro')
})

test('the turn tail card expands layers, diagnostics, and parsed records', async () => {
  const descriptor = await loadDescriptor()
  const exports = buildModule(descriptor, { useState: () => [true, () => {}] })
  let tail
  const ctx = {
    effect: run => { run() },
    locale: { register: () => {}, bind: () => key => key },
    configForms: {
      get: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'loading' }), mutate: async () => true }),
      describe: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'idle', view: undefined }) }),
    },
    slots: {
      inject: (_name, run) => run(),
      register: (options, component) => { if (options.name === 'conversation.chat.turnTail') tail = component; return () => {} },
    },
  }
  exports.apply(ctx)

  const view = {
    id: 'view:abc123abc123',
    limit: 512,
    used: 233,
    estimator: 'heuristic-cjk-v1',
    layers: [{ name: 'profile', records: 1 }, { name: 'recall', records: 2 }],
    diagnostics: ['budget-stubbed', 'session-window-expanded'],
    dropped: 1,
    stubbed: 1,
  }
  const block = '【记忆参考】\n'
    + '[project · decision · m0k3x9q2ab@1] 本仓库用 npm test 运行测试\n'
    + '[global · preference · m1abc@2 · 2026-12-17] 回答尽量简洁\n'
    + '（另有 1 条相关记忆未展示，可用 memory_recall 按需读取）'
  const snapshot = {
    locations: { getTurn: turn => (turn === 2 ? ['context-1'] : []) },
    nodes: {
      get: key => (key === 'context-1'
        ? { kind: 'context', data: { content: [{ type: 'text', text: block }], source: { kind: 'dshmem', form: 'snapshot', view } } }
        : undefined),
    },
    legacy: { nodes: [] },
  }
  const rendered = tail({ turn: { turn: 2 }, seq: 20, useChat: selector => selector(snapshot) })
  const text = textOfTree(rendered)
  assert.match(text, /233\/512/u)
  assert.match(text, /diagBudgetStubbed/u)
  assert.match(text, /diagSessionWindowExpanded/u)
  assert.match(text, /layerProfile/u)
  assert.match(text, /m0k3x9q2ab@1/u)
  assert.match(text, /本仓库用 npm test 运行测试/u)
  assert.match(text, /m1abc@2/u)
  assert.match(text, /回答尽量简洁/u)
  assert.match(text, /2026-12-17/u)
  const bare = textOfTree(tail({ view }))
  assert.match(bare, /viewNoRecordBodies/u, 'missing record text is explained')
})

test('the memory page renders stats and records, and explains an unreachable store', async () => {
  const descriptor = await loadDescriptor()
  const exports = buildModule(descriptor, {
    useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
  })
  const registered = []
  const ctx = {
    effect: run => { run() },
    locale: { register: () => {}, bind: () => key => key },
    configForms: {
      get: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'loading' }), mutate: async () => true }),
      describe: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'idle', view: undefined }) }),
    },
    slots: {
      inject: (_name, run) => run(),
      register: (options, component) => { registered.push({ ...options, component }); return () => {} },
    },
  }
  exports.apply(ctx)
  const sidebar = registered.find(entry => entry.name === 'sidebar.panellist')
  const main = registered.find(entry => entry.name === 'main')
  assert.equal(typeof sidebar.component, 'function')
  assert.equal(typeof main.component, 'function')
  const icon = sidebar.component({ size: 18, active: true })
  walk(icon, node => {
    if (node.type === 'svg') assert.equal(node.props.width, 18)
  })

  const snapshot = {
    generatedAt: '2026-12-17T12:00:00.000Z',
    totals: { live: 2, invalidated: 1, expired: 0, partitions: 2 },
    byScope: { session: 0, project: 1, global: 1 },
    byKind: { fact: 1, decision: 1, preference: 0, lesson: 0, scratch: 0 },
    matched: 2,
    offset: 0,
    limit: 40,
    hasMore: false,
    writable: true,
    allowGlobal: true,
    partitions: [
      { scope: 'project', scopeId: 'c:\\repo', live: 1, total: 1 },
      { scope: 'global', scopeId: 'global', live: 1, total: 1 },
    ],
    items: [
      {
        id: 'm0k3x9q2ab', rev: 2, scope: 'project', kind: 'decision', importance: 4,
        tags: ['test'], content: '本仓库用 npm test 运行测试', source: 'agent-tool', status: 'live',
        createdAt: '2026-12-17T10:00:00.000Z', updatedAt: '2026-12-17T10:00:00.000Z',
      },
      {
        id: 'm1abc2def3g', rev: 1, scope: 'global', kind: 'preference', importance: 5,
        tags: [], content: '回答尽量简洁', source: 'user', status: 'invalidated',
        createdAt: '2026-12-16T10:00:00.000Z', updatedAt: '2026-12-16T10:00:00.000Z',
        invalidReason: '已被新偏好替代',
      },
    ],
  }
  const out = textOfTree(main.component({ t: key => key, initialSnapshot: snapshot }))
  assert.match(out, /panelTitle/u)
  assert.match(out, /statsLive/u)
  assert.match(out, /本仓库用 npm test 运行测试/u)
  assert.match(out, /m1abc2def3g@1/u)
  assert.match(out, /statusInvalidated/u)
  assert.match(out, /recordInvalidReason/u)
  assert.match(out, /#test/u)
  assert.match(out, /panelOverview/u)
  assert.match(out, /panelEditableNote/u)
  assert.match(out, /panelNew/u)
  for (const action of ['panelEdit', 'panelInvalidate', 'panelDelete']) {
    assert.match(out, new RegExp(action, 'u'))
  }
  const countButtons = (tree, label) => {
    let count = 0
    walk(tree, node => {
      if (node.type === 'button' && node.children.some(child => child === label)) count += 1
    })
    return count
  }
  const pageTree = main.component({ t: key => key, initialSnapshot: snapshot })
  assert.equal(countButtons(pageTree, 'panelEdit'), 1, 'only the live record offers edit actions')
  const readonlyTree = main.component({ t: key => key, initialSnapshot: { ...snapshot, writable: false } })
  assert.match(textOfTree(readonlyTree), /panelReadOnlyNote/u)
  assert.equal(countButtons(readonlyTree, 'panelEdit'), 0, 'read-only configuration hides record actions')

  const empty = textOfTree(main.component({
    t: key => key,
    initialSnapshot: { ...snapshot, items: [], matched: 0 },
  }))
  assert.match(empty, /panelEmptyNone/u)
  assert.match(empty, /panelEmptyHint/u)

  const waiting = textOfTree(main.component({ t: key => key }))
  assert.match(waiting, /panelLoading/u)

  // The live page reads its connection optionally through ctx.get and calls
  // the authenticated read-only channel with the current filters.
  const calls = []
  let settle
  const connection = {
    rpc: {
      call(...args) {
        calls.push(args)
        return new Promise(resolve => { settle = resolve })
      },
    },
  }
  const registeredWithConnection = []
  const exports2 = buildModule(descriptor, {
    useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect: run => { run() },
  })
  exports2.apply({
    ...ctx,
    get: name => (name === 'connection' ? connection : undefined),
    slots: {
      inject: (_name, run) => run(),
      register: (options, component) => { registeredWithConnection.push({ ...options, component }); return () => {} },
    },
  })
  const liveMain = registeredWithConnection.find(entry => entry.name === 'main')
  const loadingTree = liveMain.component({ t: key => key })
  assert.match(textOfTree(loadingTree), /panelLoading/u)
  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], '/dsh-engram-memory')
  assert.equal(calls[0][1], 'list')
  assert.deepEqual(calls[0][2], { includeInvalidated: false, limit: 40, offset: 0 })
  settle({ ok: true, value: snapshot })
  await Promise.resolve()
})

/** Minimal stateful hooks runtime for driving the memory page in tests. */
function createHookRuntime() {
  const states = []
  const refs = []
  const effectStates = []
  let cursor = 0
  let pendingEffects = []
  let dirty = false
  const hooks = {
    useState(initial) {
      const index = cursor++
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial
      return [states[index], next => {
        const value = typeof next === 'function' ? next(states[index]) : next
        if (!Object.is(value, states[index])) {
          states[index] = value
          dirty = true
        }
      }]
    },
    useRef(initial) {
      const index = cursor++
      if (!(index in refs)) refs[index] = { current: initial }
      return refs[index]
    },
    useEffect(fn, deps) {
      pendingEffects.push({ index: cursor++, fn, deps })
    },
  }

  function runEffects() {
    for (const { index, fn, deps } of pendingEffects) {
      const previous = effectStates[index]
      const unchanged = previous !== undefined && deps !== undefined && previous.deps !== undefined
        && deps.length === previous.deps.length
        && deps.every((value, position) => Object.is(value, previous.deps[position]))
      if (unchanged) continue
      if (previous !== undefined && typeof previous.cleanup === 'function') previous.cleanup()
      const state = { deps, cleanup: undefined }
      effectStates[index] = state
      const cleanup = fn()
      if (typeof cleanup === 'function') state.cleanup = cleanup
    }
  }

  function render(component) {
    let guard = 0
    let tree
    do {
      dirty = false
      cursor = 0
      pendingEffects = []
      tree = component()
      runEffects()
      guard += 1
      if (guard > 20) throw new Error('stateful test render did not settle')
    } while (dirty)
    return tree
  }

  function unmount() {
    for (const state of effectStates) {
      if (state !== undefined && typeof state.cleanup === 'function') state.cleanup()
    }
  }

  return { hooks, render, unmount }
}

/** Collect every mock element node without invoking function components. */
function nodesOf(tree) {
  const nodes = []
  const visit = value => {
    if (value === null || value === undefined || typeof value !== 'object') return
    if (Array.isArray(value)) {
      for (const item of value) visit(item)
      return
    }
    nodes.push(value)
    visit(value.children)
  }
  visit(tree)
  return nodes
}

function textOfNodes(tree) {
  const texts = []
  for (const node of nodesOf(tree)) {
    for (const child of node.children ?? []) {
      if (typeof child === 'string') texts.push(child)
    }
  }
  return texts.join(' ')
}

function buttonByLabel(tree, label) {
  return nodesOf(tree).find(node => node.type === 'button'
    && Array.isArray(node.children) && node.children.some(child => child === label))
}

test('the memory page creates, edits, revokes, and deletes through the host RPC', async () => {
  const descriptor = await loadDescriptor()
  const runtime = createHookRuntime()
  const exports = buildModule(descriptor, runtime.hooks)
  const snapshot = {
    generatedAt: '2026-12-17T12:00:00.000Z',
    totals: { live: 1, invalidated: 0, expired: 0, partitions: 1 },
    byScope: { session: 0, project: 1, global: 0 },
    byKind: { fact: 0, decision: 1, preference: 0, lesson: 0, scratch: 0 },
    matched: 1,
    offset: 0,
    limit: 40,
    hasMore: false,
    writable: true,
    allowGlobal: true,
    partitions: [
      { scope: 'project', scopeId: 'c:\\repo', live: 1, total: 1 },
      { scope: 'global', scopeId: 'global', live: 0, total: 0 },
    ],
    items: [
      {
        id: 'm0k3x9q2ab', rev: 2, scope: 'project', kind: 'decision', importance: 4,
        tags: ['test'], content: '本仓库用 npm test 运行测试', source: 'agent-tool', status: 'live',
        createdAt: '2026-12-17T10:00:00.000Z', updatedAt: '2026-12-17T10:00:00.000Z',
      },
    ],
  }
  const calls = []
  const connection = {
    rpc: {
      async call(channel, endpoint, payload) {
        calls.push({ channel, endpoint, payload })
        if (endpoint === 'list') return { ok: true, value: snapshot }
        if (endpoint === 'create') {
          return { ok: true, value: { status: 'created', id: 'new0abc1234', rev: 1, scope: 'global', warnings: [] } }
        }
        if (endpoint === 'update') {
          return {
            ok: true,
            value: { id: payload.memoryId, rev: payload.expectedRev + 1, scope: 'project', updatedAt: '2026-12-17T13:00:00.000Z' },
          }
        }
        if (endpoint === 'forget') {
          return { ok: true, value: { status: payload.mode === 'invalidate' ? 'invalidated' : 'deleted', id: payload.memoryId } }
        }
        return { ok: false, error: { code: 'NOT_FOUND', message: 'unknown endpoint', details: {} } }
      },
    },
  }
  const registered = []
  const ctx = {
    effect: run => { run() },
    locale: { register: () => {}, bind: () => key => key },
    configForms: {
      get: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'loading' }), mutate: async () => true }),
      describe: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'idle', view: undefined }) }),
    },
    get: name => (name === 'connection' ? connection : undefined),
    slots: {
      inject: (_name, run) => run(),
      register: (options, component) => { registered.push({ ...options, component }); return () => {} },
    },
  }
  exports.apply(ctx)
  const main = registered.find(entry => entry.name === 'main')
  const wrapper = main.component({ t: key => key })
  const component = () => wrapper.type(wrapper.props)
  const settle = async () => {
    let tree
    for (let round = 0; round < 4; round += 1) {
      for (let index = 0; index < 10; index += 1) await Promise.resolve()
      tree = runtime.render(component)
    }
    return tree
  }

  let tree = await settle()
  assert.equal(calls[0].endpoint, 'list')
  assert.match(textOfNodes(tree), /本仓库用 npm test 运行测试/u)

  // Create: open form, fill fields, submit.
  buttonByLabel(tree, 'panelNew').props.onClick()
  tree = runtime.render(component)
  assert.match(textOfNodes(tree), /panelNewTitle/u)
  nodesOf(tree).find(node => node.type === 'textarea' && node.props.id === 'engram-new-content')
    .props.onChange({ target: { value: '页面新建记忆' } })
  nodesOf(tree).find(node => node.type === 'select' && node.props.id === 'engram-new-kind')
    .props.onChange({ target: { value: 'decision' } })
  nodesOf(tree).find(node => node.type === 'select' && node.props.id === 'engram-new-importance')
    .props.onChange({ target: { value: '4' } })
  nodesOf(tree).find(node => node.type === 'input' && node.props.id === 'engram-new-tags')
    .props.onChange({ target: { value: 'new, page' } })
  tree = runtime.render(component)
  nodesOf(tree).find(node => node.type === 'form' && node.props.className === 'engram-page-editor')
    .props.onSubmit({ preventDefault() {} })
  tree = await settle()
  assert.deepEqual(calls.find(call => call.endpoint === 'create').payload, {
    content: '页面新建记忆', kind: 'decision', importance: 4, tags: ['new', 'page'], scope: 'global',
  })
  assert.match(textOfNodes(tree), /panelCreated/u)
  assert.match(textOfNodes(tree), /new0abc1234@1/u)

  // Edit: change content, importance, and tags with the revision read.
  buttonByLabel(tree, 'panelEdit').props.onClick()
  tree = runtime.render(component)
  assert.match(textOfNodes(tree), /panelEditTitle/u)
  nodesOf(tree).find(node => node.type === 'textarea' && String(node.props.id).startsWith('engram-edit-content-'))
    .props.onChange({ target: { value: '页面更新记录' } })
  nodesOf(tree).find(node => node.type === 'select' && String(node.props.id).startsWith('engram-edit-importance-'))
    .props.onChange({ target: { value: '5' } })
  nodesOf(tree).find(node => node.type === 'input' && String(node.props.id).startsWith('engram-edit-tags-'))
    .props.onChange({ target: { value: 'a, b' } })
  tree = runtime.render(component)
  nodesOf(tree).find(node => node.type === 'form' && node.props.className === 'engram-page-editor')
    .props.onSubmit({ preventDefault() {} })
  tree = await settle()
  assert.deepEqual(calls.find(call => call.endpoint === 'update').payload, {
    memoryId: 'm0k3x9q2ab', expectedRev: 2, content: '页面更新记录', importance: 5, tags: ['a', 'b'],
  })
  assert.match(textOfNodes(tree), /panelUpdated/u)

  // Revoke with an optional reason.
  buttonByLabel(tree, 'panelInvalidate').props.onClick()
  tree = runtime.render(component)
  assert.match(textOfNodes(tree), /panelConfirmInvalidate/u)
  nodesOf(tree).find(node => node.type === 'input' && node.props['aria-label'] === 'panelReasonPlaceholder')
    .props.onChange({ target: { value: '测试作废' } })
  tree = runtime.render(component)
  const revokeForm = nodesOf(tree).find(node => node.type === 'form' && node.props['aria-label'] === 'panelInvalidate')
  assert.ok(revokeForm, 'the revoke confirmation is a form so Enter in the reason field confirms')
  revokeForm.props.onSubmit({ preventDefault() {} })
  tree = await settle()
  assert.deepEqual(calls.filter(call => call.endpoint === 'forget').at(-1).payload, {
    memoryId: 'm0k3x9q2ab', expectedRev: 2, mode: 'invalidate', reason: '测试作废',
  })
  assert.match(textOfNodes(tree), /panelInvalidatedNotice/u)

  // Delete permanently.
  buttonByLabel(tree, 'panelDelete').props.onClick()
  tree = runtime.render(component)
  assert.match(textOfNodes(tree), /panelConfirmDelete/u)
  const deleteForm = nodesOf(tree).find(node => node.type === 'form' && node.props['aria-label'] === 'panelDelete')
  assert.ok(deleteForm)
  deleteForm.props.onSubmit({ preventDefault() {} })
  tree = await settle()
  assert.deepEqual(calls.filter(call => call.endpoint === 'forget').at(-1).payload, {
    memoryId: 'm0k3x9q2ab', expectedRev: 2, mode: 'delete',
  })
  assert.match(textOfNodes(tree), /panelDeleted/u)
  runtime.unmount()
})
