import { brokerDayStart, DAY_SECONDS } from '../broker-day.ts'
import { moodGate } from '../day-mood/gate.ts'
import { riskBudgetMinor } from '../risk.ts'
import type { Mood } from '../schemas/day-mood.ts'
import { roomMinor } from '../live-guard/budget.ts'
import { dealMoneyMinor } from '../live-guard/day-figures.ts'
import type { Evaluation } from '../live-guard/evaluate.ts'
import type { GuardFacts } from '../live-guard/facts.ts'
import { positionSubject } from '../live-guard/facts.ts'
import { positionsOpenedToday } from '../live-guard/positions-today.ts'
import { symbolDays, symbolRoomMinor } from '../live-guard/symbol-day.ts'
import { localMinuteOf, withinHours } from '../live-guard/r6-r7-openings.ts'
import type { CancelReason } from './protocol.ts'

/**
 * **The day's rules, read at one moment of the guard's judging** (EXEC-1 items 3 and 5) — what the send gates (S4, S6)
 * and the pending gates (E-6) both ask, so a rule that blocks a send and a rule that removes a live order can never
 * read the day differently. Pure, and from the guard's own facts and evaluation only (D-388: MetaTrader's figures,
 * never a card's). Each reading is the one its rule makes: R1's `riskBudgetMinor` of the day-start balance, R6's
 * `positionsOpenedToday`, R5's losing close, R7's `withinHours`, R29's `moodGate`.
 */
export interface Judged {
  readonly facts: GuardFacts
  readonly evaluation: Pick<Evaluation, 'figures' | 'budget' | 'drawdown' | 'prop' | 'propDrawdown'>
}

/** R1 at 100 %: the day's loss is the whole daily limit. False when the limit is off. Null when the day is not read. */
export function dailyLimitReached({ facts, evaluation }: Judged): boolean | null {
  const limitBp = facts.limits.daily_loss_max_bp
  if (limitBp === null) return false
  const figures = evaluation.figures
  if (figures === null) return null
  const limit = riskBudgetMinor(limitBp, figures.balance_at_day_start_minor)
  return limit > 0 && Math.max(0, -figures.day_pnl_minor) >= limit
}

/** R6: the positions opened today, and the most he allows — null when R6 is off; `n` null when the day is not read. */
export function tradesToday({ facts, evaluation }: Judged): { n: number | null; max: number } | null {
  const max = facts.settings.max_trades_per_day
  if (max === null) return null
  return { n: evaluation.figures === null ? null : positionsOpenedToday(facts, evaluation.figures), max }
}

/**
 * R5: the broker instant the revenge window closes, when one is open now — the latest losing close plus N minutes.
 * Null when none is open or R5 is off; `'unknown'` when the day's deals were not read.
 */
export function revengeUntil({ facts, evaluation }: Judged): number | null | 'unknown' {
  const minutes = facts.settings.revenge_minutes
  if (minutes === null) return null
  if (evaluation.figures === null || facts.today === null) return 'unknown'
  const losses = [...facts.today.closingsBefore, ...evaluation.figures.closings].filter((deal) => dealMoneyMinor(deal) < 0)
  const latest = losses.reduce<number | null>((at, deal) => (at === null || deal.broker_time_unix > at ? deal.broker_time_unix : at), null)
  if (latest === null) return null
  const until = latest + minutes * 60
  return facts.brokerNowUnix >= latest && facts.brokerNowUnix < until ? until : null
}

/** R29: the mood that closed the day, or null. */
export function moodGateClosed({ facts }: Judged): Mood | null {
  return moodGate(facts.moods, facts.settings.end_moods)?.mood ?? null
}

/** R7: outside the hours he allows himself, now. False when R7 is off. */
export function outsideHours({ facts }: Judged): boolean {
  const { allowed_from_minute: from, allowed_to_minute: to } = facts.settings
  if (from === null || to === null) return false
  return !withinHours(localMinuteOf(facts.brokerNowUnix, facts.brokerOffsetMinutes, facts.localOffsetMinutes), from, to)
}

/** R9's room: the budget left; null when the budget is off; `'unknown'` when it is set but the risk used is not known. */
export function budgetRoom({ evaluation }: Judged): number | null | 'unknown' {
  const budget = evaluation.budget
  if (budget === null) return 'unknown'
  if (budget.budget_minor === null) return null
  return roomMinor(budget) ?? 'unknown'
}

/**
 * **The symbol's room under its own day cap** (S4's symbol clause; RISK-FRAME-1 session 2, D-1209; the plan's §2.4) — the cap
 * less the symbol's realized loss today and its open positions' risk to their stops (`symbol-day.ts`, R33's own figures). Null
 * when the symbol has no cap (R1 and R9 bound it); `'no-facts'` when today's deals were not read; `'unknown'` when one of its
 * legs' risk is not known. The orders waiting on it are taken from this by the send (`waiting.ts`).
 */
export function symbolRoom({ facts, evaluation }: Judged, symbol: string): number | null | 'unknown' | 'no-facts' {
  if ((facts.instruments.get(symbol)?.day_loss_max_bp ?? null) === null) return null
  const day = symbolDays(facts, evaluation.figures)?.find((one) => one.symbol === symbol)
  if (day === undefined) return 'no-facts'
  return symbolRoomMinor(day) ?? 'unknown'
}

/** How long before the broker's rollover an order must expire (spec §5: rollover − 15 min). */
export const ROLLOVER_MARGIN_SECONDS = 15 * 60
/** The default life of a sent order (owner's answer 2026-10-22 12:24). */
export const DEFAULT_EXPIRY_SECONDS = 60 * 60

/**
 * **The latest an order may live, on the broker's clock**: the broker's midnight − 15 minutes, of the day it is sent on
 * (spec §5) — an order never runs into the next broker day. Null once it has passed: nothing may be sent in the day's
 * last quarter hour (S6). Since UX-11A2 item 6 (his ruling of 2026-11-19 12:33, D-1034) this is the only ceiling on his
 * cancel time; the 60 minutes are the default, never a cap.
 */
export function dayEndOf(brokerNowUnix: number): number | null {
  const end = brokerDayStart(brokerNowUnix) + DAY_SECONDS - ROLLOVER_MARGIN_SECONDS
  return brokerNowUnix >= end ? null : end
}

/**
 * **An order's expiry by default, on the broker's clock**: 60 minutes after the send, no later than the day's end
 * (`dayEndOf`). Null when the day's end has already passed. What the send dialog shows untouched — his own time may be
 * anything up to the day's end (item 6).
 */
export function expiryOf(brokerNowUnix: number): number | null {
  const end = dayEndOf(brokerNowUnix)
  return end === null ? null : Math.min(brokerNowUnix + DEFAULT_EXPIRY_SECONDS, end)
}

/**
 * **E-6: the first day gate that is red now** — the reason a CANCEL_ALL is written with (owner's answer 2026-10-22: a
 * red day gate removes the executor's live pending orders). In the spec's order: R1's limit reached, R6 at its max,
 * the mood gate, R9's room below an order's risk, his «پایان روز». Null: nothing is red — or nothing could be read,
 * which removes nothing (an unread day is not a red one).
 */
export function redDayGate(judged: Judged, dayEnded: boolean, liveRisks: readonly number[]): CancelReason | null {
  if (dailyLimitReached(judged) === true) return 'GATE_R1'
  const trades = tradesToday(judged)
  if (trades !== null && trades.n !== null && trades.n >= trades.max) return 'GATE_R6'
  return redGateBesideR6(judged, dayEnded, liveRisks)
}

/** Every reason of E-6 but R6, in the same order — all that still removes a half R6 leaves standing (`standsAtR6`, D-1242). */
export function redGateBesideR6(judged: Judged, dayEnded: boolean, liveRisks: readonly number[]): CancelReason | null {
  if (dailyLimitReached(judged) === true) return 'GATE_R1'
  if (moodGateClosed(judged) !== null) return 'GATE_R29'
  const room = budgetRoom(judged)
  if (typeof room === 'number' && liveRisks.some((risk) => risk > room)) return 'GATE_R9'
  if (dayEnded) return 'DAY_END'
  return null
}

/**
 * **A waiting half R6's maximum leaves standing** (D-1242; the owner's rulings of 2026-12-26: "half 2 stands, narrowly", "a two-part
 * trade counts as one trade") — its other half is an OPEN position in this very judging, so its fill adds no trade to the count that
 * reached the most. `other` is that half's own ledger row (which two are a pair is the ledger's to say: the judging may be a tick
 * older than the waiting half's answer); that it is OPEN is the judging's alone: a fill or a position it does not hold leaves the
 * waiting half an ordinary order, which R6 removes.
 */
export function standsAtR6({ facts }: Judged, other: { readonly order_ticket: string | null }): boolean {
  const { today } = facts
  if (other.order_ticket === null || today === null) return false
  const number = Number(other.order_ticket.slice(other.order_ticket.indexOf(':') + 1))
  const open = new Set(facts.positions.map((position) => position.ticket))
  return [...today.dealsBefore, ...today.deals].some((deal) => deal.entry === 'IN' && deal.order === number && open.has(positionSubject(deal.position_id)))
}
