import { z } from 'zod'

import { IdSchema, LocalDaySchema } from './primitives.ts'

/**
 * **«مکث» — a pause of the trading day, a day fact** (PAUSE-1, migration 0088, D-1119; the owner's ruling of 2026-11-25
 * 15:42). One row per pause: when it began, its planned end — always written — and, only when a press cut it short, when
 * and by what. How it ended is read from the row (`shared/day-pause/rule.ts`), never written by a loop. Never a gate on its
 * own and never a mistake (ruled): no alert, no guard line, no rule id. Each rule below is one the table holds too, under
 * the name given (D-087).
 */

/** `day_pause_span_is_known` — «تا خودم ادامه دهم» (its planned end the trading day's end) or a time he chose. */
export const PAUSE_SPANS = ['UNTIL_RESUMED', 'TIMED'] as const
export const PauseSpanSchema = z.enum(PAUSE_SPANS)
export type PauseSpan = z.infer<typeof PauseSpanSchema>

/** `day_pause_ended_by_is_known` — the press that cut it short: his play («ادامه»), or his stop («پایان روز»). */
export const PAUSE_ENDED_BY = ['OWNER', 'DAY_END'] as const
export const PauseEndedBySchema = z.enum(PAUSE_ENDED_BY)
export type PauseEndedBy = z.infer<typeof PauseEndedBySchema>

/** The popover's timed choices, in minutes — the one list (C14). */
export const PAUSE_SPANS_MINUTES = [15, 30, 60] as const

/** The minutes of a day: «تا ساعت …» names one of them, 0 the day's first. */
export const DAY_MINUTES = 24 * 60

/**
 * `day_pause_within_its_day` — the table's backstop beside the server's bound (the trading day's end): a pause lies on its own
 * day, give or take any zone, and spans 25 hours at most — a day of his own clock may have 25 (daylight saving's fall-back).
 */
export const PAUSE_SPAN_MAX_MS = 25 * 60 * 60_000
const DAY_MS = DAY_MINUTES * 60_000

/**
 * An instant as this table holds it (`day_pause_from_is_utc` and its two siblings): UTC, with milliseconds (`toISOString()`)
 * or none — never another fraction, which SQLite and `Date.parse` would round apart.
 */
const PauseInstantSchema = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/, 'expected a UTC instant, its milliseconds three digits or none')
  .refine((text) => !Number.isNaN(Date.parse(text)), 'expected a real instant')

/** One pause, as the table holds it. */
export const DayPauseSchema = z
  .strictObject({
    id: IdSchema,
    account_id: IdSchema,
    /** The day it was pressed on, by the header's rule (`headerCallDay`): the broker day, or his own for no login. */
    broker_day: LocalDaySchema,
    paused_at: PauseInstantSchema,
    span: PauseSpanSchema,
    /** Its planned end, always written: the time he chose, or the trading day's end. */
    ends_at: PauseInstantSchema,
    /** Written only by a press that cut it short, strictly before `ends_at` — with `ended_by`, or neither. */
    ended_at: PauseInstantSchema.nullable(),
    ended_by: PauseEndedBySchema.nullable(),
  })
  .superRefine((pause, ctx) => {
    const from = Date.parse(pause.paused_at)
    const end = Date.parse(pause.ends_at)
    // `day_pause_end_is_utc_and_after_its_start`
    if (end <= from) ctx.addIssue({ code: 'custom', path: ['ends_at'], message: 'a pause ends after it begins' })
    // `day_pause_within_its_day`
    const midnight = Date.parse(`${pause.broker_day}T00:00:00Z`)
    if (from < midnight - DAY_MS || end > midnight + 2 * DAY_MS || end - from > PAUSE_SPAN_MAX_MS) ctx.addIssue({ code: 'custom', path: ['ends_at'], message: 'a pause lies on its own day and spans 25 hours at most' })
    // `day_pause_ended_both_or_neither`
    if ((pause.ended_at === null) !== (pause.ended_by === null)) ctx.addIssue({ code: 'custom', path: ['ended_by'], message: 'a pause cut short says when and by what, or neither' })
    // `day_pause_cut_short_within_its_span`
    if (pause.ended_at !== null) {
      const cut = Date.parse(pause.ended_at)
      if (cut < from || cut >= end) ctx.addIssue({ code: 'custom', path: ['ended_at'], message: 'a pause is cut short at or after its start and before its planned end' })
    }
  })
export type DayPause = z.infer<typeof DayPauseSchema>

/**
 * **What the pause press sends** — the popover's choice; the instant, the day and the end are the server's. A minute is of
 * the day's own clock (`dayMinuteMs`): the broker's for an account bound to a login, his own for one bound to none.
 */
export const DayPauseChoiceSchema = z.discriminatedUnion('until', [
  z.strictObject({ until: z.literal('resumed') }),
  z.strictObject({ until: z.literal('minutes'), minutes: z.literal(PAUSE_SPANS_MINUTES) }),
  z.strictObject({ until: z.literal('broker_minute'), minute: z.int().min(0).max(DAY_MINUTES - 1) }),
])
export type DayPauseChoice = z.infer<typeof DayPauseChoiceSchema>

/**
 * **The clock a trading day is named by** (`dayEdgeOf`): the account's broker clock at its measured offset, or his own for an
 * account bound to no login. Sent with today's rules so the page reads the day's minutes on the server's own clock.
 */
export const DayClockSchema = z.discriminatedUnion('zone', [
  z.strictObject({ zone: z.literal('broker'), offset_minutes: z.int() }),
  z.strictObject({ zone: z.literal('local') }),
])
export type DayClock = z.infer<typeof DayClockSchema>

/** Why a pause was not set, or not ended — a code the page says in his words (C3), never the server's. */
export type PauseRefusal = 'NO_CLOCK' | 'DAY_ENDED' | 'PAUSED' | 'NOT_LATER' | 'PAST_DAY_END' | 'NOT_PAUSED'
