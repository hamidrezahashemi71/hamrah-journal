import type { ReactNode } from 'react'

/**
 * The scratch calculator's own words — `FARSI_COPY_REVIEW.md` §7. Its boxes and hints are the risk form's, read
 * from that locale; only what the calculator says and a card does not is here. Byte-identical to before 12b-3:
 * `calculator.spec.ts` and `bidi.spec.ts` find the dialog by its title and the box by its label.
 */
const en = {
  title: 'Position size',
  note: 'Nothing here is saved. Closing clears it.',
  accountSize: 'Account size',
  ofAccount: 'Of the account',
  accountSizeError: 'Enter the account size as an amount above zero, e.g. 10000.00.',
  /** PLAN-1 (`FARSI_COPY_REVIEW.md` §56): the one thing here that leads to a save — and the save is the plan form's. */
  toPlan: 'Create a plan from this calculation',
  toPlanNeeds: 'Enter the symbol, entry, stop and size first.',
  planSaved: 'Plan saved. You can compute another scenario.',
  /**
   * MetaTrader's own quote, while it is fresh (PLAN-1 item 5). `Bid` and `Ask` are MetaTrader's own names and are not
   * words of either language: the sentences take the side as a figure (`QuoteLine`'s `SIDE_NAME`).
   */
  quote: (bid: string, ask: string, age: string): ReactNode => `MetaTrader: Bid ${bid} · Ask ${ask} (${age} s ago).`,
  quoteAbove: (difference: string, side: string): ReactNode => `Your entry is ${difference} above ${side}.`,
  quoteBelow: (difference: string, side: string): ReactNode => `Your entry is ${difference} below ${side}.`,
  quoteEqual: (side: string): ReactNode => `Your entry is at ${side}.`,
  /** The entry box holds what the quote put there, untouched (`FARSI_COPY_REVIEW.md` §58). */
  entryFromMetaTrader: 'From MetaTrader',
  /** The accessible name of the two small buttons; what they show is the side's own name. */
  entryFrom: (side: string): string => `Put ${side} in Entry`,
}

export default en
