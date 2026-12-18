/**
 * Minimal, dependency-free MCP stdio protocol core: JSON-RPC 2.0 over
 * newline-delimited JSON with the legacy MCP initialize/tools handshake.
 * Modern-only clients that probe `server/discover` receive a JSON-RPC
 * method-not-found error and can negotiate down to a supported revision.
 * @module dshmem/mcp/server
 */

import type { McpTool } from './tools.js'

/** Legacy MCP revisions this server understands and echoes when requested. */
export const SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
  '2024-10-07',
] as const

/** Version offered when a client requests an unsupported revision. */
export const LATEST_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0]

/** JSON-RPC error codes used by the protocol layer. */
export const JSON_RPC_ERRORS = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
} as const

/** One JSON-RPC response line. */
export interface JsonRpcResponse {
  readonly jsonrpc: '2.0'
  readonly id: string | number | null
  readonly result?: unknown
  readonly error?: { readonly code: number; readonly message: string; readonly data?: unknown }
}

/** Server identity advertised in the initialize result. */
export interface McpServerInfo {
  readonly name: string
  readonly version: string
  readonly title?: string
  readonly description?: string
}

/** Configuration for one protocol server instance. */
export interface McpProtocolServerOptions {
  readonly serverInfo: McpServerInfo
  readonly instructions?: string
  readonly tools: readonly McpTool[]
  /** Diagnostics sink; must never be stdout in stdio mode. */
  readonly warn?: (message: string) => void
}

/** Protocol-level failure returned as a JSON-RPC error object. */
class JsonRpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message)
    this.name = 'JsonRpcError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function idKey(id: string | number | null): string {
  return typeof id === 'string' ? `s:${id}` : `n:${String(id)}`
}

function errorResponse(id: string | number | null, code: number, message: string, data?: unknown): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: { code, message, ...data === undefined ? {} : { data } },
  }
}

function resultResponse(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result }
}

function protocolError(code: number, message: string, data?: unknown): never {
  throw new JsonRpcError(code, message, data)
}

/**
 * Stateful MCP protocol server for one client connection. It does not own
 * stdin/stdout so tests and alternate transports can drive it directly.
 */
export class McpProtocolServer {
  private readonly tools: readonly McpTool[]
  private readonly toolsByName: Map<string, McpTool>
  private readonly pending = new Map<string, AbortController>()
  private initialized = false
  private protocolVersion: string = LATEST_PROTOCOL_VERSION
  private clientInfo: { name: string; version: string } | undefined

  constructor(private readonly options: McpProtocolServerOptions) {
    this.tools = options.tools
    this.toolsByName = new Map(options.tools.map(tool => [tool.name, tool]))
  }

  /** The negotiated protocol revision (latest supported until initialize). */
  getProtocolVersion(): string {
    return this.protocolVersion
  }

  /** Whether an initialize request has been received on this connection. */
  isInitialized(): boolean {
    return this.initialized
  }

  /** Client identity supplied in initialize, when present. */
  getClientInfo(): { name: string; version: string } | undefined {
    return this.clientInfo
  }

  /** Parse and handle one newline-delimited JSON message. */
  async handleLine(line: string): Promise<JsonRpcResponse | undefined> {
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      return errorResponse(null, JSON_RPC_ERRORS.parse, 'Parse error: invalid JSON')
    }
    return this.handleMessage(parsed)
  }

  /**
   * Handle one decoded JSON-RPC message. Requests resolve to a response;
   * notifications resolve to undefined.
   */
  async handleMessage(raw: unknown): Promise<JsonRpcResponse | undefined> {
    if (Array.isArray(raw)) {
      return errorResponse(null, JSON_RPC_ERRORS.invalidRequest, 'Invalid Request: JSON-RPC batches are not supported')
    }
    if (!isRecord(raw)) {
      return errorResponse(null, JSON_RPC_ERRORS.invalidRequest, 'Invalid Request: expected a JSON object')
    }
    const hasId = Object.prototype.hasOwnProperty.call(raw, 'id')
    const rawId = raw['id']
    const id: string | number | null = typeof rawId === 'string' || typeof rawId === 'number' ? rawId : null
    if (raw['jsonrpc'] !== '2.0') {
      return hasId
        ? errorResponse(id, JSON_RPC_ERRORS.invalidRequest, 'Invalid Request: jsonrpc must be "2.0"')
        : undefined
    }
    const method = raw['method']
    if (typeof method !== 'string' || method === '') {
      return hasId
        ? errorResponse(id, JSON_RPC_ERRORS.invalidRequest, 'Invalid Request: method must be a non-empty string')
        : undefined
    }
    const params = raw['params']
    if (!hasId) {
      this.handleNotification(method, params)
      return undefined
    }
    const key = idKey(id)
    if (this.pending.has(key)) {
      return errorResponse(id, JSON_RPC_ERRORS.invalidRequest, `Invalid Request: duplicate request id ${String(id)}`)
    }
    const controller = new AbortController()
    this.pending.set(key, controller)
    try {
      return resultResponse(id, await this.dispatch(method, params, controller.signal))
    } catch (error) {
      if (error instanceof JsonRpcError) return errorResponse(id, error.code, error.message, error.data)
      this.options.warn?.(`dshmem mcp: internal error in ${method}: ${error instanceof Error ? error.message : String(error)}`)
      return errorResponse(id, JSON_RPC_ERRORS.internal, error instanceof Error ? error.message : String(error))
    } finally {
      this.pending.delete(key)
    }
  }

  /** Abort every in-flight request (used on transport shutdown). */
  abortPending(reason = 'MCP connection closed'): void {
    for (const controller of this.pending.values()) controller.abort(new Error(reason))
    this.pending.clear()
  }

  private handleNotification(method: string, params: unknown): void {
    if (method === 'notifications/initialized') {
      return
    }
    if (method === 'notifications/cancelled') {
      if (!isRecord(params)) return
      const requestId = params['requestId']
      if (typeof requestId !== 'string' && typeof requestId !== 'number') return
      const controller = this.pending.get(idKey(requestId))
      if (controller !== undefined) {
        const reason = typeof params['reason'] === 'string' ? params['reason'] : 'request cancelled by client'
        controller.abort(new Error(reason))
      }
      return
    }
    // Other client notifications (progress, roots/list_changed, ...) are safe to ignore.
  }

  private async dispatch(method: string, params: unknown, signal: AbortSignal): Promise<unknown> {
    switch (method) {
      case 'initialize':
        return this.initialize(params)
      case 'ping':
        return {}
      case 'tools/list': {
        const cursor = isRecord(params) ? params['cursor'] : undefined
        if (cursor !== undefined && typeof cursor !== 'string') {
          protocolError(JSON_RPC_ERRORS.invalidParams, 'Invalid params: cursor must be a string')
        }
        return {
          tools: this.tools.map(tool => ({
            name: tool.name,
            description: tool.description,
            inputSchema: tool.inputSchema,
            ...tool.annotations === undefined ? {} : { annotations: tool.annotations },
          })),
        }
      }
      case 'tools/call':
        return this.callTool(params, signal)
      default:
        protocolError(JSON_RPC_ERRORS.methodNotFound, `Method not found: ${method}`)
    }
  }

  private initialize(params: unknown): unknown {
    if (!isRecord(params)) {
      protocolError(JSON_RPC_ERRORS.invalidParams, 'Invalid params: initialize requires an object')
    }
    const requested = params['protocolVersion']
    if (typeof requested !== 'string' || requested === '') {
      protocolError(JSON_RPC_ERRORS.invalidParams, 'Invalid params: initialize.protocolVersion must be a non-empty string')
    }
    this.protocolVersion = (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
      ? requested
      : LATEST_PROTOCOL_VERSION
    const clientInfo = params['clientInfo']
    if (isRecord(clientInfo) && typeof clientInfo['name'] === 'string' && typeof clientInfo['version'] === 'string') {
      this.clientInfo = { name: clientInfo['name'], version: clientInfo['version'] }
    }
    this.initialized = true
    return {
      protocolVersion: this.protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: {
        name: this.options.serverInfo.name,
        version: this.options.serverInfo.version,
        ...this.options.serverInfo.title === undefined ? {} : { title: this.options.serverInfo.title },
        ...this.options.serverInfo.description === undefined ? {} : { description: this.options.serverInfo.description },
      },
      ...this.options.instructions === undefined ? {} : { instructions: this.options.instructions },
    }
  }

  private async callTool(params: unknown, signal: AbortSignal): Promise<unknown> {
    if (!isRecord(params)) {
      protocolError(JSON_RPC_ERRORS.invalidParams, 'Invalid params: tools/call requires an object')
    }
    const name = params['name']
    if (typeof name !== 'string' || name === '') {
      protocolError(JSON_RPC_ERRORS.invalidParams, 'Invalid params: tools/call.name must be a non-empty string')
    }
    const rawArguments = params['arguments']
    if (rawArguments !== undefined && !isRecord(rawArguments)) {
      protocolError(JSON_RPC_ERRORS.invalidParams, 'Invalid params: tools/call.arguments must be an object')
    }
    const tool = this.toolsByName.get(name)
    if (tool === undefined) {
      protocolError(JSON_RPC_ERRORS.invalidParams, `Unknown tool: ${name}`)
    }
    try {
      const result = await tool.execute(rawArguments ?? {}, { signal })
      return {
        content: [{ type: 'text', text: result.text }],
        ...result.isError === true ? { isError: true } : {},
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.options.warn?.(`dshmem mcp: tool ${name} failed: ${message}`)
      return { content: [{ type: 'text', text: message }], isError: true }
    }
  }
}
