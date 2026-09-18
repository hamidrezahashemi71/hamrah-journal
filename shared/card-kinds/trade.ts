import { z } from 'zod'

import { IdSchema, TimeframeSchema } from '../schemas/primitives.ts'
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
 * ## `from_plan_card_id` — declared on 11c′, and enforced the same day
 *
 * The plan this trade was recorded from (Part 2 §9). Until 11c′ it was deliberately **not** declared,
 * which under D-015's rule forced it NULL on every row and kept D-091's rule unreachable; a test
 * asserted the absence so that declaring it would go red at the moment the enforcement became due.
 * It did, and the enforcement arrived with it:
 *
 * - **the kind it may point at is `linkedFrom`** below, read by `link.ts` — never PLAN written out
 *   anywhere else;
 * - **the plan must be in the same account**, which a CHECK cannot see and `link.ts` refuses;
 * - **write-once**: absent from `UpdateCardInputSchema` and from the repository's UPDATE, like
 *   `balance_at_plan_minor` (D-087). A patch can never re-point a trade at a different plan, and
 *   editing the trade's notes cannot strip it;
 * - `ON DELETE SET NULL` in the DDL: deleting a plan never takes the executed trade with it.
 *
 * Not in `POSITION_COLUMNS`, because the symmetry that list holds is between what a plan intended
 * and what a trade did. The link is the one thing that is asymmetric by nature — it points from the
 * trade to the plan, never back.
 */
export const TradePayloadSchema = z.strictObject({
  body: z.string(),
  timeframe: TimeframeSchema.nullable(),
  ...POSITION_COLUMNS,
  from_plan_card_id: IdSchema.nullable().default(null),
})

export const tradeKind = {
  id: 'TRADE',
  hashtag: '#trade',
  label: 'Trade',
  accent: 'kind-trade',
  schema: TradePayloadSchema,
  hasImages: true,
  affectsBalance: false,
  /** A trade is recorded from a plan — the one link in the lifecycle that is a column (Part 2 §9). */
  linkedFrom: 'PLAN',
  settles: null,
  /**
   * Empty **today**, not forever: a trade is filled from the **opening deal**, and that is its own
   * session. `DEAL:` is a prefix with nothing behind it until then — no history call is on the
   * connector's allow-list (D-237), so there is nothing to fill from.
   */
  filledFromTerminal: [],
} as const satisfies CardKindDefinition

export type TradePayload = z.infer<typeof TradePayloadSchema>
