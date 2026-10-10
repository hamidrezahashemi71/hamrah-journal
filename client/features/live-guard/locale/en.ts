import type { ReactNode } from 'react'

/**
 * The live guard's alerts and its status line (5L-A) — `FARSI_COPY_REVIEW.md` §40, **PROPOSED**, awaiting the owner's
 * ruling. Every figure arrives already formatted, Latin, and is isolated in the Farsi.
 */
const words = {
  /** The strip's accessible name. */
  title: 'Live guard',
  rule: {
    R1: (percent: string, loss: string, limit: string): ReactNode => `Daily loss at ${percent}% of your limit: ${loss} of ${limit}.`,
    R2: (symbol: string, lots: string): ReactNode => `${symbol} ${lots} lot was opened after the daily limit was reached.`,
    R3: (symbol: string, duration: string): ReactNode => `${symbol} has had no stop for ${duration}.`,
    R4: (symbol: string, side: string, risk: string, limit: string): ReactNode =>
      `Risk open on ${symbol} ${side} is ${risk} — over your ${limit} per trade.`,
    R5: (symbol: string, duration: string, loss: string, minutes: string): ReactNode =>
      `${symbol} was opened ${duration} after a loss of ${loss} — inside your ${minutes} min window.`,
    R6: (trades: string, max: string): ReactNode => `Trade ${trades} today — your maximum is ${max}.`,
    R7: (symbol: string, at: string, from: string, to: string): ReactNode => `${symbol} was opened at ${at}, outside your hours ${from}–${to}.`,
    R8: (drawdown: string, peak: string): ReactNode =>
      `Equity is ${drawdown} below the account’s closed-balance peak of ${peak}. Per-trade risk is halved.`,
    /** A rule this screen has no sentence for yet: named, never hidden. */
    other: (rule: string): ReactNode => `Rule ${rule} fired.`,
  },
  /** After R4's sentence, when it applies. */
  legs: (count: string): ReactNode => `${count} positions together.`,
  halved: 'The limit is halved while the account is in drawdown.',
  side: { LONG: 'long', SHORT: 'short' },
  units: { h: 'h', min: 'min', s: 's' },
  guard: {
    starting: 'Live guard is starting…',
    watching: (at: string): ReactNode => `Live guard is watching MetaTrader — last checked ${at}.`,
    otherAccount: 'Live guard is watching another account: MetaTrader is logged in to it.',
    connector: 'Live guard is not running: the MetaTrader connector is not answering.',
    terminal: 'Live guard is waiting: MetaTrader is not running.',
    route: 'Live guard is not running: the MetaTrader connector is older than the journal. Restart the connector.',
    unreadable: 'Live guard could not read MetaTrader’s answer, so nothing is being judged.',
    unbound: (login: string): ReactNode => `Live guard is idle: MetaTrader is on account ${login}, which no journal account is linked to.`,
    clock: 'Live guard is waiting: the broker’s clock has not been measured for this account yet.',
    unavailable: (rules: string): ReactNode => `Not judged right now, because MetaTrader’s deals could not be read: ${rules}.`,
    unpriced: (symbols: string): ReactNode => `Risk is not computed for ${symbols}: the journal has no instrument for it.`,
  },
}

export default words
