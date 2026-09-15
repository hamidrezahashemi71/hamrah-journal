import { z } from 'zod'

import {
  DirectionSchema,
  MinorAmountSchema,
  RiskInputModeSchema,
  RiskPctBpSchema,
  ScaledPriceSchema,
  SymbolSchema,
  VolumeLotsSchema,
} from '../schemas/primitives.ts'

/**
 * The columns a card carrying a position declares. **`#plan` and `#trade` declare exactly these,
 * and that is the point.**
 *
 * `PHASE2_PLAN_CARD_SPEC.md` Part 2 §10 gives the two kinds identical fields — intended on a plan,
 * actual on a trade — because that symmetry is the only thing that makes the later question, *"did
 * I do what I said I would?"*, answerable at all. §10 says in words that the schema must not drift
 * between them. One declaration is what makes drift impossible; two copies and a comment asking
 * nicely is what §10 was worried about.
 *
 * It lives in `shared/card-kinds/` rather than in `shared/schemas/` because what it describes is
 * *what a kind may declare*, which is this folder's subject. A kind spreads it; nothing outside a
 * kind reads it.
 *
 * ## Why every one of them is nullable
 *
 * Two separate reasons, and neither is laziness:
 *
 * 1. The trades already in the journal predate these columns. Migration 0002 copied them across
 *    with NULL for every one, and a required field would make `CardSchema.parse` throw on every
 *    read of a row that is perfectly fine — a 500 on the day view, for old data.
 * 2. He back-fills. A trade written up at 23:00 from memory may never get a target price, and a
 *    journal that refuses the entry because one box is empty is a journal he stops writing in.
 *
 * `.default(null)` throughout for D-086's reason: `CardRowSchema` is a `strictObject`, so without a
 * default every key is *required* — and a backup's `journal.json` holds rows written by whatever
 * schema was current when it was taken. A column added later would refuse every older backup, at
 * the one moment nobody can afford it.
 *
 * The rules that *are* enforced live where they can be stated without guessing: the DDL CHECKs in
 * migrations 0002 and 0003 (a price is positive, a volume is not zero, a direction is one of two),
 * and the two cross-column rules in `shared/schemas/card.ts` — the stop on the losing side, and a
 * scaled price needing the symbol that scales it — neither of which names a kind (D-088).
 */
export const POSITION_COLUMNS = {
  symbol: SymbolSchema.nullable().default(null),
  direction: DirectionSchema.nullable().default(null),
  entry_price_scaled: ScaledPriceSchema.nullable().default(null),
  stop_price_scaled: ScaledPriceSchema.nullable().default(null),
  target_price_scaled: ScaledPriceSchema.nullable().default(null),
  volume_lots_hundredths: VolumeLotsSchema.nullable().default(null),
  risk_input_mode: RiskInputModeSchema.nullable().default(null),
  /**
   * **Intent, not outcome** — the risk he *asked for*, as a percentage of `balance_at_plan_minor`.
   *
   * Do not read it as the risk he ran. That is a function of the volume after it was floored to the
   * lot step, derived on every render and never stored — exactly like the balance (D-003). A request
   * typed in money is snapped to a whole basis point of the balance (D-127), which loses nothing real:
   * nobody intends 1.5037%. `DECISIONS_after_11d.md` §2.
   *
   * Carried to the next `cards` rebuild, not built: `risk_amount_minor` for a request typed in money,
   * and a CHECK tying `risk_input_mode` to this column (D-134).
   */
  risk_pct_bp: RiskPctBpSchema.nullable().default(null),
  /**
   * Server-owned and written once, on create — absent from `CreateCardInput` and
   * `UpdateCardInput`, so no form can send it. Declared here regardless, because the registry is
   * what tells the row schema and the DDL which kinds may carry the column at all (D-015), and
   * what tells the create route to compute one (D-087).
   */
  balance_at_plan_minor: MinorAmountSchema.nullable().default(null),
} as const

/** The column names, for the test that proves the two kinds have not drifted apart. */
export const POSITION_COLUMN_NAMES = Object.keys(POSITION_COLUMNS)

/** The shape a form works in: the position columns and nothing else. */
export type PositionColumns = z.infer<z.ZodObject<typeof POSITION_COLUMNS>>

/**
 * **The columns whose presence means a card carries a position.** The one answer to *"does this card
 * have a position?"* — read by the form, to choose between showing nothing and showing the defaults
 * (D-120), and by `listOpenPlans`, to keep a plan that is only words out of the strip (11d). Two
 * copies of this list would drift, which is D-003's argument about the balance at the size of a set.
 *
 * Every column a person can set is here, not just the prices: a direction or a risk percentage with no
 * price is a position, and treating it as none is D-101. Two are deliberately absent:
 *
 * - `risk_input_mode` — it never travels without `risk_pct_bp`, so it can add nothing to the answer.
 * - `balance_at_plan_minor` — the create route writes it on **every** card of a kind that declares it
 *   (D-087), a words-only plan included. It says what the balance was, not that he described a trade.
 */
export const POSITION_FACT_COLUMNS = [
  'symbol',
  'direction',
  'entry_price_scaled',
  'stop_price_scaled',
  'target_price_scaled',
  'volume_lots_hundredths',
  'risk_pct_bp',
] as const satisfies readonly (keyof PositionColumns)[]

export type PositionFactColumn = (typeof POSITION_FACT_COLUMNS)[number]

/**
 * Whether a card carries a position. A seed may omit a column entirely; absent and null are the same
 * empty box here.
 */
export function hasPosition(card: Partial<Pick<PositionColumns, PositionFactColumn>>): boolean {
  return POSITION_FACT_COLUMNS.some((column) => card[column] !== null && card[column] !== undefined)
}
