import type { ReactNode } from 'react'

/**
 * The sizing words (5L-B2; Addendum B §6) — `FARSI_COPY_REVIEW.md` §43, APPROVED 2026-10-11 around the words he ruled. Every
 * figure arrives already formatted, in Latin digits. The day status's sizing panel that said most of them is gone (UX-10A
 * item 4, D-1015); what is left is read by the next add's block on a live trade (`NextAddBlock`, through `openRiskCapText`
 * and `ceilingCapLines`) and by the plan form's «تاچ اول» row (`firstTouchRow`).
 */
const words = {
  allowed: (risk: string): ReactNode => `Allowed risk ${risk}`,
  lots: (lots: string, risk: string): ReactNode => `${lots} lot — risks ${risk}`,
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
  /** RISK-FRAME-1 session 2's rider, FARSI §178 (APPROVED 2026-12-17 22:35): the symbol's own day cap used up, named. */
  symbolCapFull: (symbol: string): ReactNode => `${symbol}’s daily loss cap is full`,
  /** PROP-2, §80: the cap that binds among the open-risk limit and the firm's two ceilings — named, with its room. */
  capName: { 'open-risk': 'open-risk limit', 'daily-dd': 'prop daily drawdown', 'total-dd': 'prop total drawdown', survival: 'survival risk' },
  bindingCap: (name: string, room: string): ReactNode => `Binding cap: ${name} — ${room} left`,
  bindingCapLots: (name: string, room: string, lots: string): ReactNode => `Binding cap: ${name} — ${room} left — at most ${lots} lot`,
  capUnknown: (names: string): ReactNode => `Not capped by the ${names}: its room is unknown.`,
  /** PROP-1, §77: the room under the prop firm's open-risk limit, like the allowed risk — and the lots it holds at this stop. */
  openRiskCap: (room: string): ReactNode => `Open-risk limit: ${room} left`,
  openRiskCapLots: (room: string, lots: string): ReactNode => `Open-risk limit: ${room} left — at most ${lots} lot`,
  costUnknown: 'The commission on this symbol is not known yet, so these lots leave no room for it.',
  notRead: 'Today’s deals were not read, so nothing can be sized right now.',
  /** GREEN-3's «تاچ اول» (§81) — a warning, never a block; in the plan form since UX-10A item 4. */
  gates: {
    firstTouch: (text: string): string => `⚠ ${text}`,
  },
}

export default words
