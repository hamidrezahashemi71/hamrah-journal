import type { z } from 'zod'

import { CARD_KINDS } from '../card-kinds/index.ts'
import type { CardKindId } from '../card-kinds/types.ts'
import { blocksMisfit, BlocksSchema, type Blocks } from '../text-blocks/blocks.ts'
import { marksMisfit, MarksSchema, type Marks } from '../text-marks/marks.ts'

/**
 * **How a card's text is drawn, stored beside the text** — READ-1's marks (0058, D-913) and NOTE-1A's paragraphs (0066,
 * D-965). Both are presentation: no revision of their own, and `body` stays exactly what he typed.
 *
 * None is spelled one way — an empty list (a hand-made backup's) is read as null (`data-integrity-reviewer`, READ-1).
 *
 * **The default is the outermost wrapper**, after the transform, never inside it: `patchOf` strips a row's defaults only
 * from a field that IS a default (D-139), and one hidden inside a transform survives into the patch — every `PATCH { day }`
 * would then write none over his marks. The marks had been out of every patch, so it never showed; NOTE-1A put them in.
 */
export const TEXT_PAYLOAD = {
  /** READ-1 (0058): his size, colour and bold on runs of the text, every kind's (`text-marks/marks.ts`). */
  body_marks: MarksSchema.nullable().transform((marks) => (marks === null || marks.length === 0 ? null : marks)).default(null),
  /** NOTE-1A (0066): headings, lists, quote and code lines, a direction per paragraph — a kind the editor writes only. */
  body_blocks: BlocksSchema.nullable().transform((blocks) => (blocks === null || blocks.length === 0 ? null : blocks)).default(null),
}

/**
 * **Which of the two a request may not carry for this kind** — or null. A kind the editor does not write takes its marks
 * from the read screen alone (D-914) and has no paragraphs, so a create or a patch naming either, other than as none, is
 * refused by name: the create schema asks this, and the repository's `updateCard` (not a property of who calls, D-087).
 */
export function otherWritingOf(kind: CardKindId, input: { readonly body_marks?: Marks | null; readonly body_blocks?: Blocks | null }): 'body_marks' | 'body_blocks' | null {
  if (CARD_KINDS[kind].writing === 'editor') return null
  if ((input.body_marks ?? null) !== null) return 'body_marks'
  return (input.body_blocks ?? null) !== null ? 'body_blocks' : null
}

/** The create schema's half of `otherWritingOf`: a new card of a kind the editor does not write names neither. */
export function refuseOtherWritingIn(input: { readonly kind: CardKindId; readonly body_marks?: Marks | null; readonly body_blocks?: Blocks | null }, ctx: z.RefinementCtx): void {
  const other = otherWritingOf(input.kind, input)
  if (other !== null) ctx.addIssue({ code: 'custom', path: [other], message: `a ${input.kind} card is not written in the editor: its ${other} are set on the read screen or not at all` })
}

/** That the marks and the paragraphs fit the text they are on, and the paragraphs are on a kind the editor writes. */
export function assertTextFits(
  row: { readonly kind: CardKindId; readonly body: string; readonly body_marks: Marks | null; readonly body_blocks: Blocks | null },
  ctx: z.RefinementCtx,
): void {
  const marks = marksMisfit(row.body, row.body_marks)
  if (marks !== null) ctx.addIssue({ code: 'custom', path: ['body_marks'], message: marks })
  const blocks = blocksMisfit(row.body, row.body_blocks)
  if (blocks !== null) ctx.addIssue({ code: 'custom', path: ['body_blocks'], message: blocks })
  if (row.body_blocks !== null && CARD_KINDS[row.kind].writing !== 'editor') {
    ctx.addIssue({ code: 'custom', path: ['body_blocks'], message: `a ${row.kind} card is not written in the editor, so its paragraphs carry nothing` })
  }
}
