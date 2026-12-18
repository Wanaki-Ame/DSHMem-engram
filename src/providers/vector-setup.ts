/**
 * Build the configured vector-recall channels. Shared by the DSH plugin and
 * the standalone MCP server so both resolve keys, providers, and thresholds
 * identically.
 * @module dshmem/providers/vector-setup
 */

import type { ResolvedConfig } from '../config.js'
import { OpenAIEmbeddingProvider, resolveApiKey } from './embedding.js'
import { ProviderLoader } from './loader.js'
import type { VectorProvider } from './types.js'
import { VectorChannel } from './vector-channel.js'

/** Vector channels plus the short mode label used in startup diagnostics. */
export interface VectorSetup {
  readonly channels: VectorChannel[]
  readonly vectorMode: string
}

/**
 * Create the vector channel for the active configuration, if any.
 * @param config - resolved plugin/MCP configuration.
 * @param warn - diagnostics sink; never a protocol stream.
 * @returns channels (empty when disabled or misconfigured) and a mode label.
 */
export async function buildVectorChannels(
  config: ResolvedConfig,
  warn: (message: string) => void,
): Promise<VectorSetup> {
  const channels: VectorChannel[] = []
  let vectorMode = 'off'
  if (!config.vector.enabled) return { channels, vectorMode }

  warn('dshmem: vector recall is enabled; memory text and user queries may be sent to the configured embedding provider')
  const channelOptions = {
    timeoutMs: config.vector.timeoutMs,
    maxCandidates: config.vector.maxCandidates,
    topK: config.vector.topK,
    minScore: config.vector.minScore,
    concurrency: config.vector.concurrency,
    cacheLimit: 4096,
  }
  if (config.vector.baseUrl !== '') {
    const credentials = resolveApiKey(config.vector.apiKeyEnv, config.vector.apiKeyFile, config.vector.apiKey)
    if (credentials.key === '') {
      warn(`dshmem: vector recall needs a key (settings field, ${config.vector.apiKeyEnv}, or vector.apiKeyFile); continuing with lexical recall only`)
    } else {
      channels.push(new VectorChannel(new OpenAIEmbeddingProvider({
        baseUrl: config.vector.baseUrl,
        model: config.vector.model,
        apiKey: credentials.key,
        ...config.vector.dimensions > 0 ? { dimensions: config.vector.dimensions } : {},
      }), channelOptions))
      vectorMode = `openai:${config.vector.model}(${credentials.source})`
    }
  } else if (config.vector.provider !== '') {
    const loader = new ProviderLoader(warn)
    const provider = await loader.load<VectorProvider>(config.vector.provider, 'vector', isVectorProvider)
    if (provider === undefined) {
      warn('dshmem: vector recall is enabled but no provider loaded; continuing with lexical recall only')
    } else {
      channels.push(new VectorChannel(provider, channelOptions))
      vectorMode = provider.id
    }
  } else {
    warn('dshmem: vector recall is enabled but neither vector.baseUrl nor vector.provider is set')
  }
  return { channels, vectorMode }
}

/** Shape check for one vector provider module. */
function isVectorProvider(value: unknown): value is VectorProvider {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as { id?: unknown; embed?: unknown }
  return typeof candidate.id === 'string' && candidate.id !== '' && typeof candidate.embed === 'function'
}
