/**
 * Parse only explicit user requests to remember a statement. This keeps the
 * default automatic-write path consent-based and independent of an LLM.
 * @module dshmem/host/capture
 */

import { cleanContent, normalizeContent } from '../memory/record.js'
import type { MemoryKind } from '../memory/record.js'

/** A directly requested memory ready to pass to the service. */
export interface ExplicitCapture {
  readonly content: string
  readonly kind: MemoryKind
}

/**
 * Parse a user message only when it begins with an explicit remember command.
 * A leading kind label can select preference, decision, or lesson. The saved
 * body is the user's wording, with a recognized label removed.
 * @param text - actual user-authored text from the DSH message.
 * @returns the requested memory, or undefined for ordinary conversation.
 */
export function parseExplicitCapture(text: string): ExplicitCapture | undefined {
  const normalized = normalizeContent(text)
  const match = /^(?:请)?(?:帮我)?(?:记住|记下来|记着)(?:这条|这一点|如下)?(?:\s*[：:,，、-]\s*|\s+)(?<body>.+)$/iu.exec(normalized)
    ?? /^(?:please\s+)?remember(?:\s+that)?\s*[:：,，-]\s*(?<body>.+)$/iu.exec(normalized)
  const body = match?.groups?.['body']
  if (body === undefined) return undefined

  const labeled = /^(?<label>偏好|喜好|习惯|决定|教训|preference|decision|lesson)\s*[:：-]\s*(?<content>.+)$/iu.exec(body)
  const content = cleanContent(labeled?.groups?.['content'] ?? body)
  if ([...content].length < 4) return undefined
  const label = labeled?.groups?.['label']?.toLowerCase()
  const kind: MemoryKind = label === '偏好' || label === '喜好' || label === '习惯' || label === 'preference'
    ? 'preference'
    : label === '决定' || label === 'decision'
      ? 'decision'
      : label === '教训' || label === 'lesson'
        ? 'lesson'
        : 'fact'
  return { content, kind }
}
