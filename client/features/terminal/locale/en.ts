import type { ReactNode } from 'react'

/**
 * The MetaTrader page (day 16) — `FARSI_COPY_REVIEW.md` §20. The column words and the direction words are the
 * position form's, read from its locale rather than said twice (§13 there).
 */
const en = {
  title: 'MetaTrader',
  note: 'Read from the terminal. Nothing here is written to the journal.',
  refresh: 'Read again',
  reading: 'Reading the terminal…',
  absent: {
    connector: "MetaTrader isn't reachable: the connector is not running. The journal works the same without it.",
    terminal: "MetaTrader isn't reachable: the terminal is closed or not logged in.",
  },
  unreadable: 'The connector answered in a form this app cannot read, so nothing is shown.',
  account: (number: string, company: string, server: string, currency: string): ReactNode =>
    `Terminal account ${number} · ${company} · ${server} · ${currency}`,
  mode: { DEMO: 'Demo', CONTEST: 'Contest', REAL: 'Real' },
  orders: { title: 'Pending orders', empty: 'No pending orders in the terminal.' },
  positions: { title: 'Open positions', empty: 'No open positions in the terminal.' },
  ticket: 'Ticket',
}

export default en
