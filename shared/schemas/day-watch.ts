import { z } from 'zod'

import { brokerDayOfUnix } from '../broker-day.ts'
import { IdSchema, LocalDaySchema } from './primitives.ts'

/**
 * **Was the journal watching? — one row per account and broker day** (migration 0064, WATCH-1, D-955). Machine-written
 * by SIG-A's pass and by every read that measures the broker's clock; nothing else writes it.
 *
 *   first_read_time / last_read_time   the first and last broker minute in 09:30–15:13 at which SIG-A's pass looked
 *                                      with MetaTrader answering (broker-unix, as `signals.signal_time`). Both null on
 *                                      a row a clock reading alone made: the pass never looked that day
 *   clock_reads                        reads that measured the broker's clock for this account that day — can be 0 on
 *                                      a fully watched quiet day: the clock is measured on a deals read, not each minute
 *   detector_minutes                   minutes 10:32–15:13 whose detector read came back with the day's bars
 *   last_detector_time                 the newest minute counted — a minute is counted only when newer, so a restart or
 *                                      the clock stepping back never counts one twice; null exactly when none is counted
 *
 * Whether the 09:30 proposal exists is NOT here: `context_proposals` holds it on the same key, and a copy could disagree
 * (the owner's R4). Each rule here is one the table holds too, so a restore that bypasses the repository meets the same.
 */
const MINUTE_SECONDS = 60
const MINUTES_IN_A_DAY = 24 * 60

/** A broker minute: a whole, positive, minute-aligned broker-unix time. */
const BrokerMinuteSchema = z.number().int().positive().refine((time) => time % MINUTE_SECONDS === 0, 'expected a whole broker minute')

export const DayWatchRowSchema = z
  .strictObject({
    account_id: IdSchema,
    broker_day: LocalDaySchema,
    first_read_time: BrokerMinuteSchema.nullable(),
    last_read_time: BrokerMinuteSchema.nullable(),
    clock_reads: z.number().int().nonnegative(),
    detector_minutes: z.number().int().min(0).max(MINUTES_IN_A_DAY),
    last_detector_time: BrokerMinuteSchema.nullable(),
  })
  // `day_watch_reads_go_together` and `day_watch_reads_in_order`.
  .refine((row) => (row.first_read_time === null) === (row.last_read_time === null), 'the first and the last read are written together')
  .refine((row) => row.first_read_time === null || row.last_read_time === null || row.first_read_time <= row.last_read_time, 'the first read is not after the last')
  // `day_watch_reads_on_its_day` (the counted minute is on it by the next rule).
  .refine((row) => [row.first_read_time, row.last_read_time, row.last_detector_time].every((time) => time === null || brokerDayOfUnix(time) === row.broker_day), 'every minute is on the row’s own broker day')
  // `day_watch_detector_count_goes_with_its_minute`.
  .refine((row) => (row.detector_minutes === 0) === (row.last_detector_time === null), 'a counted minute is named exactly when one is counted')
  // `day_watch_detector_within_the_reads`: a detector read is a read.
  .refine((row) => row.last_detector_time === null || (row.first_read_time !== null && row.last_read_time !== null && row.first_read_time <= row.last_detector_time && row.last_detector_time <= row.last_read_time), 'a counted minute lies within the day’s first and last read')
export type DayWatchRow = z.infer<typeof DayWatchRowSchema>
