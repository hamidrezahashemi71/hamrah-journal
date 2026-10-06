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

  /** The instrument specification section (day 19) — `FARSI_COPY_REVIEW.md` §23, approved 2026-10-06. */
  spec: {
    title: 'Instrument specification',
    note: 'What your broker says, beside what the journal uses. Nothing here changes until you confirm it.',
    columns: { field: 'Field', broker: 'MetaTrader', journal: 'The journal' },
    fields: {
      price_scale: 'Price decimals',
      value_per_unit_minor: 'Value of one price unit, per lot',
      lot_step: 'Lot step',
      min_lot: 'Smallest lot',
    },
    source: { SEEDED: 'Typed in', MANUAL: 'Corrected by hand', MT5: 'From MetaTrader' },
    /** Which terminal confirmed it — `instruments` is global, a confirmation is not (migration 0010). */
    checkedAgainst: (login: string): ReactNode => `checked against account ${login}`,
    confirm: 'Confirm from MetaTrader',
    confirmed: 'Confirmed from MetaTrader. No figure changed.',
    agrees: 'Every figure matches. Confirming records where they came from and changes nothing.',
    /** The sentence that stands between him and a silent rewrite of his own history. Counted, never quoted. */
    wouldChange: (count: string): ReactNode =>
      `Changing this changes the risk shown on ${count} existing cards.`,
    blocked: 'Nothing can be written from this screen today. What to do about a difference is a decision on its own.',
    refusal: {
      unknownInstrument: (symbol: string): ReactNode =>
        `The terminal trades ${symbol}, which the journal does not have. Add it deliberately — a near-match would be a different contract.`,
      profitCurrency: (profit: string, account: string): ReactNode =>
        `Profits on this symbol are paid in ${profit} but the account is in ${account}, so its value moves with the exchange rate. There is no fixed number to store.`,
      asymmetricTickValue:
        'This symbol is worth more in one direction than the other, so there is no single value to store.',
      contractSizeDisagrees: (fromTick: string, fromContract: string): ReactNode =>
        `MetaTrader contradicts itself: its tick value works out to ${fromTick} while its contract size works out to ${fromContract}. The journal will not guess which is right.`,
    },
    absent: {
      connector: 'The specification cannot be read: the connector is not running.',
      terminal: 'The specification cannot be read: the terminal is closed or not logged in.',
    },
    unreadable: 'The connector answered in a form this app cannot read.',
    /** A refusal the broker's own numbers forced — not this app failing. */
    refused: 'MetaTrader’s figures for this symbol cannot be converted exactly, so none of them is used.',
  },
}

export default en
