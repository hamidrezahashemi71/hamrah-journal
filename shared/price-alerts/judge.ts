import type { Alert } from '../live-guard/facts.ts'
import type { PriceAlert, PriceAlertApproach, PriceAlertDirection } from '../schemas/price-alert.ts'

/**
 * **R24 — a price he set an alert on was reached** (5L-D part B, owner's brief 2026-10-14, D-551). Pure.
 *
 * - **Touched from below** (`from_below`): the **Ask** reaches the level — `Ask >= level`. **From above**: the **Bid**
 *   reaches it — `Bid <= level`. The side that would fill a trade there is the side that is read, as everywhere the
 *   journal compares a level with MetaTrader's quote (`entryAgainstQuote`). An exact touch fires.
 * - **`either`** takes its side from the price when it is armed: below the level it waits for the Ask from below,
 *   above it for the Bid from above. A level inside the spread is being touched now.
 * - **It fires once.** The alert is then «فعال شد» until he re-arms it; `armed_count` is the step, so the alert log's
 *   unique key refuses a second firing of one arming.
 * - A one-sided alert set beyond its own level is refused when it is set (`refusalAtSetting`), so "already there" is
 *   never a silent instant firing.
 */
export interface Quote {
  readonly bid_scaled: number
  readonly ask_scaled: number
}

export type Refusal = 'already-above' | 'already-below' | 'at-level'

/** The side an alert waits on, from the price now; `at-level` when the level is being touched now. */
export function approachFrom(direction: PriceAlertDirection, levelScaled: number, quote: Quote): PriceAlertApproach | 'at-level' {
  if (direction === 'up') return 'from_below'
  if (direction === 'down') return 'from_above'
  if (quote.ask_scaled < levelScaled) return 'from_below'
  if (quote.bid_scaled > levelScaled) return 'from_above'
  return 'at-level'
}

/** Why an alert cannot be set against the price now — null when it can. */
export function refusalAtSetting(direction: PriceAlertDirection, levelScaled: number, quote: Quote): Refusal | null {
  if (direction === 'up') return quote.ask_scaled >= levelScaled ? 'already-above' : null
  if (direction === 'down') return quote.bid_scaled <= levelScaled ? 'already-below' : null
  return approachFrom(direction, levelScaled, quote) === 'at-level' ? 'at-level' : null
}

export type Judgement =
  /** Not reached. `approach` is the side it waits on — new when an `either` alert has just learned it. */
  | { readonly outcome: 'wait'; readonly approach: PriceAlertApproach }
  | { readonly outcome: 'fire'; readonly approach: PriceAlertApproach; readonly side: 'ask' | 'bid'; readonly quote_scaled: number }

export function judgePriceAlert(alert: Pick<PriceAlert, 'direction' | 'approach' | 'price_scaled'>, quote: Quote): Judgement {
  const level = alert.price_scaled
  const seen = alert.approach ?? approachFrom(alert.direction, level, quote)
  // An `either` level inside the spread, at first sight: both sides touch it. It is reached from below, on the Ask.
  const approach: PriceAlertApproach = seen === 'at-level' ? 'from_below' : seen
  if (approach === 'from_below' && quote.ask_scaled >= level) return { outcome: 'fire', approach, side: 'ask', quote_scaled: quote.ask_scaled }
  if (approach === 'from_above' && quote.bid_scaled <= level) return { outcome: 'fire', approach, side: 'bid', quote_scaled: quote.bid_scaled }
  return { outcome: 'wait', approach }
}

/** What R24 is about: one alert, by its id. */
export const priceSubject = (alert: Pick<PriceAlert, 'id'>): string => `PRICE:${alert.id}`

/** R24, level 2: the toast, his phone, and Telegram when he chose level 2 for it. */
export function priceAlert(alert: PriceAlert, fired: Extract<Judgement, { outcome: 'fire' }>): Alert {
  return {
    rule: 'R24', level: 2, subject: priceSubject(alert), step: alert.armed_count,
    measured: {
      symbol: alert.symbol, price_scale: alert.price_scale, level_scaled: alert.price_scaled, quote_scaled: fired.quote_scaled, side: fired.side,
      direction: alert.direction, ...(alert.note === '' ? {} : { note: alert.note }),
    },
  }
}

/** Whether an armed alert's day has ended: it was armed on an earlier broker day, and is not «چندروزه». */
export const hasExpired = (alert: Pick<PriceAlert, 'multi_day' | 'armed_broker_day'>, brokerDay: string): boolean =>
  alert.multi_day === 0 && alert.armed_broker_day < brokerDay
