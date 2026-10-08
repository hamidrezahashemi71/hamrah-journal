import type { ReactNode } from 'react'

/**
 * Syncing a day with MetaTrader (day 23A-2) — `FARSI_COPY_REVIEW.md` §29, **proposed**.
 *
 * The refusals of a single row (an unknown symbol, a scale, a fee) are the fill's own sentences, reused
 * rather than written twice (`FILL_WORDS`); these are only what the sync says that the fill never had to.
 */
const words = {
  open: 'Sync this day',
  title: 'Sync this day with MetaTrader',
  close: 'Close',
  refresh: 'Read again',
  reading: 'Reading the terminal…',
  note: 'Nothing is written until you confirm. Notes, timeframe and screenshots stay yours to add.',

  write: (count: number) => (count === 1 ? 'Write 1 card' : `Write ${String(count)} cards`),
  writing: 'Writing…',
  nothingToWrite: 'Nothing new on this day: the journal already holds everything MetaTrader shows.',
  written: (count: number) => (count === 1 ? '1 card written.' : `${String(count)} cards written.`),

  fromPlan: 'from its plan',
  /** A deal that a card he typed may already be — never linked here (D-311). */
  twin: (time: string): ReactNode => `A #trade you wrote at ${time} may already be this deal — left unticked so it is not written twice.`,
  synced: (count: number) => `Already in the journal: ${String(count)}.`,
  notYet: (orders: number, closes: number) =>
    `Not synced yet: ${String(orders)} cancelled or expired orders, ${String(closes)} closing deals.`,

  noEntry: (ticket: string): ReactNode => `${ticket} names no entry price (a stop-limit's is not read), so no plan is written for it.`,
  orderUnreadable: (ticket: string, symbol: string): ReactNode => `${ticket}: the terminal cannot describe ${symbol}, so it is not priced.`,
  orderUnconvertible: (ticket: string, detail: string): ReactNode => `${ticket} could not be read exactly: ${detail}`,

  clockRefused: 'The broker’s clock could not be measured, so which day each deal belongs to is unknown and nothing is synced. Read again when the market is open; a single deal can still be filled from the panel beside this one.',
  bindingRefused: 'This journal account is not bound to the terminal’s login. Bind it from “Fill from MetaTrader” first.',
  changed: 'MetaTrader or the journal changed since this preview. Here is the new one — check it and confirm again.',
}

export default words
