import { z } from 'zod'

import { BrokerTimeSchema, IdSchema, IsoInstantSchema, LocalDaySchema, MinorAmountSchema } from './primitives.ts'
import { SurviveStateSchema } from './survive.ts'

/**
 * **What the live guard keeps of a pyramid's legs and of a profit-lock day** (`pyramid_legs`, `profit_lock_days`,
 * migration 0021; 5L-B2). The DDL holds the same rules by name.
 *
 * Both are readings of live figures that cannot be rebuilt once the stops have moved or the positions are closed, so
 * the guard writes them down as it sees them. Neither is a balance, and neither is ever read into a card.
 */

/** The `DEAL:` ticket of a pyramid's first leg's opening deal — what names a pyramid, on a card and here. */
export const PyramidIdSchema = z.string().regex(/^DEAL:[1-9][0-9]{0,19}$/, 'a pyramid is named by a DEAL: ticket')

export const LegIndexSchema = z.int().min(1).max(99)

/** One leg, as first seen with a risk the guard could compute. One row per position of an account, written once. */
export const PyramidLegSchema = z.strictObject({
  account_id: IdSchema,
  position_id: z.int().positive(),
  broker_day: LocalDaySchema,
  pyramid_id: PyramidIdSchema,
  leg_index: LegIndexSchema,
  /** R before this leg: the room left once it was open, plus what it used. May be negative. */
  room_before_minor: MinorAmountSchema,
  /** What the formula allowed this leg; null when an earlier leg's row is missing — a chain is not guessed across. */
  allowed_risk_minor: MinorAmountSchema.nonnegative().nullable(),
  /** Entry → stop × volume as first seen, without the cost of closing: the LIVE measure (Addendum §3). */
  risk_minor: MinorAmountSchema.nonnegative(),
  broker_time: BrokerTimeSchema,
  occurred_at: IsoInstantSchema,
  /**
   * SURVIVE-1 (0046, D-779): "do I trade tomorrow?" as the tick that first saw this leg answered it, the leg already in
   * the worst case. Null is "not recorded" — a leg seen before 0046, or a backup from before it — never read as `yes`.
   */
  survive_state: SurviveStateSchema.nullable().default(null),
})

/** A broker day the profit lock began on: the day's P/L at the trigger, its peak since, and the last the guard saw. */
export const ProfitLockDaySchema = z
  .strictObject({
    account_id: IdSchema,
    broker_day: LocalDaySchema,
    trigger_day_pnl_minor: MinorAmountSchema,
    peak_day_pnl_minor: MinorAmountSchema,
    peak_broker_time: BrokerTimeSchema,
    last_day_pnl_minor: MinorAmountSchema,
    last_broker_time: BrokerTimeSchema,
  })
  .refine((day) => day.peak_day_pnl_minor >= day.trigger_day_pnl_minor && day.last_day_pnl_minor <= day.peak_day_pnl_minor, {
    message: 'the peak is never below the trigger, nor the last figure above the peak',
    path: ['peak_day_pnl_minor'],
  })

export type PyramidLegRow = z.infer<typeof PyramidLegSchema>
export type ProfitLockDay = z.infer<typeof ProfitLockDaySchema>
