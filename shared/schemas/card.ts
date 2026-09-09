import { z } from 'zod'

import { CARD_KINDS, CardKindIdSchema } from '../card-kinds/index.ts'
import {
  IdSchema,
  IsoInstantSchema,
  LocalDaySchema,
  MinorAmountSchema,
  TimeframeSchema,
} from './primitives.ts'

/**
 * The `cards` row, field for field with SPEC.md §3.
 *
 * The columns as the table holds them, with the kind-dependent ones nullable — and then the
 * two kind-conditional CHECK constraints from §3 applied on top:
 *
 *   CHECK ( (kind =  'RESULT' AND profit_minor >= 0 AND loss_minor >= 0)
 *        OR (kind <> 'RESULT' AND profit_minor IS NULL AND loss_minor IS NULL) )
 *   CHECK ( kind IN ('ANALYSIS','TRADE') OR timeframe IS NULL )
 *
 * Those rules are not restated here. They are *read off the registry*: a column belongs to a
 * kind exactly when that kind's payload schema declares it, and the payload schema also says
 * whether it may be null. So a fifth card kind needs no edit in this file — which is the
 * whole point of ARCHITECTURE.md §3, applied to the row shape as well as to the UI.
 *
 * Note there is no `hashtag` column — the hashtag is a fixed rendering of `kind`, declared
 * in the registry (SPEC.md §3).
 */
const CardRowSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  /** The LOCAL journal day, from the user's own clock — not a UTC date. */
  day: LocalDaySchema,
  kind: CardKindIdSchema,
  occurred_at: IsoInstantSchema,
  timeframe: TimeframeSchema.nullable(),
  body: z.string(),
  profit_minor: MinorAmountSchema.nonnegative().nullable(),
  loss_minor: MinorAmountSchema.nonnegative().nullable(),
  /** Position within its day. Not constrained by the DB; non-negative by construction. */
  sort_index: z.int().nonnegative(),
  created_at: IsoInstantSchema,
  updated_at: IsoInstantSchema,
})

/**
 * The columns whose legality depends on the kind. Everything else is common to every card.
 * If a fifth kind introduces another such column, it is added here and to that kind's
 * payload schema — nowhere else.
 */
const KIND_CONDITIONAL_COLUMNS = ['timeframe', 'profit_minor', 'loss_minor'] as const

export const CardSchema = CardRowSchema.superRefine((row, ctx) => {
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
})

export type Card = z.infer<typeof CardSchema>
