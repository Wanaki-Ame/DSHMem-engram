import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { resolveMcpOptions, McpUsageError } from '../dist/mcp/options.js'
import { createEngramMcpRuntime } from '../dist/mcp/runtime.js'
import { LATEST_PROTOCOL_VERSION } from '../dist/mcp/server.js'
import { tempDir } from './helpers/core.mjs'

const CLI = fileURLToPath(new URL('../dist/mcp/cli.js', import.meta.url))
const REPO = fileURLToPath(new URL('..', import.meta.url))
const TOOL_NAMES = [
  'memory_remember',
  'memory_recall',
  'memory_update',
  'memory_forget',
  'memory_list',
  'memory_checkpoint_save',
  'memory_checkpoint_resume',
  'memory_feedback',
]

function request(id, method, params) {
  return { jsonrpc: '2.0', id, method, ...params === undefined ? {} : { params } }
}

async function callTool(runtime, id, name, args, signal) {
  const response = await runtime.server.handleMessage(request(id, 'tools/call', { name, arguments: args }), signal)
  assert.equal(response?.error, undefined, `tool ${name} should not be a JSON-RPC error`)
  return response.result
}

function textOf(result) {
  return result.content.map(block => block.text).join('\n')
}

function spawnCli(args, env = {}) {
  const child = spawn(process.execPath, [CLI, ...args], {
    cwd: REPO,
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  let stdoutBuffer = ''
  const responses = []
  const rawStdout = []
  const stderr = []
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => {
    stdoutBuffer += chunk
    let newline = stdoutBuffer.indexOf('\n')
    while (newline >= 0) {
      const line = stdoutBuffer.slice(0, newline).replace(/\r$/u, '')
      stdoutBuffer = stdoutBuffer.slice(newline + 1)
      if (line.trim() !== '') {
        rawStdout.push(line)
        responses.push(JSON.parse(line))
      }
      newline = stdoutBuffer.indexOf('\n')
    }
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', chunk => { stderr.push(chunk) })
  const exit = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })))
  return {
    child,
    responses,
    rawStdout,
    stderrText: () => stderr.join(''),
    send(message) {
      child.stdin.write(`${JSON.stringify(message)}\n`)
    },
    async waitFor(id, timeoutMs = 10_000) {
      const started = Date.now()
      while (Date.now() - started < timeoutMs) {
        const found = responses.find(response => response.id === id)
        if (found !== undefined) return found
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      throw new Error(`timed out waiting for response ${id}; stderr=${stderr.join('')}`)
    },
    async close() {
      child.stdin.end()
      const timer = setTimeout(() => child.kill(), 10_000)
      const result = await exit
      clearTimeout(timer)
      return result
    },
    exit,
  }
}

test('MCP protocol negotiates initialize and advertises all memory tools', async () => {
  const runtime = await createEngramMcpRuntime({
    config: { dataRoot: tempDir() },
    cwd: REPO,
    sessionId: 'mcp-protocol-test',
    version: '9.9.9',
    warn: () => {},
  })
  try {
    // A modern client probes server/discover first; method-not-found makes it fall back to initialize.
    const discover = await runtime.server.handleMessage(request('d1', 'server/discover', {}))
    assert.equal(discover.error.code, -32601)

    const initialized = await runtime.server.handleMessage(request('i1', 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: { roots: {} },
      clientInfo: { name: 'test-client', version: '1.0.0' },
    }))
    assert.equal(initialized.result.protocolVersion, '2025-06-18')
    assert.deepEqual(initialized.result.capabilities, { tools: { listChanged: false } })
    assert.equal(initialized.result.serverInfo.name, 'dsh-engram')
    assert.equal(initialized.result.serverInfo.version, '9.9.9')
    assert.match(initialized.result.instructions, /memory_recall/u)
    assert.doesNotMatch(initialized.result.instructions, /mnemon/iu)
    assert.equal(runtime.server.isInitialized(), true)
    assert.deepEqual(runtime.server.getClientInfo(), { name: 'test-client', version: '1.0.0' })

    const ping = await runtime.server.handleMessage(request('p1', 'ping'))
    assert.deepEqual(ping.result, {})
    const listed = await runtime.server.handleMessage(request('l1', 'tools/list', {}))
    assert.deepEqual(listed.result.tools.map(tool => tool.name), TOOL_NAMES)
    for (const tool of listed.result.tools) {
      assert.equal(tool.inputSchema.type, 'object')
      assert.equal(tool.inputSchema.additionalProperties, false)
      assert.equal(typeof tool.description, 'string')
      assert.equal(typeof tool.annotations?.readOnlyHint, 'boolean')
    }
    const rememberTool = listed.result.tools.find(tool => tool.name === 'memory_remember')
    assert.deepEqual(rememberTool.inputSchema.required, ['content', 'kind'])
    assert.deepEqual(Object.keys(rememberTool.inputSchema.properties).sort(), ['content', 'importance', 'kind', 'scope', 'tags', 'ttlSeconds'])

    const unknown = await runtime.server.handleMessage(request('u1', 'resources/list', {}))
    assert.equal(unknown.error.code, -32601)
    const badTool = await runtime.server.handleMessage(request('u2', 'tools/call', { name: 'memory_nope', arguments: {} }))
    assert.equal(badTool.error.code, -32602)
    const parse = await runtime.server.handleLine('{not json')
    assert.equal(parse.error.code, -32700)
    assert.equal(parse.id, null)

    // Unknown requested revisions fall back to the latest supported one.
    const runtime2 = await createEngramMcpRuntime({ config: { dataRoot: tempDir() }, warn: () => {} })
    try {
      const fallback = await runtime2.server.handleMessage(request('i2', 'initialize', {
        protocolVersion: '2099-01-01', capabilities: {}, clientInfo: { name: 'future', version: '1' },
      }))
      assert.equal(fallback.result.protocolVersion, LATEST_PROTOCOL_VERSION)
    } finally {
      await runtime2.close()
    }
  } finally {
    await runtime.close()
  }
})

test('MCP memory tools share behavior and persist records in Markdown storage', async () => {
  const dataRoot = tempDir()
  const first = await createEngramMcpRuntime({
    config: { dataRoot },
    cwd: REPO,
    sessionId: 'mcp-tools-test',
    warn: () => {},
  })
  let recordId
  let viewId
  try {
    const remembered = await callTool(first, 1, 'memory_remember', {
      content: 'MCP 工具测试：部署前先跑 pnpm verify',
      kind: 'decision',
      tags: ['mcp-test'],
      importance: 4,
    })
    const savedText = textOf(remembered)
    const match = /^Saved (m[0-9a-z]+)@1 in project scope\.$/u.exec(savedText)
    assert.ok(match !== null, `unexpected remember text: ${savedText}`)
    recordId = match[1]

    const duplicate = await callTool(first, 2, 'memory_remember', {
      content: 'MCP 工具测试：部署前先跑 pnpm verify', kind: 'decision', tags: ['mcp-test'], importance: 4,
    })
    assert.equal(textOf(duplicate), `Already stored as ${recordId}@1 in project scope.`)

    const recalled = await callTool(first, 3, 'memory_recall', { query: '部署前跑什么', tags: ['mcp-test'] })
    const recallText = textOf(recalled)
    assert.match(recallText, /MCP 工具测试：部署前先跑 pnpm verify/u)
    const viewMatch = /\[(view:[^\s·\]]+) · (\d+)\/(\d+) tokens/u.exec(recallText)
    assert.ok(viewMatch !== null, `recall should report a view id and usage: ${recallText}`)
    viewId = viewMatch[1]

    const feedback = await callTool(first, 4, 'memory_feedback', {
      viewId, rating: 'helpful', memoryIds: [recordId],
    })
    assert.equal(textOf(feedback), `Feedback recorded for ${viewId}.`)

    const listed = await callTool(first, 5, 'memory_list', { tag: 'mcp-test' })
    assert.match(textOf(listed), new RegExp(`${recordId}@1 \\[project · decision · 4\\] MCP 工具测试`, 'u'))
    assert.match(textOf(listed), /\(1 of 1\)/u)

    const updated = await callTool(first, 6, 'memory_update', {
      memoryId: recordId, expectedRev: 1, content: 'MCP 工具测试：部署前先跑 pnpm verify --strict', tags: ['mcp-test'],
    })
    assert.equal(textOf(updated), `Updated ${recordId} to revision 2 in project scope.`)
    const recalledUpdated = await callTool(first, 7, 'memory_recall', { query: 'pnpm verify --strict' })
    assert.match(textOf(recalledUpdated), /pnpm verify --strict/u)

    const revoked = await callTool(first, 8, 'memory_forget', {
      memoryId: recordId, expectedRev: 2, mode: 'invalidate', reason: 'test clean-up',
    })
    assert.match(textOf(revoked), new RegExp(`Revoked ${recordId}; it is kept for audit`, 'u'))
    const afterRevoke = await callTool(first, 9, 'memory_recall', { query: 'pnpm verify' })
    assert.match(textOf(afterRevoke), /^No matching memories\./u)
    const withInvalidated = await callTool(first, 10, 'memory_list', { includeInvalidated: true, tag: 'mcp-test' })
    assert.match(textOf(withInvalidated), /\[revoked\]/u)

    const checkpoint = await callTool(first, 11, 'memory_checkpoint_save', {
      task: 'MCP 迁移', completed: '协议与工具', next: '写文档', blockers: '',
    })
    assert.match(textOf(checkpoint), /^Checkpoint created as m[0-9a-z]+@1 in project scope\.$/u)
    const resumed = await callTool(first, 12, 'memory_checkpoint_resume', { task: 'MCP 迁移' })
    assert.match(textOf(resumed), /任务：MCP 迁移/u)
    assert.match(textOf(resumed), /\[view:[^\]]+\]/u)

    const persisted = await callTool(first, 13, 'memory_remember', {
      content: 'MCP 持久化验证记录：关闭后仍可召回', kind: 'fact', tags: ['mcp-test'],
    })
    assert.match(textOf(persisted), /^Saved m[0-9a-z]+@1 in project scope\.$/u)
  } finally {
    await first.close()
  }

  const second = await createEngramMcpRuntime({
    config: { dataRoot },
    cwd: REPO,
    sessionId: 'mcp-tools-test',
    warn: () => {},
  })
  try {
    const recalled = await callTool(second, 20, 'memory_recall', { query: '关闭后仍可召回' })
    assert.match(textOf(recalled), /MCP 持久化验证记录：关闭后仍可召回/u)
  } finally {
    await second.close()
  }
})

test('MCP tools report validation, scope, and read-only failures as tool errors', async () => {
  const dataRoot = tempDir()
  const runtime = await createEngramMcpRuntime({
    config: { dataRoot, readOnly: true },
    cwd: REPO,
    warn: () => {},
  })
  try {
    const missingKind = await callTool(runtime, 1, 'memory_remember', { content: 'x' })
    assert.equal(missingKind.isError, true)
    assert.match(textOf(missingKind), /^INVALID_INPUT: kind:/u)

    const extraField = await callTool(runtime, 2, 'memory_remember', { content: 'x', kind: 'fact', extra: true })
    assert.equal(extraField.isError, true)
    assert.match(textOf(extraField), /^INVALID_INPUT:/u)

    const readOnly = await callTool(runtime, 3, 'memory_remember', { content: '写不进去', kind: 'fact' })
    assert.equal(readOnly.isError, true)
    assert.match(textOf(readOnly), /^READ_ONLY:/u)

    const recall = await callTool(runtime, 4, 'memory_recall', { query: '任何' })
    assert.equal(recall.isError, undefined)
    assert.match(textOf(recall), /^No matching memories\./u)

    const badArguments = await runtime.server.handleMessage(request(5, 'tools/call', {
      name: 'memory_recall', arguments: ['not', 'an', 'object'],
    }))
    assert.equal(badArguments.error.code, -32602)
  } finally {
    await runtime.close()
  }

  const writable = await createEngramMcpRuntime({
    config: { dataRoot: tempDir() },
    cwd: REPO,
    warn: () => {},
  })
  try {
    const scratchInProject = await callTool(writable, 6, 'memory_remember', {
      content: 'scratch 只能放 session', kind: 'scratch',
    })
    assert.equal(scratchInProject.isError, true)
    assert.match(textOf(scratchInProject), /SCOPE_UNAVAILABLE|INVALID_INPUT/u)
  } finally {
    await writable.close()
  }
})

test('MCP options merge config file, environment, and CLI flags', async () => {
  const root = tempDir()
  const configPath = join(root, 'engram.json')
  await writeFile(configPath, JSON.stringify({
    dataRoot: 'from-file',
    storage: 'json',
    defaultScope: 'global',
    allowGlobal: false,
    readOnly: true,
  }), 'utf8')

  const fromFile = resolveMcpOptions(['--config', configPath], {}, root)
  assert.equal(fromFile.cwd, root)
  assert.equal(fromFile.config.storage, 'json')
  assert.equal(fromFile.config.defaultScope, 'global')
  assert.equal(fromFile.config.allowGlobal, false)
  assert.equal(fromFile.config.readOnly, true)
  assert.equal(fromFile.config.dataRoot, join(root, 'from-file'))

  const merged = resolveMcpOptions(['--config', configPath, '--data-root', 'from-cli', '--project-id', 'proj'], {
    ENGRAM_DATA_ROOT: 'from-env',
    ENGRAM_STORAGE: 'markdown',
    ENGRAM_READ_ONLY: 'false',
    ENGRAM_DEFAULT_SCOPE: 'project',
    ENGRAM_ALLOW_GLOBAL: '1',
    ENGRAM_PERSIST_SESSION_MEMORIES: 'true',
    ENGRAM_PROJECT_ID: 'env-proj',
    ENGRAM_CWD: 'env-cwd',
    ENGRAM_SESSION_ID: 'env-session',
  }, root)
  assert.equal(merged.config.storage, 'markdown')
  assert.equal(merged.config.defaultScope, 'project')
  assert.equal(merged.config.allowGlobal, true)
  assert.equal(merged.config.readOnly, false)
  assert.equal(merged.config.persistSessionMemories, true)
  assert.equal(merged.config.dataRoot, join(root, 'from-cli'))
  assert.equal(merged.config.projectId, 'proj')
  assert.equal(merged.cwd, join(root, 'env-cwd'))
  assert.equal(merged.sessionId, 'env-session')

  const session = resolveMcpOptions(['--session-id', 'cli-session', '--read-only', '--persist-session-memories'], {
    ENGRAM_CONFIG: configPath,
    ENGRAM_SESSION_ID: 'env-session',
  }, root)
  assert.equal(session.sessionId, 'cli-session')
  assert.equal(session.config.readOnly, true)
  assert.equal(session.config.persistSessionMemories, true)
  assert.equal(session.config.storage, 'json')

  assert.equal(resolveMcpOptions(['--help'], {}, root).help, true)
  assert.equal(resolveMcpOptions(['--version'], {}, root).version, true)
  assert.equal(resolveMcpOptions(['--data-root', '~/.dsh/dshmem'], {}, root).config.dataRoot, join(homedir(), '.dsh', 'dshmem'))
  assert.throws(() => resolveMcpOptions(['--unknown'], {}, root), McpUsageError)
  assert.throws(() => resolveMcpOptions(['--data-root'], {}, root), McpUsageError)
  assert.throws(() => resolveMcpOptions(['--config', join(root, 'missing.json')], {}, root), McpUsageError)
  assert.throws(() => resolveMcpOptions([], { ENGRAM_READ_ONLY: 'maybe' }, root), McpUsageError)
})

test('standalone CLI speaks newline-delimited MCP and exits cleanly on stdin end', async () => {
  const root = tempDir()
  const dataRoot = join(root, 'data')
  const configPath = join(root, 'engram.json')
  await writeFile(configPath, JSON.stringify({ dataRoot, storage: 'markdown' }), 'utf8')

  const help = spawnSync(process.execPath, [CLI, '--help'], { cwd: REPO, encoding: 'utf8' })
  assert.equal(help.status, 0)
  assert.match(help.stdout, /Usage: engram-mcp/u)
  const version = spawnSync(process.execPath, [CLI, '--version'], { cwd: REPO, encoding: 'utf8' })
  assert.equal(version.status, 0)
  assert.match(version.stdout.trim(), /^\d+\.\d+\.\d+/u)

  const cli = spawnCli(['--config', configPath, '--cwd', REPO, '--session-id', 'mcp-cli-test'])
  cli.send(request(1, 'server/discover', {}))
  assert.equal((await cli.waitFor(1)).error.code, -32601)
  cli.send(request(2, 'initialize', {
    protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'cli-test', version: '1' },
  }))
  const initialized = await cli.waitFor(2)
  assert.equal(initialized.result.protocolVersion, '2025-11-25')
  cli.send({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })
  cli.send(request(3, 'tools/list', {}))
  const listed = await cli.waitFor(3)
  assert.deepEqual(listed.result.tools.map(tool => tool.name), TOOL_NAMES)
  cli.send(request(4, 'tools/call', {
    name: 'memory_remember', arguments: { content: 'CLI MCP 验证记录', kind: 'fact', tags: ['cli-test'] },
  }))
  const remembered = await cli.waitFor(4)
  assert.match(textOf(remembered.result), /^Saved m[0-9a-z]+@1 in project scope\.$/u)
  cli.send(request(5, 'tools/call', { name: 'memory_recall', arguments: { query: 'CLI MCP 验证' } }))
  const recalled = await cli.waitFor(5)
  assert.match(textOf(recalled.result), /CLI MCP 验证记录/u)
  const exit = await cli.close()
  assert.equal(exit.code, 0)
  assert.ok(cli.responses.length >= 5, 'every request produced one JSON line')
  assert.equal(cli.rawStdout.every(line => line.startsWith('{')), true, 'stdout stays protocol-only')

  const readOnly = spawnCli(['--data-root', join(root, 'readonly'), '--read-only', '--cwd', REPO])
  readOnly.send(request(1, 'initialize', {
    protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'cli-ro', version: '1' },
  }))
  assert.equal((await readOnly.waitFor(1)).result.protocolVersion, '2024-11-05')
  readOnly.send(request(2, 'tools/call', { name: 'memory_remember', arguments: { content: 'denied', kind: 'fact' } }))
  const denied = await readOnly.waitFor(2)
  assert.equal(denied.result.isError, true)
  assert.match(textOf(denied.result), /^READ_ONLY:/u)
  assert.equal((await readOnly.close()).code, 0)
})
