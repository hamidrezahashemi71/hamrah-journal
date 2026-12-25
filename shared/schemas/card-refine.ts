import type { z } from 'zod'

import { CARD_KINDS, kindRecordedFrom, movesInDay } from '../card-kinds/index.ts'
import { assertAuthorship } from './card-authorship.ts'
import { KIND_CONDITIONAL_COLUMNS } from './card-kind-columns.ts'
import { assertLegHasItsPyramid, assertPriceHasItsInstrument, assertStopOnLosingSide } from './card-rules.ts'
import { assertTextFits } from './card-text.ts'
import type { CardRow } from './card.ts'
import { assertExcursionIsWhole } from './excursion-facts.ts'
import { assertExitPriceHasItsScale } from './exit-facts.ts'
import { assertPlaceIsWhole } from './feed-place.ts'
import { assertNestingIsWhole } from './live-facts.ts'
import { assertHypoIsWhole } from './missed-facts.ts'
import { assertPlanCancel } from './plan-cancel.ts'
import { assertPlanMarks } from './plan-marks.ts'
import { assertPlanParts } from './plan-parts.ts'
import { assertPlanBuildIsWhole } from './plan-rules.ts'
import { assertTypedRiskIsWhole } from './typed-risk.ts'

/**
 * **The rules between a card row's columns** — `CardSchema`'s refinement, moved whole out of `card.ts` when 0071's two
 * columns would have taken that file past CLAUDE.md rule 11 (PLAYS-1C, `file-length.test.ts`): the columns stay there,
 * the rules that read across them are here. Nothing in them changed.
 *
 * The kind's own payload schema judges the columns it declares, a column it does not declare must be NULL (the
 * kind-conditional CHECKs, read off the registry), then each group's own sentence for its CHECK.
 */
export function refineCardRow(row: CardRow, ctx: z.RefinementCtx): void {
  const payloadShape = CARD_KINDS[row.kind].schema.shape
  const columns: Record<string, unknown> = row

  // The kind's own payload schema judges the columns it declares — including whether each
  // may be null. RESULT requires its two money columns; ANALYSIS allows a null timeframe.
  const declared = Object.keys(payloadShape)
  const payload = Object.fromEntries(declared.map((key) => [key, columns[key]]))
  const parsed = CARD_KINDS[row.kind].schema.safeParse(payload)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message })
    }
  }

  // A column the kind does not declare must be NULL, exactly as the CHECK says.
  for (const column of KIND_CONDITIONAL_COLUMNS) {
    if (!declared.includes(column) && columns[column] !== null) {
      ctx.addIssue({
        code: 'custom',
        path: [column],
        message: `a ${row.kind} card carries no ${column}`,
      })
    }
  }

  assertStopOnLosingSide(row, ctx)
  assertPriceHasItsInstrument(row, ctx)
  assertLegHasItsPyramid(row, ctx)
  assertExitPriceHasItsScale(row, ctx)
  assertAuthorship(row, ctx)
  assertExcursionIsWhole(row, ctx)
  assertHypoIsWhole(row, ctx)
  assertTypedRiskIsWhole(row, ctx)
  assertPlanBuildIsWhole(row, ctx)
  assertPlanCancel(row, ctx) // its structural cancel against its entry (0079, PLAN-CANCEL-1A)
  assertPlanParts(row, ctx) // its two halves: the targets' order, and a first half less than the total (0096, PLAN-PARTS-2)
  assertNestingIsWhole(row, ctx)
  assertPlaceIsWhole(row, movesInDay(row.kind), ctx)
  assertPlanMarks(row, ctx, kindRecordedFrom(row.kind) !== null) // «نمایش روی چارت» only on a #plan (0065, D-961); AUTO_1R is 1R (0068)
  if (row.ref !== null && !row.ref.startsWith(`${CARD_KINDS[row.kind].refLetter}-`)) ctx.addIssue({ code: 'custom', path: ['ref'], message: `a ${row.kind} card's reference id starts with ${CARD_KINDS[row.kind].refLetter}-` })
  assertTextFits(row, ctx)
}
