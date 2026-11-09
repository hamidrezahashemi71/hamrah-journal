import type { ContextAnswer, ContextQuestion } from '../../../shared/schemas/trade-context.ts'

/**
 * **The flow's glyphs — beside the words, never instead of them** (law 1; his "emoji-friendly", SMB7 ruling 5b).
 * Not words, so not in the locale: the same in both languages, as the checklist's ✓ ⚠ ✖ are. Proposed in §114 Q4.
 */
export const ANSWER_GLYPH: Readonly<Record<ContextAnswer, string>> = { YES: '👍', NO: '👎', UNKNOWN: '🤷' }

export const QUESTION_GLYPH: Readonly<Record<ContextQuestion, string>> = {
  fresh_move: '📅', volume: '📊', institutions: '🏦', catalyst: '📰', strength: '💪',
}
