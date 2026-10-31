import type { ReactNode } from 'react'

/**
 * «آیا همه‌چیز وصل است؟» — the «متاتریدر» page as a checklist (TERM-1 items 2–4). `FARSI_COPY_REVIEW.md` §99,
 * PROPOSED. The rows' labels, then each row's states; the one question; the line every no-instrument symptom became.
 */
const en = {
  title: 'Is everything connected?',
  label: {
    account: 'Account',
    algo: 'Algo Trading',
    recorder: 'Recorder',
    executor: 'Plan executor',
    instrument: 'Symbol',
    positions: 'Positions',
  },
  units: { s: 's', min: 'min', h: 'h' },
  account: {
    unread: 'MetaTrader was not read.',
    unbound: (login: string): ReactNode => `Terminal account ${login} is linked to no journal account.`,
    other: (login: string, bound: string, asked: string): ReactNode => `The terminal is on ${login} («${bound}»), not on «${asked}». Log in to it in MetaTrader.`,
    currency: (terminal: string, journal: string): ReactNode => `The terminal’s currency is ${terminal}; the journal account’s is ${journal}.`,
    ok: (login: string, server: string, currency: string, name: string): ReactNode => `${login} · ${server} · ${currency} — «${name}»`,
  },
  algo: {
    on: 'On',
    off: 'Off — press Ctrl+E in MetaTrader.',
    unknown: 'Unknown — the plan executor is not answering.',
  },
  recorder: {
    answering: (ago: string): ReactNode => `Answering · ${ago} ago`,
    silent: (ago: string): ReactNode => `Not answering · last seen ${ago} ago`,
    never: 'Never seen on this account — attach HamrahRecorder to a chart.',
    unknown: 'Unknown — its heartbeat could not be read.',
  },
  executor: {
    ok: (version: string, mode: string): ReactNode => `${version} · ${mode} · token set`,
    stale: (ago: string): ReactNode => `Not answering · last seen ${ago} ago`,
    never: 'Never seen on this account — attach HamrahExecutor to a chart.',
    'no-token': 'No token is set.',
    unknown: 'Unknown — could not be read.',
  },
  instrument: {
    confirmed: (symbol: string): ReactNode => `${symbol}: confirmed`,
    /** His words (brief of 2026-10-30): the trade the figure was proved by, on whichever login it was. */
    provenance: (login: string, ticket: string): ReactNode => `Confirmed by a real trade on account ${login} · ticket ${ticket}`,
    byTerminal: (symbol: string): ReactNode => `${symbol}: confirmed — MetaTrader’s own specification agrees with itself`,
    waiting: (symbol: string): ReactNode => `${symbol}: waiting for the first trade`,
    waitingNone: 'Waiting for the first trade',
    /** His words: the first closed trade confirms it by itself, and the least it must pay, in his own terms (item 2). */
    firstTrade: (least: string): ReactNode => `The first closed trade confirms it by itself — nothing to do. It needs a closed trade with at least ${least} profit or loss.`,
    refused: {
      digits: (login: string): ReactNode => `Account ${login}’s confirmation was not used: this login quotes it to other digits.`,
      contract: (login: string): ReactNode => `Account ${login}’s confirmation was not used: this login’s contract size differs.`,
      'sources-disagree': (login: string): ReactNode => `Account ${login}’s confirmation was not used: the accounts on this server disagree.`,
      'not-proved': (login: string): ReactNode => `Account ${login}’s confirmation was not used: its trade does not prove this login’s figure.`,
    },
    /** UX-7 item 9 (§101): in the simulator, a row his journal handed over at its start, and why one was not taken. */
    fromWork: 'From the work journal',
    refusedFromWork: {
      digits: 'Not taken from the work journal: its digits differ from the simulator’s.',
      contract: 'Not taken from the work journal: its contract size differs from the simulator’s.',
      'sources-disagree': 'Not taken from the work journal: its accounts disagree.',
      'not-proved': 'Not taken from the work journal: its trade does not fit the simulator’s figures.',
    },
    mismatch: (symbol: string): ReactNode => `${symbol}: mismatch — one question`,
    /** The deal that proves nothing (D-832): what each figure predicts, and what was paid. */
    unproved: (ticket: string, predicted: string, paid: string): ReactNode => `Trade ${ticket} paid ${paid}; the figures predict ${predicted}.`,
    ask: 'Measure again with the next trade?',
    yes: 'Yes',
    setAsideFailed: 'Not set aside.',
    hint: 'MetaTrader describes a symbol’s value two ways — from its tick value and from its contract size — and on some brokers they differ by ten. The journal stores neither until a real closed trade pays exactly what one of them predicts.',
    or: ' or ',
  },
  positions: (positions: string, orders: string): ReactNode => `${positions} open · ${orders} pending`,
  /** A toast when a confirmation was written on a read he made (D-834). */
  confirmed: (symbol: string, login: string, ticket: string): ReactNode => `${symbol} confirmed by itself — a real trade on account ${login} · ticket ${ticket}.`,
  settings: { account: 'Settings → Account', connections: 'Settings → Connections' },
  /** TERM-1 item 4: one root cause, one line, one button — wherever the symptoms of it used to be (D-833). */
  rootCause: {
    line: 'This account’s symbol is not registered yet',
    open: 'Open the checklist',
  },
}

export default en
