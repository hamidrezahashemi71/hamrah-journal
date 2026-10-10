import type { ReactNode } from 'react'

/**
 * The live guard's alerts and its status line (5L-A) — `FARSI_COPY_REVIEW.md` §40, **APPROVED by the owner,
 * 2026-10-10**. Every figure arrives already formatted, Latin, and is isolated in the Farsi.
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
  /** After an alert that did not reach his phone (5L-A-2) — `FARSI_COPY_REVIEW.md` §41, PROPOSED. */
  push: {
    expired: 'Not sent to your phone: the recorder did not pick it up in time.',
    silent: 'Not sent to your phone: the recorder was not answering.',
    refused: (code: string): ReactNode => `Not sent to your phone: MetaTrader refused it (${code}).`,
  },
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
    /** A second line, under the one above (§41, PROPOSED): whether an alert can reach his phone from this account. */
    noRecorder: 'No phone alerts on this account: no recorder runs in its MetaTrader. Alerts show here and as a Windows notification.',
    recorderSilent: 'Phone alerts are not going out: the recorder in MetaTrader has stopped answering.',
  },
  /** The thresholds form on the account (5L-A-2) — `FARSI_COPY_REVIEW.md` §41, PROPOSED. */
  settings: {
    title: 'Live guard',
    intro: 'What the live guard warns you about on this account. An empty box switches that rule off. The daily loss limit and the risk per trade are the account’s own, above.',
    noStop: 'No stop after (seconds)',
    noStopHint: 'An open position that has had no stop for this long.',
    noStopError: 'Enter whole seconds from 1 to 3600, like 60 — or leave it empty to switch the rule off.',
    revenge: 'Revenge window (minutes)',
    revengeHint: 'A new position this soon after a losing close.',
    revengeError: 'Enter whole minutes from 1 to 1440, like 15 — or leave it empty to switch the rule off.',
    drawdown: 'Drawdown limit (%)',
    drawdownHint: 'Below the account’s closed-balance peak. While it holds, the risk per trade is halved.',
    drawdownError: 'Enter a percentage from 0.01 to 100.00, like 3.00 — or leave it empty to switch the rule off.',
    maxTrades: 'Max trades per day',
    maxTradesHint: 'Off until you set it.',
    maxTradesError: 'Enter a whole number from 1 to 1000, like 3 — or leave it empty to switch the rule off.',
    hoursFrom: 'Allowed hours — from',
    hoursTo: 'Allowed hours — to',
    hoursHint: 'On your own clock, like 09:00. Off until you set both.',
    hoursError: 'Enter a time like 09:00.',
    hoursPairError: 'Set both a start and a different end for the allowed hours, or leave both empty.',
    save: 'Save thresholds',
    saving: 'Saving…',
    saved: 'Saved.',
    saveError: 'Could not save the thresholds.',
    loadError: 'Could not read the thresholds.',
  },
}

export default words
