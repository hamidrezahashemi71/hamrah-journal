import type { Evaluation } from '../../shared/live-guard/evaluate.ts'
import type { Fired, GuardFacts } from '../../shared/live-guard/facts.ts'
import type { ReaderState } from '../../shared/live-guard/notify/plan-pushes.ts'
import { positionsOpenedToday } from '../../shared/live-guard/positions-today.ts'
import { sizingStatusOf } from '../../shared/live-guard/sizing-status.ts'
import { budgetStatusOf, type GuardStatus } from '../../shared/live-guard/status.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Deal } from '../../shared/schemas/deal.ts'
import type { GuardSettings } from '../../shared/schemas/guard-settings.ts'
import type { NewsPass } from './news.ts'
import type { PricePass } from './prices.ts'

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
  readonly reader: ReaderState
  readonly news: NewsPass | undefined
  readonly prices: PricePass | undefined
}

/**
 * **The status a look leaves for the page** (5L-A …) — moved out of `tick.ts` whole, with nothing changed, when GUARD-READ-1
 * would have taken that file past the ~250-line rule (the plan's §3.7). Pure: it reads only what the tick hands it.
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
    trades: settings.max_trades_per_day === null || evaluation.figures === null ? null : { n: positionsOpenedToday(facts, evaluation.figures), max: settings.max_trades_per_day },
    recorded_at: input.recordedAt,
    moves_at: input.movesAt,
    day_pnl_minor: evaluation.figures?.day_pnl_minor ?? null,
    balance_at_day_start_minor: evaluation.figures?.balance_at_day_start_minor ?? null, day_basis: evaluation.basis,
    reader: input.reader,
    calendar: input.news?.calendar() ?? 'none',
    price_unjudged: input.prices?.unjudged() ?? [],
    weights: { news_active: input.news?.active() ?? null, drawdown_active: evaluation.drawdown?.active ?? null },
  }
}
