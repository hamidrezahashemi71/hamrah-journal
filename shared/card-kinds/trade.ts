import { z } from 'zod'

import {
  DirectionSchema,
  MinorAmountSchema,
  RiskInputModeSchema,
  RiskPctBpSchema,
  ScaledPriceSchema,
  SymbolSchema,
  TimeframeSchema,
  VolumeLotsSchema,
} from '../schemas/primitives.ts'
import type { CardKindDefinition } from './types.ts'

/**
 * The entry itself. What was taken and why — never what it earned; that is a RESULT.
 *
 * ## The position columns, and why every one of them is nullable
 *
 * `PHASE2_PLAN_CARD_SPEC.md` Part 2 §10 gives `#trade` and `#plan` **identical** fields — intended
 * on a plan, actual on a trade — and that symmetry is what makes the later question ("did I do
 * what I said I would?") answerable at all. So this list and `#plan`'s must not drift apart when
 * 11c adds the second one.
 *
 * Nullable is **correctness, not laziness**, and there are two separate reasons:
 *
 * 1. The trades already in the journal predate these columns. Migration 0002 copies them across
 *    with NULL for every one, and a required field would make `CardSchema.parse` throw on every
 *    read of a row that is perfectly fine — a 500 on the day view, for old data.
 * 2. He back-fills. A trade written up at 23:00 from memory may never get a target price, and a
 *    journal that refuses the entry because one box is empty is a journal he stops writing in.
 *
 * The rules that *are* enforced live where they can be stated without guessing: the DDL CHECKs in
 * 0002 (a price is positive, a volume is not zero, a direction is one of two), and the cross-field
 * stop-side rule in `shared/schemas/card.ts`, which names no kind.
 *
 * `risk_pct_bp` is the risk he **asked for**. What is really at risk is a function of the volume
 * after it was floored to the lot step, and it is derived on every render, never stored — exactly
 * like the balance (D-003), and for the same reason.
 */
export const TradePayloadSchema = z.strictObject({
  body: z.string(),
  timeframe: TimeframeSchema.nullable(),

  /**
   * `.default(null)` throughout, mirroring `CardRowSchema` and saying the same thing: **a trade
   * with no position on it is still a trade.** That is not a hypothetical — it is the two he
   * back-filled by hand before these columns existed, and it is every trade written up from
   * memory at 23:00 that never gets a target price.
   */
  symbol: SymbolSchema.nullable().default(null),
  direction: DirectionSchema.nullable().default(null),
  entry_price_scaled: ScaledPriceSchema.nullable().default(null),
  stop_price_scaled: ScaledPriceSchema.nullable().default(null),
  target_price_scaled: ScaledPriceSchema.nullable().default(null),
  volume_lots_hundredths: VolumeLotsSchema.nullable().default(null),
  risk_input_mode: RiskInputModeSchema.nullable().default(null),
  risk_pct_bp: RiskPctBpSchema.nullable().default(null),
  /**
   * Server-owned and written once, on create — absent from `CreateCardInput` and
   * `UpdateCardInput`, so no form can send it. Declared **here** regardless, because the registry
   * is what tells the row schema and the DDL which kinds may carry the column at all (D-015), and
   * what tells the create route to compute one.
   */
  balance_at_plan_minor: MinorAmountSchema.nullable().default(null),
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
