/**
 * Standalone MCP configuration: defaults + optional JSON config file + ENGRAM_*
 * environment variables + CLI flags. Common fields have convenience flags;
 * any DshMemConfig field can be supplied through `--config <file.json>`.
 * @module dshmem/mcp/options
 */

import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import type { DshMemConfig } from '../config.js'

/** Resolved standalone options ready to build a runtime. */
export interface McpStandaloneOptions {
  /** Raw config merged from file, environment, and flags. */
  readonly config: DshMemConfig
  /** Working directory used for project identity and relative paths. */
  readonly cwd: string
  /** Session id used for session-scoped memories and source references. */
  readonly sessionId: string
  readonly help: boolean
  readonly version: boolean
}

/** Invalid CLI/env configuration; the CLI prints it without a stack trace. */
export class McpUsageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'McpUsageError'
  }
}

/** Human-readable CLI help. */
export function mcpUsage(): string {
  return [
    'Usage: engram-mcp [options]',
    '',
    'Run Engram as a standalone Model Context Protocol server over stdio.',
    '',
    'Options:',
    '  --config <file>          JSON file with DshMemConfig fields',
    '  --data-root <dir>        Data root (default ~/.dsh/dshmem; Markdown records in <dir>/memories)',
    '  --storage <backend>      markdown (default), json, or domain (domain falls back to JSON without DSH)',
    '  --cwd <dir>              Project working directory for project scope (default: process cwd)',
    '  --session-id <id>        Session id for session-scoped memories (default: mcp-<pid>)',
    '  --project-id <id>        Fixed project id overriding repository detection',
    '  --read-only              Refuse writes while keeping recall and list available',
    '  --persist-session-memories  Persist session-scoped records to the selected store',
    '  -h, --help               Show this help and exit',
    '  -v, --version            Show the version and exit',
    '',
    'Environment:',
    '  ENGRAM_CONFIG, ENGRAM_DATA_ROOT, ENGRAM_STORAGE, ENGRAM_READ_ONLY,',
    '  ENGRAM_DEFAULT_SCOPE, ENGRAM_ALLOW_GLOBAL, ENGRAM_PERSIST_SESSION_MEMORIES,',
    '  ENGRAM_PROJECT_ID, ENGRAM_CWD, ENGRAM_SESSION_ID',
    '',
    'Examples:',
    '  node dist/mcp/cli.js --data-root ~/.dsh/dshmem',
    '  node dist/mcp/cli.js --config ./engram.json --cwd /path/to/repo',
  ].join('\n')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseBoolean(name: string, raw: string): boolean {
  const value = raw.trim().toLowerCase()
  if (value === '1' || value === 'true' || value === 'yes' || value === 'on') return true
  if (value === '0' || value === 'false' || value === 'no' || value === 'off') return false
  throw new McpUsageError(`${name} must be a boolean (true/false/1/0), got "${raw}"`)
}

function envBoolean(env: NodeJS.ProcessEnv, name: string): boolean | undefined {
  const raw = env[name]
  if (raw === undefined || raw.trim() === '') return undefined
  return parseBoolean(name, raw)
}

function takeValue(argv: readonly string[], index: number, flag: string): { value: string; next: number } {
  const current = argv[index] ?? ''
  const equals = current.indexOf('=')
  if (equals >= 0) {
    const value = current.slice(equals + 1)
    if (value === '') throw new McpUsageError(`${flag} needs a value`)
    return { value, next: index + 1 }
  }
  const value = argv[index + 1]
  if (value === undefined || value.startsWith('-')) throw new McpUsageError(`${flag} needs a value`)
  return { value, next: index + 2 }
}

function readConfigFile(path: string, cwd: string): DshMemConfig {
  const absolute = resolve(cwd, expandHome(path))
  let text: string
  try {
    text = readFileSync(absolute, 'utf8')
  } catch (error) {
    throw new McpUsageError(`cannot read config file ${absolute}: ${error instanceof Error ? error.message : String(error)}`)
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new McpUsageError(`config file ${absolute} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!isRecord(parsed)) throw new McpUsageError(`config file ${absolute} must contain one JSON object`)
  return parsed as DshMemConfig
}

/** Expand a leading `~` or `~/`/`~\` to the user's home directory. */
function expandHome(path: string): string {
  const trimmed = path.trim()
  if (trimmed === '~') return homedir()
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) return resolve(homedir(), trimmed.slice(2))
  return trimmed
}

/**
 * Resolve standalone options from argv and environment.
 * @param argv - arguments after the executable and script path.
 * @param env - process environment.
 * @param processCwd - base directory for relative paths and default identity.
 */
export function resolveMcpOptions(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
  processCwd: string = process.cwd(),
): McpStandaloneOptions {
  let help = false
  let version = false
  let configPath = env['ENGRAM_CONFIG']?.trim() || undefined
  const cli: {
    dataRoot?: string
    storage?: string
    projectId?: string
    readOnly?: boolean
    persistSessionMemories?: boolean
  } = {}
  let cliCwd: string | undefined
  let cliSessionId: string | undefined

  for (let index = 0; index < argv.length;) {
    const arg = argv[index] ?? ''
    if (arg === '-h' || arg === '--help') {
      help = true
      index += 1
      continue
    }
    if (arg === '-v' || arg === '--version') {
      version = true
      index += 1
      continue
    }
    if (arg === '--read-only') {
      cli.readOnly = true
      index += 1
      continue
    }
    if (arg === '--persist-session-memories') {
      cli.persistSessionMemories = true
      index += 1
      continue
    }
    const name = arg.startsWith('--') ? (arg.includes('=') ? arg.slice(0, arg.indexOf('=')) : arg) : ''
    if (name === '--config') {
      const taken = takeValue(argv, index, '--config')
      configPath = taken.value
      index = taken.next
      continue
    }
    if (name === '--data-root') {
      const taken = takeValue(argv, index, '--data-root')
      cli.dataRoot = taken.value
      index = taken.next
      continue
    }
    if (name === '--storage') {
      const taken = takeValue(argv, index, '--storage')
      cli.storage = taken.value
      index = taken.next
      continue
    }
    if (name === '--cwd') {
      const taken = takeValue(argv, index, '--cwd')
      cliCwd = taken.value
      index = taken.next
      continue
    }
    if (name === '--session-id') {
      const taken = takeValue(argv, index, '--session-id')
      cliSessionId = taken.value
      index = taken.next
      continue
    }
    if (name === '--project-id') {
      const taken = takeValue(argv, index, '--project-id')
      cli.projectId = taken.value
      index = taken.next
      continue
    }
    throw new McpUsageError(`unknown argument: ${arg}`)
  }

  if (help || version) {
    return {
      config: {},
      cwd: processCwd,
      sessionId: cliSessionId ?? env['ENGRAM_SESSION_ID']?.trim() ?? `mcp-${process.pid}`,
      help,
      version,
    }
  }

  const config: DshMemConfig = configPath === undefined
    ? {}
    : { ...readConfigFile(configPath, processCwd) }

  const envDataRoot = env['ENGRAM_DATA_ROOT']?.trim()
  if (envDataRoot !== undefined && envDataRoot !== '') config.dataRoot = envDataRoot
  const envStorage = env['ENGRAM_STORAGE']?.trim()
  if (envStorage !== undefined && envStorage !== '') config.storage = envStorage as DshMemConfig['storage']
  const envDefaultScope = env['ENGRAM_DEFAULT_SCOPE']?.trim()
  if (envDefaultScope !== undefined && envDefaultScope !== '') config.defaultScope = envDefaultScope as DshMemConfig['defaultScope']
  const envProjectId = env['ENGRAM_PROJECT_ID']?.trim()
  if (envProjectId !== undefined && envProjectId !== '') config.projectId = envProjectId
  const envReadOnly = envBoolean(env, 'ENGRAM_READ_ONLY')
  if (envReadOnly !== undefined) config.readOnly = envReadOnly
  const envAllowGlobal = envBoolean(env, 'ENGRAM_ALLOW_GLOBAL')
  if (envAllowGlobal !== undefined) config.allowGlobal = envAllowGlobal
  const envPersistSession = envBoolean(env, 'ENGRAM_PERSIST_SESSION_MEMORIES')
  if (envPersistSession !== undefined) config.persistSessionMemories = envPersistSession

  if (cli.dataRoot !== undefined) config.dataRoot = cli.dataRoot
  if (cli.storage !== undefined) config.storage = cli.storage as DshMemConfig['storage']
  if (cli.projectId !== undefined) config.projectId = cli.projectId
  if (cli.readOnly !== undefined) config.readOnly = cli.readOnly
  if (cli.persistSessionMemories !== undefined) config.persistSessionMemories = cli.persistSessionMemories

  if (typeof config.dataRoot === 'string' && config.dataRoot.trim() !== '') {
    config.dataRoot = resolve(processCwd, expandHome(config.dataRoot))
  }

  const rawCwd = cliCwd ?? env['ENGRAM_CWD']?.trim() ?? processCwd
  const sessionId = cliSessionId?.trim() || env['ENGRAM_SESSION_ID']?.trim() || `mcp-${process.pid}`
  return {
    config,
    cwd: resolve(processCwd, expandHome(rawCwd)),
    sessionId,
    help,
    version,
  }
}
