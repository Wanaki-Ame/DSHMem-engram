/**
 * In-turn capture guidance modeled on dsh-mnemon's active-capture strategy:
 * ask the current model to consider saving at most one durable user-supplied
 * preference, correction, or established project fact, including naturally
 * phrased ones. No extra provider, timer, or background agent is started.
 * @module dshmem/host/capture-guidance
 */

import type { ResolvedConfig } from '../config.js'
import type { HostContext } from './types.js'

/** Stable prompt-section name registered while direct capture is enabled. */
export const CAPTURE_GUIDANCE_SECTION = 'dshmem:capture-guidance'

/**
 * Prompt text adapted from dsh-mnemon-strategy-auto-capture's recording
 * instruction. It covers fuzzy/implicit wording that deterministic patterns
 * cannot classify safely, while keeping duplicate, secret, and transient
 * exclusions and respecting an explicit request not to remember.
 */
export const CAPTURE_GUIDANCE =
  'Memory capture guidance (dshmem): during the current conversation, consider calling memory_remember for at most one new durable '
  + 'user-supplied preference, correction, or established project fact that will help a future task, even when the user states it naturally '
  + 'or implicitly without a remember command. Compare existing memories first; skip duplicates, secrets, transient progress, guesses, '
  + 'assistant-authored claims, facts merely retrieved from memory, and anything the memory plugin already saved for this turn. Respect a '
  + 'request not to remember. Prefer one concise, self-contained statement in the right scope (project for this repository, global for '
  + 'cross-project user preferences), and continue without writing when nothing qualifies.'

/** The subset of DSH's SystemPrompt service used here. */
export interface SystemPromptLike {
  section(section: { readonly name: string; readonly order: number; readonly text: string }): () => void
  getSectionOrder?(name: string): number
}

/** Narrow a service looked up through `ctx.get('systemPrompt')`. */
export function asSystemPrompt(value: unknown): SystemPromptLike | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  if (typeof (value as { section?: unknown }).section !== 'function') return undefined
  return value as SystemPromptLike
}

/** Context scope carrying the optional system prompt service. */
interface PromptScope extends HostContext {
  readonly systemPrompt?: unknown
}

/** Optional injection-capable context (Cordis supplies `inject`). */
interface InjectableContext extends HostContext {
  inject?(dependencies: readonly string[], callback: (scope: PromptScope) => void): unknown
}

/**
 * Register the capture guidance section when direct capture is enabled and a
 * SystemPrompt service is present. The section is disposed with the plugin.
 * @param ctx - plugin context.
 * @param config - resolved configuration; only `autoCaptureExplicit` is read.
 * @returns nothing; the section disposer is owned by the plugin context.
 */
export function registerCaptureGuidance(
  ctx: HostContext,
  config: Pick<ResolvedConfig, 'autoCaptureExplicit'>,
): void {
  if (!config.autoCaptureExplicit) return
  const attach = (scope: PromptScope): void => {
    const systemPrompt = asSystemPrompt(scope.get('systemPrompt') ?? scope.systemPrompt)
    if (systemPrompt === undefined) return
    const fallbackOrder = 5000
    const rawOrder = typeof systemPrompt.getSectionOrder === 'function'
      ? systemPrompt.getSectionOrder('TOOLS_SDK')
      : fallbackOrder
    const order = typeof rawOrder === 'number' && Number.isFinite(rawOrder) ? rawOrder : fallbackOrder
    scope.effect(() => systemPrompt.section({
      name: CAPTURE_GUIDANCE_SECTION,
      order,
      text: CAPTURE_GUIDANCE,
    }))
  }
  const inject = (ctx as InjectableContext).inject
  if (typeof inject === 'function') {
    inject.call(ctx, ['systemPrompt'], attach)
  } else {
    attach(ctx as PromptScope)
  }
}
