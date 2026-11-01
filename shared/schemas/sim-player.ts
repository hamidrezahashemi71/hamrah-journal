import { z } from 'zod'

import { brokerDayOfUnix } from '../broker-day.ts'
import { BrokerSymbolSchema } from './deal.ts'
import { PriceScaleSchema } from './instrument.ts'
import { DirectionSchema, IdSchema, IsoInstantSchema, LocalDaySchema, ScaledPriceSchema } from './primitives.ts'
import { ProposalLabelSchema } from './signal.ts'

/**
 * **The simulator's mechanical player: its twin account, and every hit it decided** (migration 0055, SIM-4, D-882) — the
 * DDL holds the same rules by name; the player, the toggle and a restore all go through these.
 *
 * Machine-written, as `signals` is (D-863): both go with their account (CASCADE), and neither is among the counts an
 * account's delete confirmation names — he wrote none of it.
 */

/**
 * **A twin account, and whose rules it plays by** — the marker that makes an account the player's, and its switch. The
 * twin is a SIM account bound to the player's own login on the replay (SIM-P1); his account's rules are read live, so
 * none is copied here. His account deleted, the twin stays marked (its cards read-only for good), played by no pass.
 */
export const SimPlayerSchema = z.strictObject({
  /** The twin. */
  account_id: IdSchema,
  /** His SIM account; null once it is deleted. */
  of_account_id: IdSchema.nullable(),
  is_on: z.boolean(),
  switched_at: IsoInstantSchema,
  created_at: IsoInstantSchema,
}).refine((row) => row.of_account_id !== row.account_id, 'a twin is never its own account')
export type SimPlayer = z.infer<typeof SimPlayerSchema>

/** Why the player left a hit (`shared/sim/player/decide.ts`, in the order it asks). */
export const SKIP_REASONS = ['OFF', 'NO_RISK_PCT', 'HOLDING', 'DAY_CAP', 'MAX_TRADES', 'RR_BELOW_MIN', 'NO_STOP_DISTANCE', 'BELOW_MIN_LOT'] as const
export type SkipReason = (typeof SKIP_REASONS)[number]

const MinuteSchema = z.int().positive().refine((seconds) => seconds % 60 === 0, 'a whole minute')

/**
 * **One SP2L hit the player decided — taken or skipped, and why** (the owner's rulings R2–R6). Written once, complete,
 * with its #plan when taken, and never changed: the plan's source record (P2 — every figure is the detector's), and
 * what keeps a hit from ever being decided twice, so switching the player back on never back-fills (scope-warden).
 */
export const MechanicalPlaySchema = z.strictObject({
  id: IdSchema,
  /** The twin. */
  account_id: IdSchema,
  symbol: BrokerSymbolSchema,
  /** The signal bar's opening minute, broker clock — the hit's identity, as in `signals` (0052). */
  signal_time: MinuteSchema,
  /** The key bar's opening minute: the hit is known from its close, when a taken order is set up. */
  key_time: MinuteSchema,
  broker_day: LocalDaySchema,
  side: DirectionSchema,
  /** The 09:30 proposal it was decided under (R2): with-direction only on a trend day. */
  context: ProposalLabelSchema,
  price_scale: PriceScaleSchema,
  e1_scaled: ScaledPriceSchema,
  sl_scaled: ScaledPriceSchema,
  tp_scaled: ScaledPriceSchema,
  atr_scaled: ScaledPriceSchema,
  decision: z.enum(['TAKE', 'SKIP']),
  reason: z.enum(SKIP_REASONS).nullable(),
  lots_hundredths: z.int().positive().nullable(),
  risk_minor: z.int().nonnegative().nullable(),
  /** The order on the player's book (SIM-P5) — the ticket the #plan holds. */
  order_ticket: z.string().regex(/^ORDER:[1-9][0-9]*$/).nullable(),
  plan_card_id: IdSchema.nullable(),
  decided_at: IsoInstantSchema,
}).refine((row) => row.key_time > row.signal_time, 'the key bar follows the signal bar')
  .refine((row) => row.broker_day === brokerDayOfUnix(row.signal_time), "a play's day is its signal's broker day")
  .refine((row) => !((row.context === 'UP' && row.side === 'SHORT') || (row.context === 'DOWN' && row.side === 'LONG')), 'on a trend day, with the trend only')
  .refine((row) => (row.side === 'LONG' ? row.sl_scaled < row.e1_scaled && row.e1_scaled < row.tp_scaled : row.tp_scaled < row.e1_scaled && row.e1_scaled < row.sl_scaled), 'the stop and the target on their sides of E1')
  .refine((row) => (row.decision === 'TAKE') === (row.reason === null), 'a skip says why, and a take does not')
  .refine((row) => [row.lots_hundredths, row.risk_minor, row.order_ticket, row.plan_card_id].every((value) => (value !== null) === (row.decision === 'TAKE')), 'a take names its size, its order and its plan, and a skip none')
export type MechanicalPlay = z.infer<typeof MechanicalPlaySchema>
