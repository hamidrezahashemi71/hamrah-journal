import { z } from 'zod'

import { TimeframeSchema } from '../schemas/primitives.ts'
import { POSITION_COLUMNS } from './position.ts'
import type { CardKindDefinition } from './types.ts'

/**
 * The entry itself. What was taken and why — never what it earned; that is a RESULT.
 *
 * ## The position columns come from `position.ts`
 *
 * `PHASE2_PLAN_CARD_SPEC.md` Part 2 §10 gives `#trade` and `#plan` **identical** fields — actual
 * on a trade, intended on a plan — and that symmetry is what makes the later question ("did I do
 * what I said I would?") answerable at all. §10 says the two schemas must not drift; 11b wrote the
 * list out here with a comment saying so, and 11c replaced the comment with one shared
 * declaration, which is the version that cannot drift. Every note about why each column is
 * nullable moved there with it.
 *
 * ## What Part 5 says about this kind specifically
 *
 * *A trade is what happened.* Entry is the fill, stop is what was actually set, volume is what was
 * actually sent — four facts, not four choices, so **the volume is typed and the risk is
 * computed**. That is a fact about the form, not about this schema: the columns are the same ones
 * a plan carries, and the difference lives in which of them `TradeForm` renders as inputs.
 *
 * ## `from_plan_card_id` is not declared, and that is load-bearing
 *
 * The column exists (migration 0002) and a trade is the only kind whose DDL CHECK permits it. It
 * is **not** in this schema, which under D-015's rule — a column belongs to a kind exactly when
 * that kind's payload schema declares it — means `CardSchema` forces it NULL on every row.
 *
 * So D-091's application-layer rule (a trade may link only to a card whose kind is PLAN, in the
 * same account) is not merely unbuilt, it is **unreachable**: no code path can populate the link.
 * It is declared, and enforced, in the session that builds the "Record the trade" button.
 * `trade.test.ts` asserts the absence, so the day that stops being true is a red test rather than
 * a silent gap.
 */
export const TradePayloadSchema = z.strictObject({
  body: z.string(),
  timeframe: TimeframeSchema.nullable(),
  ...POSITION_COLUMNS,
})

export const tradeKind = {
  id: 'TRADE',
  hashtag: '#trade',
  label: 'Trade',
  accent: 'kind-trade',
  schema: TradePayloadSchema,
  hasImages: true,
  affectsBalance: false,
} as const satisfies CardKindDefinition

export type TradePayload = z.infer<typeof TradePayloadSchema>
