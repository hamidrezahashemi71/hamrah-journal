import type { ReactNode } from 'react'

import { shortMoodName } from '../../../../shared/day-mood/gate.ts'
import type { Mood } from '../../../../shared/schemas/day-mood.ts'
import ceiling from './ceiling-en.ts'
import now from './now-en.ts'
import prop from './prop-en.ts'

/**
 * The live guard's alerts and its status line (5L-A) — `FARSI_COPY_REVIEW.md` §40, **APPROVED by the owner,
 * 2026-10-10**. Every figure arrives already formatted, Latin, and is isolated in the Farsi. The budget's words
 * (5L-B1: R9, R13–R16, the budget line, four boxes of the form) are §42, APPROVED 2026-10-11. The pyramid's words
 * (5L-B2: R10–R12 and the max-adds box) are §43, APPROVED 2026-10-11 around the four words he ruled.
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
    R6: (trades: string, max: string): ReactNode => `Trade ${trades} of ${max} — the day is over.`,
    R6over: (trades: string, max: string): ReactNode => `Trade ${trades} of ${max} — over the day’s maximum.`,
    R29: (mood: Mood | null): ReactNode => `Mood ${mood === null ? '?' : shortMoodName(mood, 'en')} logged — per rule Q1 the day is over.`,
    R7: (symbol: string, at: string, from: string, to: string): ReactNode => `${symbol} was opened at ${at}, outside your hours ${from}–${to}.`,
    R8: (drawdown: string, peak: string): ReactNode =>
      `Equity is ${drawdown} below the account’s closed-balance peak of ${peak}. Per-trade risk is halved.`,
    R9: (used: string, budget: string): ReactNode => `Risk used today is ${used} — over your daily risk budget of ${budget}.`,
    R10: (symbol: string, leg: string): ReactNode => `${symbol}: leg ${leg} was added while an earlier leg is not at break-even.`,
    R11: (symbol: string, leg: string, risk: string, allowed: string): ReactNode =>
      `${symbol}: leg ${leg} risks ${risk} — over the ${allowed} the formula allows.`,
    R12: (symbol: string, adds: string, max: string): ReactNode => `${symbol}: add ${adds} — your maximum is ${max}.`,
    R13: (pnl: string, level: string): ReactNode =>
      `Profit lock: the day is up ${pnl}. No new entries — move your stops to keep at least ${level} today.`,
    R13a: (level: string): ReactNode => `Profit lock: your stops do not keep ${level} yet.`,
    R13b: (symbol: string, lots: string): ReactNode => `${symbol} ${lots} lot was opened after the profit lock.`,
    R14: (positions: string, left: string): ReactNode => `Open positions: ${positions} — the broker’s day ends in ${left}.`,
    R15: (budget: string): ReactNode => `Today: daily risk budget ${budget}.`,
    R16: (symbol: string, from: string, to: string): ReactNode => `${symbol}: the stop was moved away from price, ${from} to ${to}.`,
    /** 5L-B — `FARSI_COPY_REVIEW.md` §44, **APPROVED 2026-10-11**; `R19failed` is §45's. */
    R17: (symbol: string, at: string, missing: readonly string[]): ReactNode => `${symbol} ${at} — still to do: ${missing.join(', ')}.`,
    R18: (net: string, alerts: string, without: string): ReactNode => `The day ended: net ${net} · alerts ${alerts} · trades without a reason ${without}.`,
    R19: (symbol: string, position: string): ReactNode => `${symbol} ${position} was not recorded automatically — open “Sync this day” to see why.`,
    R19failed: 'Automatic recording did not run — open “Sync this day”.',
    /** PLAN-1 — `FARSI_COPY_REVIEW.md` §56: two either/or plans each with an open position. */
    R20: (symbols: string): ReactNode => `Two alternatives of one scenario are open at once (${symbols}): possible hedge or double risk.`,
    /** 5L-C — `FARSI_COPY_REVIEW.md` §60, APPROVED 2026-10-14: a chart picture the recorder could not take at a fill. */
    R21noChart: (frame: string, symbol: string, side: string): ReactNode => `No ${frame} picture of ${symbol} at the ${side}: no ${frame} chart of it was open in MetaTrader.`,
    R21failed: (frame: string, symbol: string, side: string, error: string): ReactNode => `No ${frame} picture of ${symbol} at the ${side}: MetaTrader error ${error}.`,
    /** 5L-D — `FARSI_COPY_REVIEW.md` §61, APPROVED 2026-10-14: a high-impact release ahead, its window, and a price alert reached. */
    R22: (currency: string, event: string, minutes: string, local: string, broker: string): ReactNode =>
      `${currency} ${event} in ${minutes} min — at ${local} your time (${broker} broker time).`,
    R23: (currency: string, event: string, local: string, until: string): ReactNode => `News window: ${currency} ${event} at ${local} — until ${until}.`,
    R24: (symbol: string, side: string, quote: string, level: string, note: string | null): ReactNode =>
      `${symbol}: the ${side} reached ${quote} — your price alert at ${level}.${note === null ? '' : ` “${note}”`}`,
    /** CTX-1 — `FARSI_COPY_REVIEW.md` §63; "context" became "structure" by SMB7 ruling 5a (§114, D-934). */
    R25: (symbol: string, side: string, context: string, lots: string, allowed: string): ReactNode =>
      `${symbol} ${side} ${lots} lot against the day’s structure (${context}) — the structure allows ${allowed} lot.`,
    R26: (symbol: string, side: string): ReactNode => `${symbol} ${side} opened with no day structure set.`,
    /** RISK-FRAME-1 — `FARSI_COPY_REVIEW.md` §177 row 22, APPROVED 2026-12-17: a symbol's realized loss at its day cap. */
    R33: (symbol: string, loss: string, cap: string, pct: string): ReactNode =>
      `${symbol}: today’s loss ${loss} reached its cap ${cap} (${pct}) — no more sends on ${symbol} today`,
    /** A rule this screen has no sentence for yet: named, never hidden. */
    other: (rule: string): ReactNode => `Rule ${rule} fired.`,
  },
  /** The day's context, as R25 names it (CTX-1). */
  dayContext: { UP: 'up', DOWN: 'down', RANGE: 'range' },
  /** Which fill R21's picture was for. */
  shotSide: { entry: 'entry', exit: 'exit' },
  /** What R17 names as still missing on a closed trade (session 6) — only the ones that are. */
  missing: { reason: 'reason', setup: 'play', adherence: 'plan answer', exit: 'exit reason' },
  /** After R4's sentence, when it applies. */
  legs: (count: string): ReactNode => `${count} positions together.`,
  halved: 'The limit is halved while the account is in drawdown.',
  /** After R15's sentence, each when the day has it. */
  perTrade: (risk: string): ReactNode => `Risk per trade ${risk}.`,
  lockAt: (trigger: string, level: string): ReactNode => `Profit lock at +${trigger}, keeping ${level}.`,
  /** After an alert that did not reach his phone (5L-A-2) — `FARSI_COPY_REVIEW.md` §41, APPROVED 2026-10-10. */
  push: {
    expired: 'Not sent to your phone: the recorder did not pick it up in time.',
    silent: 'Not sent to your phone: the recorder was not answering.',
    refused: (code: string): ReactNode => `Not sent to your phone: MetaTrader refused it (${code}).`,
  },
  /** After an alert Telegram did not take on its second try (5L-D): Telegram's own words, in English as every server sentence is. */
  telegramFailed: (error: string): ReactNode => `Not sent to Telegram: ${error}.`,
  /** «تست ارسال»'s message, sent by the server in the language he chose for Telegram (WRAP-2 item 1, §64). */
  telegramTest: 'Hamrah journal - test message. Alerts of the levels you chose will arrive here.',
  /** «نادیده» on a release's row (5L-D): no more warnings about it today — and the way back. */
  news: { ignore: 'Ignore', ignored: 'Ignored — warn again' },
  /**
   * This alert's voice on its line (FIELD-1C; one silence everywhere since UX-8 B1, D-981) — a `Speaker` since DESK-NOTIFY-1B
   * (§150 rows 8–10, D-1137): its name, then the tooltip's second line, on and silenced.
   */
  muteToday: {
    label: 'This alert’s voice',
    on: 'On — press to silence it everywhere until the broker day ends; its rule still holds.',
    off: 'Silent until the broker day ends — press to hear it again.',
    notSent: (count: number): string => (count === 1 ? '1 message not sent to Telegram' : `${String(count)} messages not sent to Telegram`),
  },
  /**
   * The day's alerts as an accordion (FIELD-2, §75): the folded line — the total, then each level's count, highest
   * first and a level with none left out — and the button's name either way.
   */
  fold: {
    summary: (total: number, levels: readonly { readonly level: number; readonly count: number }[]): string =>
      [total === 1 ? '1 alert' : `${String(total)} alerts`, ...levels.map(({ level, count }) => `Level ${String(level)}: ${String(count)}`)].join(' · '),
    open: 'Show all of the day’s alerts',
    close: 'Fold the day’s alerts',
    /** FIELD-3 (§76): folded, the level-3 alerts past the two lines; open, a day with none. */
    more: (count: number): string => `+${String(count)} more`,
    none: 'No alerts.',
  },
  /** The prop firm's two limits (PROP-1, §77): `prop-en.ts`. */
  prop,
  /** The prop firm's own ceilings (PROP-2, §80): `ceiling-en.ts`. */
  ceiling,
  /** The guard's now — the side box, its rail, the faint line (GUARD-BOX-1, §160): `now-en.ts`. */
  now,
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
    /** §98 (TERM-1 item 00, D-829): the day's basis — an account first funded today, or none to be had. */
    basisUnknown: (rules: string): ReactNode => `Not judged right now, because the day’s starting balance is unknown: ${rules}.`,
    openingBasis: 'Today’s basis: the opening balance (the account was created today).',
    /** INSTR-1, §52: two causes, each said truthfully — the account defines no such symbol, or defines it at another scale. */
    notDefined: (symbols: string): ReactNode =>
      `Risk is not computed for ${symbols}: this account does not define it. Define it from MetaTrader, on the MetaTrader page.`,
    scaleDiffers: (symbols: string): ReactNode =>
      `Risk is not computed for ${symbols}: this account’s definition and the terminal quote it at different scales. The guard’s other rules still run.`,
    /** The budget line (5L-B1, §42): B, the risk used and what is left — or why the risk used is not known. */
    budget: (budget: string, used: string, left: string): ReactNode => `Daily risk budget ${budget} · used ${used} · left ${left}.`,
    budgetUnknown: (budget: string, reason: string): ReactNode => `Daily risk budget ${budget} · risk used is unknown: ${reason}`,
    unknown: {
      'no-stop': 'an open position has no stop.',
      unpriced: 'this account has no usable definition of an open symbol.',
      'exit-cost': 'the opening deal of an open position was not read.',
    },
    budgetHalved: 'Halved today: the day began in drawdown.',
    /** §79 (GREEN-2, Q2): the day's trades against his most, as R6 counts them — positions, not legs. */
    trades: (trades: string, max: string): ReactNode => `Trade ${trades} of ${max}`,
    lockWaiting: (trigger: string): ReactNode => `Profit lock at +${trigger}.`,
    lockActive: (secured: string, level: string): ReactNode => `Profit lock is on: no new entries. Your stops keep ${secured} of ${level}.`,
    lockActiveUnknown: (level: string): ReactNode => `Profit lock is on: no new entries. Your stops must keep ${level}.`,
    connectorOnly: (rules: string): ReactNode => `From the connector only: ${rules} is not available on this account, which has no recorder.`,
    /** A second line, under the one above (§41): whether an alert can reach his phone from this account. */
    noRecorder: 'No phone alerts on this account: no recorder runs in its MetaTrader. Alerts show here and as a Windows notification.',
    recorderSilent: 'Phone alerts are not going out: the recorder in MetaTrader has stopped answering.',
    /** 5L-D: whether the news alerts and the price alerts can fire right now. */
    calendarNone: 'No news alerts on this account: the recorder (1.30) has not exported MetaTrader’s calendar for it.',
    calendarStale: 'News alerts read a calendar over two hours old: the recorder in MetaTrader is not running.',
    priceUnjudged: (symbols: string): ReactNode => `Price alerts are not checked for ${symbols} right now: MetaTrader’s price is not available.`,
  },
  /** The thresholds form on the account (5L-A-2) — `FARSI_COPY_REVIEW.md` §41, APPROVED 2026-10-10; the last four boxes are §42. */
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
    budget: 'Daily risk budget (%)',
    budgetHint: 'Of the balance at the start of the broker’s day: today’s realized loss plus the risk open to your stops.',
    budgetError: 'Enter a percentage from 0.01 to 100.00, like 2.00 — or leave it empty to switch the rule off.',
    lockTrigger: 'Profit lock at (%)',
    lockTriggerHint: 'When the day is up this much: no new entries.',
    lockTriggerError: 'Enter a percentage from 0.01 to 100.00, like 2.00 — or leave both lock boxes empty.',
    lockLevel: 'Profit lock keeps (%)',
    lockLevelHint: 'What your stops must then keep. Not above the box before it.',
    lockLevelError: 'Enter a percentage from 0.01 up to “Profit lock at”, like 1.00 — fill both lock boxes, or leave both empty.',
    rollover: 'Broker’s day ends at',
    rolloverHint: 'Broker server time, like 23:55 or 00:00. Off until you have measured it.',
    rolloverError: 'Enter a time like 23:55.',
    maxAdds: 'Max adds per pyramid',
    maxAddsHint: '2 is three legs. An empty box switches the rule off.',
    maxAddsError: 'Enter a whole number from 0 to 10, like 2 — or leave it empty to switch the rule off.',
    // PLAN-3 (D-837, §100): the four weights are the grade's four rows — A, B, C against, C near the news.
    ctxWith: 'Weight A — with the structure',
    ctxWithHint: 'Long on an up day, short on a down day. 1.00 is the full size.',
    ctxRange: 'Weight B — range',
    ctxRangeHint: 'Either direction on a range day.',
    ctxAgainst: 'Weight C — against the structure',
    ctxAgainstHint: 'Long on a down day, short on an up day — and any C you pick yourself.',
    newsWeight: 'Weight C — near news',
    newsWeightHint: 'The C the rule gives for the news: within 30 minutes either side of a high-impact release on one of the symbol’s currencies. Against the structure and near news: the smaller of the two weights.',
    weightError: 'Enter a weight from 0.00 to 1.00, like 0.75.',
    autoRecord: 'Record trades from MetaTrader automatically',
    autoRecordHint: 'A trade card when a position opens and a result card at each exit. The reason stays yours to write.',
    saveError: 'Could not save the thresholds.',
    loadError: 'Could not read the thresholds.',
  },
}

export default words
