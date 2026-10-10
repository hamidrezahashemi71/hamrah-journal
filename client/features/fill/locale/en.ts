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
  /**
   * **Neutral since 21C** — it was "Fill a plan from MetaTrader", and the panel fills trades too. Ruled by
   * the owner on 2026-10-07 (§25a), against the longer "Plans and trades from MetaTrader": the two
   * sub-headings below already name both halves, and the control that opens the panel carries the verb.
   */
  title: 'From MetaTrader',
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

  /**
   * Said once, above the rows: what the fill will and will not carry.
   *
   * **"and the time" came out on 21C** (§25a, proposed). It was true of a `#plan`, which the terminal has
   * no instant for — and false of a `#trade` recorded from a deal, whose time is the broker's own stamp
   * converted to his offset. A sentence that is right about half a panel is worse than a shorter one.
   */
  note: 'The numbers come from the terminal. The timeframe and your reasoning are yours to write.',

  /**
   * **The `#trade` half** (day 21B) — `FARSI_COPY_REVIEW.md` §25, **APPROVED by the owner on 2026-10-07**
   * with three corrections, which are marked on the three strings they changed. The heading and the note
   * above are 21C's own and are §25a: the heading was ruled the same day, the note is still proposed.
   *
   * Same rule as above: a refusal names what it saw and what he can do about it. Three of these name
   * something he cannot act on today and say so plainly rather than implying a fault — a closing deal is
   * not an error, it is the other half of the position, and the card that records it does not exist yet.
   */
  deals: {
    title: 'Trades executed',
    fill: 'Record this trade',
    empty: 'No executed trades in the terminal for this day.',

    /**
     * His deposits. Counted rather than dropped, so the list can be checked against the History tab.
     *
     * **Named directly since the owner's ruling of 2026-10-07** (§25 question 2): "deposit and withdrawal
     * rows", not "balance entries" with the plain words in a bracket after it. `ردیف موجودی` goes with it.
     */
    omitted: (count: string): ReactNode =>
      `${count} deposit and withdrawal rows are not shown; they are not trades.`,

    /**
     * Not a fault, and worded so it does not read as one. The closing deal is what a `#result` is filled
     * from, and that card cannot be filled yet — so this says what it is, not what went wrong.
     *
     * **The last clause names the position** since the owner's ruling of 2026-10-07: "the row above or
     * below" did not say above or below *what*, in a list ordered by time where the two halves of one
     * position can be hours apart.
     */
    notAnOpening: (symbol: string): ReactNode =>
      `This is the closing side of a ${symbol} position, not the entry. A result card will be filled from it later; the entry row for this same position is above or below it in this list.`,

    /**
     * The journal has no column for a fee, so the money would vanish. Named, with the figure.
     *
     * **In money, not in minor units** (the owner's ruling, 2026-10-07): he reads his History tab in
     * dollars, and a journal that answers in hundredths is asking him to do the conversion. The caller
     * formats it through `formatMinor` and adds the account's currency.
     */
    feeCharged: (fee: string): ReactNode =>
      `The broker charged a fee on this deal (${fee}) and this journal has nowhere to record it, so nothing was filled. Record this trade by hand.`,

    /** The double-fill guard, said as a sentence rather than as a constraint error (§7). */
    alreadyRecorded: (ticket: string): ReactNode =>
      `${ticket} is already on a #trade in this account, so it cannot be recorded twice.`,

    /**
     * The clock could not be measured — the market is closed, or the quote is not moving. The fill is
     * still offered; what it will not do is claim a time it could not work out (D-275, D-276).
     */
    clockUnmeasurable:
      'The broker’s clock could not be measured just now, so these trades will open with your own time rather than the broker’s. The broker’s own stamp is shown on each row and is saved with the card.',
    /** §38, approved 2026-10-10 (D-380): the market is closed, so the offers are placed by a stored measurement. */
    clockFrom: (day: string, offset: string) =>
      `The market is closed, so the broker’s clock could not be measured now. These trades open with the offset measured on ${day} (${offset}), each marked clock assumed — check the times.`,
    /** Under a row placed with an offset no measurement of its own date vouches for (23B-5, D-358). */
    clockAssumed: 'The broker’s clock was not measured for this date, so this trade opens with the offset measured on another date — check its time.',
  },
} as const

export default en
