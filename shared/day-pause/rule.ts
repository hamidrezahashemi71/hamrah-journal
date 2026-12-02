import { brokerMidnight } from '../broker-day.ts'
import { DAY_MINUTES, type DayClock, type DayPause, type DayPauseChoice, type PauseEndedBy, type PauseSpan } from '../schemas/day-pause.ts'

/**
 * **«مکث», the pure rule** (PAUSE-1, D-1119) — a pause's planned end, whether it is in force, how it ended. No clock is read
 * here: every instant arrives as an argument, and the day's clock with it (`DayEdge`, from `dayEdgeOf` on the server).
 *
 * **In force at T: `paused_at ≤ T < (ended_at ?? ends_at)`** — half-open, so a pause may begin at the instant another ended,
 * and the trading day's end clears an open one by itself (its `ends_at` is at most that end), as `day_ends`' does (D-665).
 * Instants are compared by `Date.parse`, never as text: an instant with milliseconds and one without compare truly.
 */

/** The clock a day is named by: the account's broker clock at its measured offset, or his own for an account bound to no login. */
export type { DayClock }

/** A trading day: its name, by the header's rule, and its clock — its start and end are read from the two (`dayMinuteMs`). */
export interface DayEdge {
  readonly day: string
  readonly clock: DayClock
}

/**
 * **The instant a minute of the day is, on the day's own clock** — 0 its start, `DAY_MINUTES` its end. On a broker clock the
 * broker's midnight (`brokerMidnight`) moved by its offset, as `utcOfBrokerUnix` reads one; on his own, the wall clock's
 * (`new Date(y, m, d, 0, minute)` — the platform's zone, never a fixed offset, so a day of 23 or 25 hours ends at its own
 * midnight).
 */
export function dayMinuteMs(edge: DayEdge, minute: number): number {
  if (edge.clock.zone === 'broker') return (brokerMidnight(edge.day) + minute * 60 - edge.clock.offset_minutes * 60) * 1000
  const [year = 0, month = 0, date = 0] = edge.day.split('-').map(Number)
  return new Date(year, month - 1, date, 0, minute).getTime()
}

/** An instant as the day's own clock reads it, MetaTrader's way: whole seconds as if that wall clock were UTC. */
export function clockUnixOf(clock: DayClock, ms: number): number {
  if (clock.zone === 'broker') return Math.floor(ms / 1000) + clock.offset_minutes * 60
  return Math.floor(ms / 1000) - new Date(ms).getTimezoneOffset() * 60
}

/**
 * **His own calendar day as a span of instants** — `[its midnight, the next midnight)` on the platform's clock, a day of 23 or
 * 25 hours its own length, widened by `around` whole days each side: what «در مکث باز شد» reads a day's pauses by (a card's
 * `day` is his local day, and its `occurred_at` may lie on the day before or after — the New York close after his midnight).
 */
export function localDaySpan(day: string, around = 0): { readonly from: string; readonly to: string } {
  const [year = 0, month = 0, date = 0] = day.split('-').map(Number)
  return { from: new Date(year, month - 1, date - around).toISOString(), to: new Date(year, month - 1, date + 1 + around).toISOString() }
}

/** The trading day's end — a pause never outlives it. */
export const dayEndMs = (edge: DayEdge): number => dayMinuteMs(edge, DAY_MINUTES)

/** A choice's planned end, or why it is refused: not after now, or not before the day's end (never clamped, never carried over). */
export type PauseEnd = { readonly span: PauseSpan; readonly ends_ms: number } | { readonly refused: 'NOT_LATER' | 'PAST_DAY_END' }

/**
 * **The pause a choice makes, at `nowMs` on the day `edge`.** «تا خودم ادامه دهم» ends at the day's end; 15 / 30 / 60 minutes
 * and «تا ساعت …» are TIMED, accepted only later than now and strictly before the day's end — a timed end AT the day's end
 * would be an open pause by another name.
 */
export function pauseEndOf(choice: DayPauseChoice, nowMs: number, edge: DayEdge): PauseEnd {
  const dayEnd = dayEndMs(edge)
  if (choice.until === 'resumed') return { span: 'UNTIL_RESUMED', ends_ms: dayEnd }
  const until = choice.until === 'minutes' ? nowMs + choice.minutes * 60_000 : dayMinuteMs(edge, choice.minute)
  if (until <= nowMs) return { refused: 'NOT_LATER' }
  if (until >= dayEnd) return { refused: 'PAST_DAY_END' }
  return { span: 'TIMED', ends_ms: until }
}

type PauseSpanTimes = Pick<DayPause, 'paused_at' | 'ends_at' | 'ended_at'>

/** Its effective end: the press that cut it short, or its planned end. */
export const effectiveEndMs = (pause: PauseSpanTimes): number => Date.parse(pause.ended_at ?? pause.ends_at)

/** Whether the pause is in force at `nowMs` — the one comparison every reader uses. */
export function inForceAt(pause: PauseSpanTimes, nowMs: number): boolean {
  return Date.parse(pause.paused_at) <= nowMs && nowMs < effectiveEndMs(pause)
}

/** Whether two pauses meet — the table's `day_pauses_never_overlap`, on effective ends both sides (half-open). */
export function pausesOverlap(a: PauseSpanTimes, b: PauseSpanTimes): boolean {
  return Date.parse(a.paused_at) < effectiveEndMs(b) && effectiveEndMs(a) > Date.parse(b.paused_at)
}

/**
 * **How a pause ended — a reading, never a second writer.** Not ended by `nowMs` → `IN_FORCE` (first, so a live pause never
 * reads as ended). Cut short → its press (`OWNER`, or `DAY_END`: his stop) at `ended_at`. Otherwise it ran to `ends_at`:
 * `TIMED` for a time he chose, `DAY_ROLLOVER` for an open one that met the trading day's end — its own name, never his stop's.
 * Sound because a press at or after `ends_at` can never be written (the table's strict `ended_at < ends_at`).
 */
export type PauseEnding =
  | { readonly by: 'IN_FORCE' }
  | { readonly by: PauseEndedBy | 'TIMED' | 'DAY_ROLLOVER'; readonly at_ms: number }

export function endOf(pause: PauseSpanTimes & Pick<DayPause, 'span' | 'ended_by'>, nowMs: number): PauseEnding {
  if (nowMs < effectiveEndMs(pause)) return { by: 'IN_FORCE' }
  if (pause.ended_at !== null && pause.ended_by !== null) return { by: pause.ended_by, at_ms: Date.parse(pause.ended_at) }
  return { by: pause.span === 'TIMED' ? 'TIMED' : 'DAY_ROLLOVER', at_ms: Date.parse(pause.ends_at) }
}

/** Whether his play asks first (ruled): only a TIMED pause still in force — an open one resumes with no question. */
export function asksBeforeResume(pause: PauseSpanTimes & Pick<DayPause, 'span'>, nowMs: number): boolean {
  return pause.span === 'TIMED' && inForceAt(pause, nowMs)
}

/**
 * **«در مکث باز شد»** (ruled): a #trade opened inside one of its account's pauses and linked to no plan — a plan's order he let
 * stand that fills during a pause is not "opened by hand". Read, never written: a later link to a plan takes it away.
 */
export function openedDuringPause(
  trade: { readonly account_id: string; readonly occurred_at: string; readonly from_plan_card_id: string | null },
  pauses: readonly (PauseSpanTimes & Pick<DayPause, 'account_id'>)[],
): boolean {
  if (trade.from_plan_card_id !== null) return false
  const opened = Date.parse(trade.occurred_at)
  return pauses.some((pause) => pause.account_id === trade.account_id && inForceAt(pause, opened))
}
