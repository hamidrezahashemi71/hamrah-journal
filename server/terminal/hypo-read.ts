import { brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { hypoOutcomeOf, hypoWindow, type NoHypo } from '../../shared/hypo-outcome.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { HypoOutcome } from '../../shared/schemas/missed-facts.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getInstrument } from '../repository/instruments.ts'
import type { BarsSource } from './bars-source.ts'

/**
 * **One missed plan's verdict, read: its window, its bars asked for, the verdict or why there is none** (GREEN-3 B,
 * D-684). The arithmetic is `shared/hypo-outcome.ts`'s; this only fetches what that asks for, through the bars source
 * EXIT-PRICE part 2 made (`copy_rates_range`, allow-list unchanged, D-474). It writes nothing.
 *
 * The plan's broker times are its `occurred_at` and now, moved by the account's last measured offset — the clock the
 * broker day is named by everywhere else (`accountBrokerDay`). A plan has no broker stamp of its own (`plan.test.ts`).
 */
export type HypoSkip =
  | NoHypo
  | 'no-login' // the account is bound to no MetaTrader login: no broker day, no bars
  | 'no-clock' // the login's clock was never measured: no broker day to read to the end of
  | 'unknown-symbol' // the journal holds no instrument for it, so no scale to hold the prices in
  | 'too-soon' // not one whole minute since the plan was written
  | 'bars-absent' // no connector, no terminal, or a connector from before `/bars`
  | 'bars-unreadable' // the connector answered, and not with bars

export type HypoRead =
  | { readonly ok: true; readonly outcome: HypoOutcome; /** the deciding bar, UTC */ readonly at: string }
  | { readonly ok: false; readonly reason: HypoSkip }

export async function readHypo(db: Db, bars: BarsSource, plan: Card, now: Date, signal?: AbortSignal): Promise<HypoRead> {
  const none = (reason: HypoSkip): HypoRead => ({ ok: false, reason })
  const account = getAccount(db, plan.account_id)
  const login = account?.mt5_account_number ?? null
  if (account === null || login === null) return none('no-login')
  const offset = clockBasis(listOffsetsFor(db, account.id, login), null)?.storedFrom?.offset_minutes
  if (offset === undefined) return none('no-clock')
  if (plan.symbol === null) return none('no-levels')
  const instrument = getInstrument(db, account.id, plan.symbol)
  if (instrument === null) return none('unknown-symbol')

  const window = hypoWindow(brokerNowUnix(new Date(plan.occurred_at), offset), brokerNowUnix(now, offset))
  if (window === null) return none('too-soon')
  const reading = await bars.readBars(plan.symbol, window.from, window.to, signal)
  if (reading.state === 'absent') return none('bars-absent')
  if (reading.state === 'unreadable') return none('bars-unreadable')

  const verdict = hypoOutcomeOf({ plan, priceScale: instrument.price_scale, window, bars: reading.snapshot })
  if (!verdict.ok) return none(verdict.reason)
  return { ok: true, outcome: verdict.outcome, at: new Date((verdict.bar_time - offset * 60) * 1000).toISOString() }
}
