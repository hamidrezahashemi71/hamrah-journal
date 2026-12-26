import type { Evaluation } from '../../shared/live-guard/evaluate.ts'
import type { Ceilings } from '../../shared/live-guard/ceiling.ts'
import type { Fired, GuardFacts } from '../../shared/live-guard/facts.ts'
import type { ReaderState } from '../../shared/live-guard/notify/plan-pushes.ts'
import { positionsOpenedToday } from '../../shared/live-guard/positions-today.ts'
import { sizingStatusOf } from '../../shared/live-guard/sizing-status.ts'
import { budgetStatusOf, type DayGate, type GuardStatus } from '../../shared/live-guard/status.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Deal } from '../../shared/schemas/deal.ts'
import type { GuardSettings } from '../../shared/schemas/guard-settings.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { NewsPass } from './news.ts'
import type { PricePass } from './prices.ts'
import type { AskCounts } from './read-asks.ts'

/** The status of a guard judging an account — what the page reads of one look (`GuardStatus`'s `watching`). */
export type WatchingStatus = Extract<GuardStatus, { readonly state: 'watching' }>

/** What one judging hands its status: the tick's own values, nothing read again. */
export interface WatchingInput {
  readonly account: Account
  readonly login: number
  /** When it judged, as an instant with his offset. */
  readonly at: string
  readonly brokerDay: string
  readonly facts: GuardFacts
  readonly evaluation: Evaluation
  /** The alerts already stored for the broker day before this look — R13's lock is read from them and the new ones. */
  readonly fired: readonly Fired[]
  readonly settings: GuardSettings
  /** Every deal of the read; none when nothing was read. */
  readonly deals: readonly Deal[]
  readonly recordedAt: string | null
  readonly movesAt: string | null
  /** The recording's and the moves' looks that wrote, counted (D-1176). */
  readonly writes: number
  readonly reader: ReaderState
  readonly news: NewsPass | undefined
  readonly prices: PricePass | undefined
  /** His «خواندن دوباره»'s counts for this account (`read-asks.ts`, D-1147). */
  readonly asks: AskCounts
  /** E-6's reading of the day (D-1147); undefined when it could not be made — the field is then left out. */
  readonly dayGate: DayGate | null | undefined
  /** The ceilings of a new plan's risk (SIZE-CEIL-1); undefined when they could not be read — the field is then left out. */
  readonly ceilings: Ceilings | undefined
}

/**
 * **The status a look leaves for the page** (5L-A …) — moved out of `tick.ts` whole, with nothing changed, when GUARD-READ-1
 * would have taken that file past the ~250-line rule (the plan's §3.7). Pure: it reads only what the tick hands it. GUARD-READ-1
 * (D-1147) adds what his «خواندن دوباره» waits for (`deals_asked`, `deals_at`) and E-6's reading of the day (`day_gate`).
 */
export function watchingStatusOf(input: WatchingInput): WatchingStatus {
  const { account, evaluation, facts, settings } = input
  const locked = [...input.fired, ...evaluation.alerts].some((alert) => alert.rule === 'R13')
  return {
    state: 'watching', account_id: account.id, login: input.login, at: input.at, broker_day: input.brokerDay,
    unavailable: evaluation.unavailable, unpriced: evaluation.unpriced, scale_differs: evaluation.scaleDiffers, no_recorder: evaluation.noRecorder,
    budget: budgetStatusOf(evaluation.budget, locked),
    sizing: sizingStatusOf(facts, evaluation, locked, account.rr_min_hundredths, input.deals),
    prop: evaluation.prop, prop_drawdown: evaluation.propDrawdown, survive: evaluation.survive, open_positions: facts.positions.length,
    // UX-13C commit 8a (D-1164): the same snapshot's tickets, for a #trade's live sign — display only, never a gate.
    open_tickets: facts.positions.map((position) => position.ticket),
    trades: settings.max_trades_per_day === null || evaluation.figures === null ? null : { n: positionsOpenedToday(facts, evaluation.figures), max: settings.max_trades_per_day },
    recorded_at: input.recordedAt,
    moves_at: input.movesAt,
    writes: input.writes,
    day_pnl_minor: evaluation.figures?.day_pnl_minor ?? null,
    balance_at_day_start_minor: evaluation.figures?.balance_at_day_start_minor ?? null, day_basis: evaluation.basis,
    reader: input.reader,
    calendar: input.news?.calendar() ?? 'none',
    price_unjudged: input.prices?.unjudged() ?? [],
    weights: { news_active: input.news?.active() ?? null, drawdown_active: evaluation.drawdown?.active ?? null },
    deals_asked: input.asks.doneAtMs === null ? null : input.asks.done,
    deals_at: input.asks.doneAtMs === null ? null : nowIsoWithOffset(new Date(input.asks.doneAtMs)),
    ...(input.dayGate === undefined ? {} : { day_gate: input.dayGate }),
    ...(input.ceilings === undefined ? {} : { ceilings: input.ceilings }),
  }
}
