import type { ReactNode } from 'react'

/**
 * The sizing panel (5L-B2; Addendum B §6) — `FARSI_COPY_REVIEW.md` §43, APPROVED 2026-10-11 around the words he ruled. Every
 * figure arrives already formatted, in Latin digits. The boxes' own labels — symbol, direction, entry, stop, target —
 * are the position form's (§4), and the budget line is the guard's (§42): neither is said a second way here.
 */
const words = {
  title: 'Size of the next entry',
  note: 'A calculator: it places no order and saves nothing.',
  leg: (leg: string): ReactNode => `Leg ${leg}`,
  allowed: (risk: string): ReactNode => `Allowed risk ${risk}`,
  lots: (lots: string, risk: string): ReactNode => `${lots} lot — risks ${risk}`,
  q: (q: string): ReactNode => `q ${q}`,
  rr: (rr: string): ReactNode => `R:R ${rr}`,
  rrBelow: (minimum: string): ReactNode => `Below your minimum of ${minimum}.`,
  rrBelowFixedPlan: (minimum: string): ReactNode => `Below your minimum of ${minimum} — this setup has its own exit plan.`,
  /** CTX-1, §63: the minimum beside the computed R:R, and whose it is. */
  rrMin: (minimum: string, source: 'setup' | 'account'): ReactNode => `minimum ${minimum} (${source === 'setup' ? 'setup' : 'account'})`,
  blocked: {
    'no-budget': 'No daily risk budget is set on this account, so there is nothing to size from.',
    'risk-unknown': 'The risk used today is unknown, so what is left is too.',
    'budget-exhausted': 'No entry: the daily risk budget is used up.',
    'earlier-leg': 'No add: an earlier leg of this pyramid is not at break-even yet.',
    'profit-lock': 'No new entries: the profit lock is on.',
    'pyramid-unknown': 'The deals that were read do not say which pyramid the open position on this side is a leg of.',
    'allowed-unknown': 'An earlier leg of this pyramid was not recorded, so the next leg’s risk is not known.',
    /** PROP-1, §77 — his words. */
    'open-risk-full': 'An add is not possible within the open-risk limit.',
    /** PROP-2, §80. */
    'daily-dd-full': 'An entry is not possible within the prop daily drawdown.',
    'total-dd-full': 'An entry is not possible within the prop total drawdown.',
  },
  /** PROP-2, §80: the cap that binds among the open-risk limit and the firm's two ceilings — named, with its room. */
  capName: { 'open-risk': 'open-risk limit', 'daily-dd': 'prop daily drawdown', 'total-dd': 'prop total drawdown', survival: 'survival risk' },
  bindingCap: (name: string, room: string): ReactNode => `Binding cap: ${name} — ${room} left`,
  bindingCapLots: (name: string, room: string, lots: string): ReactNode => `Binding cap: ${name} — ${room} left — at most ${lots} lot`,
  capUnknown: (names: string): ReactNode => `Not capped by the ${names}: its room is unknown.`,
  /** PROP-1, §77: the room under the prop firm's open-risk limit, like the allowed risk — and the lots it holds at this stop. */
  openRiskCap: (room: string): ReactNode => `Open-risk limit: ${room} left`,
  openRiskCapLots: (room: string, lots: string): ReactNode => `Open-risk limit: ${room} left — at most ${lots} lot`,
  maxAdds: (max: string): ReactNode => `No add: this pyramid already has its ${max} adds.`,
  waiting: 'Type the entry and the stop to size it.',
  noInstrument: 'This account does not define this symbol, so nothing is sized.',
  /** INSTR-1, §52: a new account defines nothing until a symbol is read from its own terminal. */
  noInstruments: 'This account defines no symbol yet, so nothing can be sized. Define one on the MetaTrader page.',
  stopSide: 'The stop must be on the losing side of the entry.',
  tooSmall: 'Not possible at this stop distance: the size is below the minimum volume.',
  costUnknown: 'The commission on this symbol is not known yet, so these lots leave no room for it.',
  /** The example follows the symbol's own scale: 4150.00 at two decimals, 4150.000 at three. */
  unreadable: (example: string): string => `Enter a price like ${example}.`,
  /** INSTR-1, §52 — the one line under the boxes: which definition sized it. Each fact is one span, joined by ` · `. */
  source: {
    account: (name: string): ReactNode => `Definition of “${name}”`,
    carriedOver: 'carried over from before definitions were per account',
    contract: (value: string): ReactNode => `contract ${value} per price unit, per lot`,
    step: (lots: string): ReactNode => `step ${lots}`,
    min: (lots: string): ReactNode => `min ${lots}`,
    max: (lots: string): ReactNode => `max ${lots}`,
  },
  /** Said, never enforced: the broker refuses the order, not this panel. */
  aboveMax: (lots: string, max: string): ReactNode => `${lots} lot is above the ${max} lot this broker takes in one order.`,
  notRead: 'Today’s deals were not read, so nothing can be sized right now.',
  securing: 'Stops that would secure the profit lock:',
  securingStop: (symbol: string, ticket: string, price: string): ReactNode => `${symbol} ${ticket} → ${price}`,
  securingUnknown: 'The stop that would secure the profit lock is not known: what the stops secure now is not.',
  /** GREEN-3's gate rows (§81): each warns, never blocks — the size is still given under them. */
  gates: {
    dayEnded: '✖ The day is over — ended with «پایان روز»',
    missedUrge: '⚠ After a missed setup — an urge to make it back?',
    firstTouch: (text: string): string => `⚠ ${text}`,
  },
}

export default words
