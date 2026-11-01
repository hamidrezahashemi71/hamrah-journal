import { z } from 'zod'

import { brokerDayOfUnix } from '../broker-day.ts'
import { BrokerSymbolSchema } from './deal.ts'
import { PriceScaleSchema } from './instrument.ts'
import { InvalidationKindSchema } from './plan-rules.ts'
import { DirectionSchema, IdSchema, IsoInstantSchema, LocalDaySchema, ScaledPriceSchema } from './primitives.ts'

/**
 * **A #plan's rule that fired, as SIG-A's condition engine kept it** (migration 0053, D-860) — the DDL holds the same
 * rules by name; the pass and a restore both go through this.
 *
 * Written, shown as one calm line, never alerted and never acted on (D-388): no order, no stop move, no Telegram, no
 * toast. Once per plan and condition, and never changed — the bar or minute it fired on is what the review reads.
 */
export const PLAN_CONDITIONS = ['INVALIDATION', 'ONE_R', 'LEG2', 'EXIT_BY_TIME'] as const
export const PlanConditionSchema = z.enum(PLAN_CONDITIONS)
export type PlanCondition = z.infer<typeof PlanConditionSchema>

const MinuteSchema = z.int().positive().refine((seconds) => seconds % 60 === 0, 'a whole minute')

export const PlanConditionEventSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  card_id: IdSchema,
  symbol: BrokerSymbolSchema,
  side: DirectionSchema,
  condition: PlanConditionSchema,
  invalidation_kind: InvalidationKindSchema.nullable(),
  /** The minute it became known, broker clock — a bar's close, the quote's minute, or the exit instant. */
  fired_time: MinuteSchema,
  /** The bar that fired it, broker clock: an INVALIDATION's M5 or M1 bar, a LEG2's M5 signal bar. */
  bar_time: MinuteSchema.nullable(),
  /** What it was judged against: the invalidation level, or the 1R price. */
  level_scaled: ScaledPriceSchema.nullable(),
  /** What crossed it: the close or the bar's extreme, the quote, or the leg-2 signal's E1. */
  price_scaled: ScaledPriceSchema.nullable(),
  price_scale: PriceScaleSchema,
  broker_offset_minutes: z.int().min(-840).max(840).refine((minutes) => minutes % 15 === 0, 'a whole quarter of an hour'),
  broker_day: LocalDaySchema,
  detected_at: IsoInstantSchema,
}).superRefine((row, context) => {
  const say = (message: string): void => { context.addIssue({ code: 'custom', message }) }
  if ((row.condition === 'INVALIDATION') !== (row.invalidation_kind !== null)) say('an invalidation names its kind, and nothing else does')
  if ((row.condition === 'INVALIDATION' || row.condition === 'LEG2') !== (row.bar_time !== null)) say('a bar goes with a bar rule')
  if (row.bar_time !== null && row.bar_time >= row.fired_time) say('a bar fires once it has closed')
  if ((row.condition === 'INVALIDATION' || row.condition === 'ONE_R') !== (row.level_scaled !== null)) say('a level goes with a level rule')
  if ((row.condition === 'EXIT_BY_TIME') !== (row.price_scaled === null)) say('a price goes with a market rule')
  if (row.level_scaled !== null && row.price_scaled !== null) {
    const long = row.side === 'LONG'
    const holds = row.condition === 'INVALIDATION'
      ? (long ? row.price_scaled < row.level_scaled : row.price_scaled > row.level_scaled)
      : (long ? row.price_scaled >= row.level_scaled : row.price_scaled <= row.level_scaled)
    if (!holds) say('the price lies beyond its level')
  }
  if (brokerDayOfUnix(row.fired_time) !== row.broker_day) say('broker_day is the calendar day of fired_time')
})
export type PlanConditionEvent = z.infer<typeof PlanConditionEventSchema>

/** The instant a condition fired, as his clock reads it: `fired_time` is the broker's wall clock, the offset its distance from UTC. */
export const firedInstantMs = (event: Pick<PlanConditionEvent, 'fired_time' | 'broker_offset_minutes'>): number =>
  (event.fired_time - event.broker_offset_minutes * 60) * 1000
