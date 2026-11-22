import { z } from 'zod'

import { BacktestOutcomeSchema, DayRuleSchema } from './edge-health.ts'
import { IdSchema, MinorAmountSchema } from './primitives.ts'

/**
 * **A shadow signal's line of history, as the day's list and «آمار» read it** (SIG-HIST-1, D-1074) — derived on every
 * read, stored nowhere but in the outcome row it repeats.
 *
 * `verdict` — what the market did by the declared rule (D-951), or why it is not said:
 * - `JUDGED` — the outcome row: the walk's word, the rule's day (TAKEN / BUSY / CAPPED / DAY_STOP — his Q2: shown apart
 *   from what he did), and the hypothetical net and R at the fixed 1 % of 10 000.00 (R5: one size, so R is net ÷ 100.00);
 * - `OPEN` — its broker day is not over: judged after the close (his Q1);
 * - `NO_BAR` — MetaTrader's history held the day but not the signal's minute (this process's look said so);
 * - `UNWALKABLE` — the records say the rule can never walk it: no instrument, another scale, below the minimum lot;
 * - `NOT_JUDGED` — a past day with no row yet and nothing this process can say why — never a guess.
 */
export const SignalVerdictSchema = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('JUDGED'), outcome: BacktestOutcomeSchema, day_rule: DayRuleSchema, net_minor: MinorAmountSchema, r_hundredths: z.int(),
  }),
  z.strictObject({ state: z.literal('OPEN') }),
  z.strictObject({ state: z.literal('NO_BAR') }),
  z.strictObject({ state: z.literal('UNWALKABLE'), reason: z.enum(['NO_INSTRUMENT', 'OTHER_SCALE', 'NO_SIZE']) }),
  z.strictObject({ state: z.literal('NOT_JUDGED') }),
])
export type SignalVerdict = z.infer<typeof SignalVerdictSchema>

/** What he did (`shared/edge-health/actions.ts`): taken · sent, not filled · plan made · let pass · not known. */
export const SignalActionSchema = z.enum(['TAKEN', 'SENT_UNFILLED', 'PLAN_MADE', 'LET_PASS', 'UNKNOWN'])

/**
 * His trade's own figures, beside the hypothetical: `NONE` (no trade, or not recorded yet), `OPEN` (open, or closed only
 * in part — no figure until it is whole), `CLOSED` its net by the balance terms and its R on its own stop (`tradeOutcome`,
 * «آمار»'s own) — R null when the stop is not known, never 0.
 */
export const SignalRealSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('NONE') }),
  z.strictObject({ state: z.literal('OPEN') }),
  z.strictObject({ state: z.literal('CLOSED'), net_minor: MinorAmountSchema, r_hundredths: z.int().nullable() }),
])
export type SignalReal = z.infer<typeof SignalRealSchema>

export const SignalHistoryRowSchema = z.strictObject({
  signal_id: IdSchema,
  verdict: SignalVerdictSchema,
  action: SignalActionSchema,
  plan_card_id: IdSchema.nullable(),
  trade_card_id: IdSchema.nullable(),
  real: SignalRealSchema,
})
export type SignalHistoryRow = z.infer<typeof SignalHistoryRowSchema>
