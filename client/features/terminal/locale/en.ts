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
    /**
     * **`MANUAL` no longer means "corrected by hand", and §23's approved word for it is now wrong**
     * (day 20). Migration 0011 holds `MANUAL` if and only if a real fill is stored on the row, and
     * nothing in the app writes the label any other way — so the only thing it can mean is this.
     * Recorded as a correction to §23 in `FARSI_COPY_REVIEW.md` §24, and **approved 2026-10-06**.
     */
    source: { SEEDED: 'Typed in', MANUAL: 'Confirmed by a real fill', MT5: 'From MetaTrader' },
    /** Which terminal confirmed it — `instruments` is global, a confirmation is not (migration 0010). */
    checkedAgainst: (login: string): ReactNode => `checked against account ${login}`,
    confirm: 'Confirm from MetaTrader',
    /** The MetaTrader control's own refusal, worded here rather than printed from the server (D-272). */
    refusedByFill: (ticket: string): ReactNode =>
      `Position ${ticket} already proves this instrument, and a fill is stronger evidence than a specification. Nothing was changed.`,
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

    /**
     * **The second control: a real fill** (day 20) — `FARSI_COPY_REVIEW.md` §24, approved 2026-10-06.
     *
     * It exists because the control above is unreachable on his broker: `symbol_info` contradicts itself
     * and always will (D-259). A fill cannot contradict itself, so this is the one way the row can ever
     * say its figures were checked. Every sentence here is about *the money he was actually paid*.
     */
    fill: {
      title: 'Confirm from a real fill',
      note: 'A closed trade proves what one price unit is worth. Type one in and the journal checks its own figure against what you were paid — nothing is changed either way.',
      ticket: 'Position ticket',
      volume: 'Lots',
      open: 'Opened at',
      close: 'Closed at',
      profit: 'Profit',
      /** The trap: his own balance moved 5.12 where the profit was 5.26. The label must not invite it. */
      profitHint: 'The trade’s own profit, not the change in your balance — commission is not part of this.',
      confirm: 'Confirm from this fill',
      confirmed: 'Confirmed by a real fill. No figure changed.',
      /** Which fill, and on which account — the evidence, so a later reader can find it again. */
      storedBy: (ticket: string, login: string): ReactNode => `proved by position ${ticket} on account ${login}`,
      stored: (open: string, close: string, lots: string, profit: string): ReactNode =>
        `${lots} lots, ${open} → ${close}, paid ${profit}`,
      needsTerminal: 'Open MetaTrader and log in to the account the fill happened on, then read again.',
      /** The arithmetic, both sides, because a verdict he cannot check is worth nothing. */
      disagrees: (predicted: string, reported: string): ReactNode =>
        `This fill does not match the journal’s figure: it works out to ${predicted} and you entered ${reported}. Nothing was changed.`,
      flat: 'This fill opened and closed at the same price, so there is nothing to work out.',
      wrongAccount: (terminal: string, claimed: string): ReactNode =>
        `MetaTrader is logged in to account ${terminal}, and this fill says ${claimed}. Log in to that account first.`,
      /**
       * **Both controls refuse while a fill is stored** (D-272). It names the execution that stands,
       * because a refusal he cannot act on is a dead end, and says plainly that nothing was destroyed.
       */
      alreadyProved: (ticket: string): ReactNode =>
        `Position ${ticket} already proves this instrument. Evidence is never replaced, so nothing was changed.`,
      notNumber: 'This is not a number',
      tooPrecise: (decimals: number): string => `This is quoted to ${String(decimals)} decimal places`,
      notATicket: 'A ticket is the number MetaTrader shows, with no spaces',
      notMoney: 'A profit is an amount like 5.26, and cannot be zero',
    },
  },

  /**
   * **A symbol defined for one account, from its own terminal, once** (INSTR-1, migration 0027) — `FARSI_COPY_REVIEW.md`
   * §52. The question is asked in two places with the same words: on this page, before the first trade, and in the day
   * sync, under a deal of a symbol the account does not define. Every figure arrives formatted, in Latin digits.
   */
  define: {
    title: 'Symbol definitions',
    account: (name: string): ReactNode => `Definitions of “${name}”, the journal account this terminal is logged in to.`,
    noAccount:
      'This terminal’s login is linked to no journal account, so there are no definitions to show. Link it from that account’s day sync, then read again.',
    none: 'This account defines no symbol yet. Define one here before the first trade: the sizing panel and the card form need it.',
    symbol: 'Symbol',
    read: 'Read from MetaTrader',
    notASymbol: 'A symbol is 3 to 12 capital letters and digits, as MetaTrader shows it.',
    offer: (symbol: string): ReactNode => `Define ${symbol} for this account from MetaTrader`,
    reading: 'Reading the symbol from MetaTrader…',
    question: (symbol: string, account: string): ReactNode =>
      `Define ${symbol} for “${account}” with these figures? A definition is written once and is not changed afterwards.`,
    scale: (decimals: string, scale: string): ReactNode => `${decimals} (scale ${scale})`,
    agree: 'tick value and contract size agree',
    fromTick: 'From the tick value',
    fromContract: 'From the contract size',
    provedByTick: (ticket: string, value: string): ReactNode =>
      `Position ${ticket} paid exactly what the tick value predicts, so ${value} is stored.`,
    provedByContract: (ticket: string, value: string): ReactNode =>
      `Position ${ticket} paid exactly what the contract size predicts, so ${value} is stored.`,
    maxLot: 'Largest lot',
    broker: 'Broker',
    brokerAccount: (server: string, login: string): ReactNode => `${server} · account ${login}`,
    confirm: 'Define this symbol',
    cancel: 'Not now',
    done: (symbol: string): ReactNode => `${symbol} is now defined for this account.`,
    failed: 'The definition could not be written.',
    standing: (symbol: string, account: string): ReactNode =>
      `“${account}” already defines ${symbol}, and a definition is not replaced. Nothing was changed.`,
    unlinked: (login: string): ReactNode =>
      `MetaTrader is on account ${login}, which no journal account is linked to, so there is no account to define this symbol for.`,
    /** Each names the two numbers that disagree. The currency and one-sided-tick refusals are `spec.refusal`'s. */
    refusal: {
      volumeBounds: (min: string, max: string): ReactNode =>
        `MetaTrader gives a largest lot of ${max} below its smallest of ${min}, so nothing is stored.`,
      // §99 (TERM-1 item 2): the proof's threshold in his words; the first proving trade confirms it by itself (D-831).
      needsClosedDeal: (fromTick: string, fromContract: string, least: string): ReactNode =>
        `MetaTrader contradicts itself: its tick value works out to ${fromTick} and its contract size to ${fromContract}. Only a closed trade of this symbol on this account with at least ${least} profit or loss shows which is right — the first one confirms it by itself; nothing to do. Nothing is stored until then.`,
      dealsProveNothing: (fromTick: string, fromContract: string, deals: string): ReactNode =>
        `MetaTrader’s tick value works out to ${fromTick} and its contract size to ${fromContract}, and the ${deals} closed trades that were read do not show which is right. Nothing is stored.`,
    },
  },
}

export default en
