import type { ReactNode } from 'react'

/**
 * **Filling a `#plan` from MetaTrader** (day 18) — `FARSI_COPY_REVIEW.md` §22, **proposed, not approved**.
 *
 * ## The rule every refusal here obeys
 *
 * **A refusal names which two values disagree, and what he can do about it.** Not "account mismatch",
 * not "unknown symbol" — a refusal he cannot act on is a dead end with a polite tone, and it is
 * indistinguishable from the app being broken.
 *
 * So the account refusal carries **both** numbers, the journal's and the terminal's, and points at the
 * account form as the deliberate way out (D-244's escape hatch). The symbol refusal carries the exact
 * string the broker used, because that string is the thing he has to map.
 *
 * The column words, the direction words and the pending types are the terminal page's and the position
 * form's, read from their locales rather than said a second time here.
 */
const en = {
  /** The control in the day's bar. Short: it sits beside the card picker and Fold all. */
  open: 'Fill from MetaTrader',
  title: 'Fill a plan from MetaTrader',
  close: 'Close',
  refresh: 'Read again',
  reading: 'Reading the terminal…',

  /** One control per row. The ticket is beside it, so this does not repeat it. */
  fill: 'Fill a plan',
  empty: 'Nothing in the terminal to fill from: no pending orders and no open positions.',

  /**
   * Both numbers, and the way out. He can only have got here by having two accounts, or by moving
   * broker — and the account form is where either is resolved deliberately.
   */
  accountMismatch: (journalNumber: string, terminalNumber: string): ReactNode =>
    `This journal account is account ${journalNumber}. The terminal is logged in to ${terminalNumber}, so nothing here can be filled into it. Open the account and change its MetaTrader account number if you have moved broker.`,

  /** The one-time question. Explicit, named, and asked once — never a silent bind. */
  bind: {
    question: (accountName: string, company: string, terminalNumber: string): ReactNode =>
      `Link "${accountName}" to ${company} account ${terminalNumber}? Plans filled from the terminal will be checked against it.`,
    confirm: 'Link this account',
    cancel: 'Not now',
    failed: 'That account could not be linked, so nothing was filled.',
  },

  /**
   * The broker's own string, verbatim, because that is what has no mapping. Never softened to "this
   * symbol": he has to know which spelling to add.
   */
  unknownSymbol: (symbol: string): ReactNode =>
    `${symbol} is not an instrument in this journal, so its prices cannot be read. Nothing was filled.`,

  /** Both scales. A scale out by ten is every price on the card out by ten, and it looks real. */
  scaleMismatch: (symbol: string, terminalScale: string, journalScale: string): ReactNode =>
    `The terminal prices ${symbol} to a scale of ${terminalScale} and this journal uses ${journalScale}. Filling it would put every price out by that factor, so nothing was filled.`,

  /** Said once, above the rows: what the fill will and will not carry. */
  note: 'The numbers come from the terminal. The timeframe, your reasoning and the time are yours to write.',
} as const

export default en
