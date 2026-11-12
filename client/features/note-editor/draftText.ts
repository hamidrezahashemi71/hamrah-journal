import { blocksMisfit, BlocksSchema, remapBlocks } from '../../../shared/text-blocks/blocks.ts'
import { marksMisfit, MarksSchema, remapMarks } from '../../../shared/text-marks/marks.ts'
import { spelled } from './autosave.ts'
import type { NoteText } from './doc.ts'

/**
 * **A note's text out of its draft** (NOTE-1A) — his words always, as he left them; and his marks and paragraphs only when
 * the draft was written over the ones the card still has (`based`, `data-integrity-reviewer`'s M1). Otherwise — the
 * read screen coloured his words since, or the draft is from before the editor and holds the words alone — the card's own
 * marks and paragraphs are moved onto the draft's words (`remapMarks`, `remapBlocks`), exactly as a patch of the words
 * would move them: what he set elsewhere since is never undone by a draft, and autosave never writes it away.
 * A draft is this browser's storage, which anything may have touched: what does not fit comes back as the card's.
 */
export const basedOn = (text: NoteText): string => `${spelled(text.body_marks)}|${spelled(text.body_blocks)}`

export function restoredText(values: Readonly<Record<string, string>>, card: NoteText): NoteText {
  const body = values.body ?? ''
  const theCards: NoteText = { body, body_marks: remapMarks(card.body, body, card.body_marks), body_blocks: remapBlocks(card.body, body, card.body_blocks) }
  if (values.based !== basedOn(card)) return theCards
  const marks = MarksSchema.safeParse(parsed(values.body_marks) ?? [])
  const blocks = BlocksSchema.safeParse(parsed(values.body_blocks) ?? [])
  if (!marks.success || !blocks.success || marksMisfit(body, marks.data) !== null || blocksMisfit(body, blocks.data) !== null) return theCards
  return { body, body_marks: marks.data.length === 0 ? null : marks.data, body_blocks: blocks.data.length === 0 ? null : blocks.data }
}

function parsed(json: string | undefined): unknown {
  if (json === undefined) return null
  try {
    return JSON.parse(json) as unknown
  } catch {
    return null
  }
}
