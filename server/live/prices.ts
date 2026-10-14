import { brokerDayOfUnix, brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import type { Alert } from '../../shared/live-guard/facts.ts'
import { hasExpired, judgePriceAlert, priceAlert } from '../../shared/price-alerts/judge.ts'
import { quoteAnswer, type PresentQuote } from '../../shared/quote.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getInstrument } from '../repository/instruments.ts'
import { accountsWithDayAlerts, expireDayAlerts, listArmedPriceAlerts, markPriceAlertFired, setApproach } from '../repository/price-alerts.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'

/**
 * **His price alerts, judged against MetaTrader's quote each tick, as R24** (5L-D part B, D-551). Called by the live
 * guard's tick for the account it is watching.
 *
 * - **No new MetaTrader call**: the connector's `GET /quote` — `symbol_info`, already on its allow-list — once per
 *   symbol that has an armed alert, and only for the account MetaTrader is on.
 * - **A quote is used only as the calculator uses it** (`quoteAnswer`): this account's login, the account's own
 *   definition at the scale the terminal quotes, a measured broker clock, and at most ten seconds old. Any other quote
 *   judges nothing, and the symbol is named as not checked (`unjudged`) — never a silent "not reached".
 * - **The alert's change of state is written in the tick's own transaction** (`commit`), beside its R24 row: it fires
 *   once, and an `either` alert keeps the side it learned.
 * - **An alert of one day expires when its broker day ends**, on every account, each by its own broker clock — the one
 *   MetaTrader is on by the tick's, the others by their last measurement.
 */
export interface PricePassDeps {
  readonly db: Db
  readonly quotes: QuoteSource
  readonly report?: (cause: unknown) => void
}

export interface PriceLook {
  /**
   * The writes, inside the tick's transaction — and the R24 alerts of the rows that really moved to «فعال شد». An
   * alert he deleted, or that expired, while the quotes were being read changes no row, and so fires nothing
   * (`data-integrity-reviewer`).
   */
  readonly commit: (at: string) => Alert[]
}

export interface PricePass {
  look(input: { readonly account: Account; readonly login: number; readonly brokerDay: string; readonly brokerOffsetMinutes: number; readonly now: Date; readonly at: string }): Promise<PriceLook>
  /** The symbols of armed alerts the last look could not check, for want of a usable quote. */
  unjudged(): readonly string[]
}

export function createPricePass(deps: PricePassDeps): PricePass {
  const { db } = deps
  let unjudged: readonly string[] = []

  /** The broker day of an account MetaTrader is not on, by its last measured clock — null when it was never measured. */
  function brokerDayOf(accountId: string, now: Date): string | null {
    const account = getAccount(db, accountId)
    if (account === null || account.mt5_account_number === null) return null
    const offset = clockBasis(listOffsetsFor(db, account.id, account.mt5_account_number), null)?.storedFrom?.offset_minutes
    return offset === undefined ? null : brokerDayOfUnix(brokerNowUnix(now, offset))
  }

  async function quoteOf(account: Account, login: number, symbol: string, brokerOffsetMinutes: number, now: Date, at: string): Promise<PresentQuote | null> {
    const definition = getInstrument(db, account.id, symbol)
    if (definition === null) return null
    const reading = await deps.quotes.readQuote(symbol)
    if (reading.state !== 'present') return null
    const answer = quoteAnswer({ quote: reading.quote, accountLogin: login, definitionScale: definition.price_scale, brokerOffsetMinutes, now, readAt: at })
    return answer.state === 'present' ? answer : null
  }

  return {
    async look({ account, login, brokerDay, brokerOffsetMinutes, now, at }) {
      const armed = listArmedPriceAlerts(db, account.id).filter((alert) => !hasExpired(alert, brokerDay))
      const quotes = new Map<string, PresentQuote | null>()
      for (const symbol of new Set(armed.map((alert) => alert.symbol))) {
        try {
          quotes.set(symbol, await quoteOf(account, login, symbol, brokerOffsetMinutes, now, at))
        } catch (cause: unknown) {
          ;(deps.report ?? console.error)(cause)
          quotes.set(symbol, null)
        }
      }

      const writes: ((at: string) => Alert[])[] = []
      const notChecked = new Set<string>()
      for (const alert of armed) {
        const quote = quotes.get(alert.symbol) ?? null
        // A definition changed to another scale since the alert was set: its level is not this quote's integers.
        if (quote === null || quote.price_scale !== alert.price_scale) {
          notChecked.add(alert.symbol)
          continue
        }
        const judgement = judgePriceAlert(alert, quote)
        if (alert.approach === null) writes.push(() => (setApproach(db, alert.id, judgement.approach), []))
        if (judgement.outcome === 'fire') {
          const fired = priceAlert({ ...alert, approach: judgement.approach }, judgement)
          writes.push((when) => (markPriceAlertFired(db, alert.id, when, judgement.quote_scaled) === 1 ? [fired] : []))
        }
      }
      unjudged = [...notChecked].sort()

      return {
        commit(when) {
          for (const id of accountsWithDayAlerts(db)) {
            const day = id === account.id ? brokerDay : brokerDayOf(id, now)
            if (day !== null) expireDayAlerts(db, id, day)
          }
          return writes.flatMap((write) => write(when))
        },
      }
    },
    unjudged: () => unjudged,
  }
}
