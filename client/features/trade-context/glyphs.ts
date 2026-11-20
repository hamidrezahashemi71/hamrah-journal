import type { ContextAnswer, ContextQuestion } from '../../../shared/schemas/trade-context.ts'
import { EMOJI } from '../../design/icons/index.ts'

/**
 * **The flow's glyphs — beside the words, never instead of them** (law 1; his "emoji-friendly", SMB7 ruling 5b).
 * Not words, so not in the locale: the same in both languages, as the checklist's ✓ ⚠ ✖ are. Proposed in §114 Q4.
 * The emoji themselves are the pack's (`design/icons`, ICON-1, D-1049).
 */
export const ANSWER_GLYPH: Readonly<Record<ContextAnswer, string>> = { YES: EMOJI.thumbsUp, NO: EMOJI.thumbsDown, UNKNOWN: EMOJI.shrug }

export const QUESTION_GLYPH: Readonly<Record<ContextQuestion, string>> = {
  fresh_move: EMOJI.calendar, volume: EMOJI.barChart, institutions: EMOJI.bank, catalyst: EMOJI.newspaper, strength: EMOJI.flexedBiceps,
}
