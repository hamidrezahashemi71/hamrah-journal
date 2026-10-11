import type { ReactNode } from 'react'

/**
 * The sizing panel (5L-B2; Addendum B §6) — `FARSI_COPY_REVIEW.md` §43, APPROVED 2026-10-11 around the words he ruled. Every
 * figure arrives already formatted, in Latin digits. The boxes' own labels — symbol, direction, entry, stop, target —
 * are the position form's (§4), and the budget line is the guard's (§42): neither is said a second way here.
 */
const words = {
  title: 'Size of the next entry',
  note: 'A calculator: it places no order and saves nothing.',
  fixedPlan: 'This setup has its own exit plan (SP2L)',
  leg: (leg: string): ReactNode => `Leg ${leg}`,
  allowed: (risk: string): ReactNode => `Allowed risk ${risk}`,
  lots: (lots: string, risk: string): ReactNode => `${lots} lot — risks ${risk}`,
  q: (q: string): ReactNode => `q ${q}`,
  rr: (rr: string): ReactNode => `R:R ${rr}`,
  rrBelow: (minimum: string): ReactNode => `Below your minimum of ${minimum}.`,
  rrBelowFixedPlan: (minimum: string): ReactNode => `Below your minimum of ${minimum} — this setup has its own exit plan.`,
  blocked: {
    'no-budget': 'No daily risk budget is set on this account, so there is nothing to size from.',
    'risk-unknown': 'The risk used today is unknown, so what is left is too.',
    'budget-exhausted': 'No entry: the daily risk budget is used up.',
    'earlier-leg': 'No add: an earlier leg of this pyramid is not at break-even yet.',
    'profit-lock': 'No new entries: the profit lock is on.',
    'pyramid-unknown': 'The deals that were read do not say which pyramid the open position on this side is a leg of.',
    'allowed-unknown': 'An earlier leg of this pyramid was not recorded, so the next leg’s risk is not known.',
  },
  maxAdds: (max: string): ReactNode => `No add: this pyramid already has its ${max} adds.`,
  waiting: 'Type the entry and the stop to size it.',
  noInstrument: 'The journal has no instrument for this symbol, so nothing is sized.',
  stopSide: 'The stop must be on the losing side of the entry.',
  tooSmall: 'Not possible at this stop distance: the size is below the minimum volume.',
  costUnknown: 'The commission on this symbol is not known yet, so these lots leave no room for it.',
  unreadable: 'Enter a price like 4150.00.',
  notRead: 'Today’s deals were not read, so nothing can be sized right now.',
  securing: 'Stops that would secure the profit lock:',
  securingStop: (symbol: string, ticket: string, price: string): ReactNode => `${symbol} ${ticket} → ${price}`,
  securingUnknown: 'The stop that would secure the profit lock is not known: what the stops secure now is not.',
}

export default words
