import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { clockUnixOf, dayMinuteMs, effectiveEndMs, pauseEndOf, type DayEdge } from '../../../shared/day-pause/rule.ts'
import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import { DAY_MINUTES, PAUSE_SPANS_MINUTES, type DayClock, type DayPause, type DayPauseChoice } from '../../../shared/schemas/day-pause.ts'
import { localDateTime } from '../../../shared/time.ts'
import type en from './locale/en.ts'

/**
 * **«مکث», in words — pure** (PAUSE-1, D-1122): the state line, the popover's choices with their ends, the early resume's
 * question. No clock is read here: `nowMs` and the day arrive as arguments. Whether a choice is open is the SERVER's rule
 * (`pauseEndOf`, the function its route runs), asked of the same day the server named (`today`'s `day` and `trading_day`) —
 * so the page never offers what the route would refuse, and never shuts what it would take.
 */
type Words = typeof en

/** The trading day as today's rules name it — the day, its end and its clock, all from `dayEdgeOf`. */
export interface TradingDay {
  readonly edge: DayEdge
  readonly endMs: number
}

export function tradingDayOf(rules: DayRulesToday | null): TradingDay | null {
  if (rules === null || rules.day === null || rules.trading_day === null) return null
  return { edge: { day: rules.day, clock: rules.trading_day.clock }, endMs: Date.parse(rules.trading_day.ends_at) }
}

/** An instant's `HH:MM` on the day's own clock — MetaTrader's wall time on a broker clock. */
export const wallTime = (clock: DayClock, ms: number): string => brokerStampIso(clockUnixOf(clock, ms)).slice(11, 16)
/** An instant's `HH:MM` on his own clock, as every card's time is said. */
export const localTime = (ms: number): string => localDateTime(new Date(ms).toISOString()).slice(11)
/** A time with its clock's word: «14:30 بروکر» on a broker clock (every broker time says so), the bare time on his own. */
export const timeAt = (clock: DayClock, ms: number, words: Words): string => (clock.zone === 'broker' ? words.brokerAt(wallTime(clock, ms)) : wallTime(clock, ms))

/** The written state (law 1 — never icon or colour alone): «مکث تا 14:30 بروکر» / «مکث». */
export function stateLine(pause: DayPause, clock: DayClock, words: Words): string {
  return pause.span === 'TIMED' ? words.state.timed(timeAt(clock, Date.parse(pause.ends_at), words)) : words.state.open
}

/** Its tooltip: since when, until when, and that end on his own clock. */
export function stateTip(pause: DayPause, clock: DayClock, words: Words): string {
  const end = Date.parse(pause.ends_at)
  return words.state.tip(timeAt(clock, Date.parse(pause.paused_at), words), timeAt(clock, end, words), localTime(end))
}

/**
 * **The sentence every shut door of a new plan says** (§156 row 20): until when, on the day's clock — or until he resumes.
 * Takes only the span and the end, so a refusal's own `until` (a 409 the page did not see coming) is said the same way.
 */
export function birthSentence(pause: Pick<DayPause, 'span' | 'ends_at'>, clock: DayClock, words: Words): string {
  return pause.span === 'TIMED' ? words.birth.timed(timeAt(clock, Date.parse(pause.ends_at), words)) : words.birth.open
}

/** One line of the popover: what it sends, its words, and — shut — why. */
export interface ChoiceRow {
  readonly key: string
  readonly choice: DayPauseChoice
  readonly label: string
  readonly line: string | null
  readonly shut: boolean
}

/**
 * **The popover's choices at `nowMs`** (ruled: «تا خودم ادامه دهم», 15 / 30 / 60 minutes): the open one says it ends at the
 * day's end at the latest; each timed one its end, or — past the day's end — shut, with its reason (never clamped).
 */
export function choiceRows(nowMs: number, day: TradingDay, words: Words): ChoiceRow[] {
  const { clock } = day.edge
  const shutLine = words.menu.shut(timeAt(clock, day.endMs, words))
  return [
    { key: 'resumed', choice: { until: 'resumed' }, label: words.menu.open, line: words.menu.openLine, shut: false },
    ...PAUSE_SPANS_MINUTES.map((minutes): ChoiceRow => {
      const choice: DayPauseChoice = { until: 'minutes', minutes }
      const shut = 'refused' in pauseEndOf(choice, nowMs, day.edge)
      return { key: String(minutes), choice, label: words.menu.timed(String(minutes), timeAt(clock, nowMs + minutes * 60_000, words)), line: shut ? shutLine : null, shut }
    }),
  ]
}

/** «تا ساعت …»'s box, as he typed it: `HH:MM` (or `H:MM`) in Latin digits — a minute of the day, or null. */
export function minuteOfText(text: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim())
  if (match === null) return null
  const minute = Number(match[1]) * 60 + Number(match[2])
  return Number(match[2]) < 60 && minute < DAY_MINUTES ? minute : null
}

/** What «تا ساعت …» would send at `nowMs`, its local time beside it — or the field's error (the server's rule, asked here). */
export type UntilAnswer = { readonly choice: DayPauseChoice; readonly local: string } | { readonly error: string } | { readonly empty: true }

export function untilAnswer(text: string, nowMs: number, day: TradingDay, words: Words): UntilAnswer {
  if (text.trim() === '') return { empty: true }
  const minute = minuteOfText(text)
  const error = { error: words.menu.fieldError(timeAt(day.edge.clock, day.endMs, words)) }
  if (minute === null) return error
  const choice: DayPauseChoice = { until: 'broker_minute', minute }
  return 'refused' in pauseEndOf(choice, nowMs, day.edge) ? error : { choice, local: words.menu.yourTime(localTime(dayMinuteMs(day.edge, minute))) }
}

/** The early resume's question (ruled: only a timed pause still in force asks): its title and its line, the minutes left rounded up. */
export function earlyWords(pause: DayPause, clock: DayClock, nowMs: number, words: Words): { readonly title: string; readonly line: string } {
  const end = effectiveEndMs(pause)
  const at = timeAt(clock, end, words)
  return { title: words.early.title(at), line: words.early.line(at, String(Math.max(1, Math.ceil((end - nowMs) / 60_000)))) }
}
