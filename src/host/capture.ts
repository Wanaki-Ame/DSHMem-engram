/**
 * Parse user memory requests, from explicit commands ("记住：", "remember:")
 * through fuzzy phrasing ("帮我记一下", "别忘了", "以后都...", "from now on...")
 * and clear durable decisions. Matching is deterministic and LLM-free so the
 * direct capture path stays consent-based and explainable; implicitly stated
 * durable facts without these cues rely on model guidance or memory tools.
 * @module dshmem/host/capture
 */

import { cleanContent, normalizeContent } from '../memory/record.js'
import type { MemoryKind } from '../memory/record.js'

/** A directly requested memory ready to pass to the service. */
export interface ExplicitCapture {
  readonly content: string
  readonly kind: MemoryKind
}

const KIND_LABELS: Readonly<Record<string, MemoryKind>> = {
  '偏好': 'preference',
  '喜好': 'preference',
  '习惯': 'preference',
  preference: 'preference',
  '决定': 'decision',
  '约定': 'decision',
  '规则': 'decision',
  decision: 'decision',
  '教训': 'lesson',
  lesson: 'lesson',
}

const LABELED_BODY = /^(?<label>偏好|喜好|习惯|决定|约定|规则|教训|preference|decision|lesson)\s*[:：-]\s*(?<content>.+)$/iu

// Chinese remember commands, including soft and conversational phrasings.
// A leading interjection and polite/emphasis prefixes are optional; the saved
// body is everything after the command verb (and optional kind label).
const ZH_STRONG_COMMAND = /^(?:(?:对了|另外|还有|顺带|顺便)(?:说一下|提一下)?[，,、：:\s]*)?(?:(?:请|麻烦|帮我|给我|你|要|一定要|千万要|千万|务必|先|再|可要)\s*)*(?:不要忘记|不要忘了|别忘记|别忘了|记住|记下来|记一下|记录一下|保存一下|备注一下|记下|记着|记好|记牢|记录下|存一下|别忘)\s*[：:,，、\-—]?\s*(?<body>.+)$/iu
const ZH_SOFT_COMMAND = /^(?:(?:对了|另外|还有|顺带|顺便)(?:说一下|提一下)?[，,、：:\s]*)?(?:(?:请|麻烦|帮我|给我|你|要|一定要|一定|千万要|千万|务必|可要|先|再)\s*)*记得\s*[：:,，、\-—]?\s*(?<body>.+)$/iu

// English commands. Bare "remember to ..." stays excluded because it is
// normally a transient task reminder, while colon/comma forms, "that" forms,
// pointer forms, and the softer "keep in mind"/"note"/"jot down" phrasings
// count. "Please remember: ..." remains accepted through the separator form.
const EN_COMMAND_PREFIX = '^(?:(?:also|by the way)[，,]\\s*)?(?:(?:please|kindly)\\s+)?'
const EN_COMMAND_SEP = new RegExp(
  `${EN_COMMAND_PREFIX}(?:remember|note|keep in mind|bear in mind|make a note(?: of)?|take note(?: of)?|jot down|don['’]t forget|do not forget)(?:\\s+that)?\\s*[:：,，\\-—]\\s*(?<body>.+)$`,
  'iu',
)
const EN_COMMAND_THAT = new RegExp(
  `${EN_COMMAND_PREFIX}(?:remember|note|keep in mind|bear in mind|make a note|take note|jot down|don['’]t forget|do not forget)\\s+that\\s+(?<body>.+)$`,
  'iu',
)
const EN_COMMAND_POINTER = new RegExp(
  `${EN_COMMAND_PREFIX}(?:remember|don['’]t forget|do not forget|note)\\s+(?<body>(?:this|these|those)\\b.+)$`,
  'iu',
)
const EN_COMMAND_DIRECT = new RegExp(
  `${EN_COMMAND_PREFIX}(?:keep in mind|bear in mind|make a note(?: of)?|take note(?: of)?|jot down)\\s+(?<body>.+)$`,
  'iu',
)
const EN_COMMANDS = [EN_COMMAND_SEP, EN_COMMAND_THAT, EN_COMMAND_POINTER, EN_COMMAND_DIRECT] as const

// Fuzzy durable declarations: no remember verb, but a clear forward-looking
// preference or project decision. They keep the full statement (first
// sentence) so the temporal or decision context is not lost.
const ZH_PREFERENCE_IMPLICIT = /^(?:从今以后|从今往后|从现在(?:开始|起)|以后|今后)\s*[，,：:、]?\s*(?<body>[^\s。！？.!?].*)$/u
const EN_PREFERENCE_IMPLICIT = /^(?:from now on|going forward|in the future|by default)\b[，,:\s]+(?<body>[^\s].*)$/iu
const ZH_DECISION_IMPLICIT = /^(?:那[，,]?\s*|好的[，,]?\s*)?(?:我们|咱们|项目|团队|本仓库|这个项目)(?:就|也)?(?:决定|约定|说好|定下|达成一致)(?:了)?\s*[：:,，]?\s*(?<body>[^\s。！？.!?].*)$/u
const EN_DECISION_IMPLICIT = /^(?:so\s+)?(?:we|the team|this project)\s+(?:decided|agreed|settled)\b(?:\s+that)?\s*[：:,]?\s*(?<body>[^\s].*)$/iu

// A forward-looking statement only becomes a preference when it carries a
// preference-shaped cue; this keeps ordinary plans like "以后再说" out.
const ZH_PREFERENCE_CUE = /(?:都|一律|默认|每次|请|要|希望|尽量|回答|回复|输出|使用|用|不要|别|先|决定|约定|记得|记住)/u
const EN_PREFERENCE_CUE = /\b(?:always|never|please|prefer|use|answer|reply|respond|default|don['’]t|do not|should|must|need|keep|write|speak|format|avoid|remember|decided|agree)\b/iu

const ZH_REFUSAL = /^(?:(?:请|你|麻烦|以后|今后|以后都|从现在开始)?\s*)?(?:不要|别|不用|无需|不需要|不必|请勿|勿)(?:再)?(?:记住|记下|记|记录|保存|存|记得|惦记)/u
const EN_REFUSAL = /^(?:(?:(?:please|kindly)\s+)?(?:do not|don['’]t|never)\s+(?:remember|save|record|keep)\b|(?:(?:please|kindly)\s+)?forget\b|ignore\b)/iu

/** Whether a soft or implicit message is a question rather than a request. */
function looksLikeQuestion(text: string): boolean {
  const trimmed = text.trim()
  return /[?？]\s*$/u.test(trimmed) || /(?:吗|么|嘛)\s*[。！!]?$/u.test(trimmed)
}

/** Keep only the first sentence/line of an implicit statement. */
function firstStatement(text: string): string {
  const terminal = /[。！？]|[.!?](?=\s|$)|\n/u.exec(text)
  return terminal === null ? text : text.slice(0, terminal.index).trim()
}

function preferenceStatement(text: string): boolean {
  return (ZH_PREFERENCE_IMPLICIT.test(text) && ZH_PREFERENCE_CUE.test(text))
    || (EN_PREFERENCE_IMPLICIT.test(text) && EN_PREFERENCE_CUE.test(text))
}

function decisionStatement(text: string): boolean {
  return ZH_DECISION_IMPLICIT.test(text) || EN_DECISION_IMPLICIT.test(text)
}

/** Build the capture from a command body, honoring an explicit kind label. */
function captureFromBody(body: string): ExplicitCapture | undefined {
  const labeled = LABELED_BODY.exec(body)
  const rawContent = labeled?.groups?.['content'] ?? body
  const content = cleanContent(rawContent)
  if ([...content].length < 4) return undefined
  const label = labeled?.groups?.['label']?.toLowerCase()
  const labeledKind = label === undefined ? undefined : KIND_LABELS[label]
  if (labeledKind !== undefined) return { content, kind: labeledKind }
  if (preferenceStatement(rawContent)) return { content, kind: 'preference' }
  if (decisionStatement(rawContent)) return { content, kind: 'decision' }
  return { content, kind: 'fact' }
}

/**
 * Parse a user message into a directly saved memory. Remember commands strip
 * the command and optional kind label; fuzzy durable declarations keep the
 * first sentence and infer preference or decision. Empty notes, questions in
 * soft forms, and requests not to remember are ignored.
 * @param text - actual user-authored text from the DSH message.
 * @returns the requested memory, or undefined for ordinary conversation.
 */
export function parseExplicitCapture(text: string): ExplicitCapture | undefined {
  const normalized = normalizeContent(text)
  if (normalized === '' || ZH_REFUSAL.test(normalized) || EN_REFUSAL.test(normalized)) return undefined

  const zhStrong = ZH_STRONG_COMMAND.exec(normalized)
  if (zhStrong?.groups?.['body'] !== undefined) return captureFromBody(zhStrong.groups['body'])

  const zhSoft = ZH_SOFT_COMMAND.exec(normalized)
  if (zhSoft?.groups?.['body'] !== undefined && !looksLikeQuestion(normalized)) {
    return captureFromBody(zhSoft.groups['body'])
  }

  for (const command of EN_COMMANDS) {
    const match = command.exec(normalized)
    if (match?.groups?.['body'] !== undefined) return captureFromBody(match.groups['body'])
  }

  if (looksLikeQuestion(normalized)) return undefined
  const statement = cleanContent(firstStatement(normalized))
  if ([...statement].length < 4) return undefined
  if (decisionStatement(statement)) return { content: statement, kind: 'decision' }
  if (preferenceStatement(statement)) return { content: statement, kind: 'preference' }
  return undefined
}
