import type { ReactNode } from 'react'

/**
 * Syncing a day with MetaTrader — `FARSI_COPY_REVIEW.md` §29, **approved 2026-10-08**, and §30 (day 23B-1: linking
 * a card he typed, a card he deleted), **approved 2026-10-08**.
 *
 * The refusals of a single row (an unknown symbol, a scale, a fee) and the one-time linking question were the fill
 * panel's until it was removed (SYNC-1, D-442); they are here now, as §47.
 * A ticket in a sentence is its bare number (D-325): the hashtag beside it says what the number is.
 */
const words = {
  open: 'Sync this day',
  title: 'Sync this day with MetaTrader',
  close: 'Close',
  refresh: 'Read again',
  reading: 'Reading the terminal…',
  note: 'Nothing is written until you confirm. Notes, timeframe and screenshots stay yours to add.',

  write: (count: number) => (count === 1 ? 'Write 1 card' : `Write ${String(count)} cards`),
  /** §30: the confirm when some rows are links. */
  confirm: (writes: number, links: number) =>
    writes === 0
      ? links === 1 ? 'Link 1 card' : `Link ${String(links)} cards`
      : `${writes === 1 ? 'Write 1 card' : `Write ${String(writes)} cards`} · link ${String(links)}`,
  writing: 'Writing…',
  nothingToWrite: 'Nothing new on this day: the journal already holds everything MetaTrader shows.',
  written: (count: number) => (count === 1 ? '1 card written.' : `${String(count)} cards written.`),
  /** §30: after a confirm that linked. */
  writtenAndLinked: (writes: number, links: number) => `${String(writes)} written, ${String(links)} linked.`,

  fromPlan: 'from its plan',
  /** A row a card he typed may already be (D-311). `hashtag` is the row's own kind. */
  twin: (hashtag: string, time: string): ReactNode =>
    `A ${hashtag} you wrote at ${time} may already be this — so it is not ticked.`,
  /** §56 (PLAN-1): a pending order that is exactly a `#plan` he wrote — linked to it by default, never written beside it. */
  matchesPlan: (time: string): ReactNode => `Same as the plan you wrote at ${time}: it will be linked, not written again.`,
  choice: {
    skip: 'Skip',
    write: 'Write a new card',
    link: (hashtag: string, time: string): ReactNode => `Link to your ${hashtag} at ${time}`,
  },
  /** §30: the `#plan` he typed that this deal may have been taken from (D-326). Opt-in. */
  planTwin: (hashtag: string, time: string): ReactNode => `Taken from your ${hashtag} of ${time}`,
  /** §43 (5L-B2): the deals say this trade is an add. Ticked by default; unticked, it is written as a first leg of its own. */
  add: (leg: string, time: string): ReactNode => `Leg ${leg} of the pyramid that began at ${time}, broker clock`,
  /** What a link fills on his card — only what is empty there (R-a, D-323). */
  fills: (columns: string): ReactNode => `Linking fills only what is empty on it: ${columns}.`,
  keeps: (columns: string): ReactNode => `What you typed stays: ${columns}.`,
  column: {
    mt5_ticket: 'ticket',
    from_plan_card_id: 'the plan it came from',
    commission_minor: 'commission',
    swap_minor: 'swap',
    mt5_broker_time: 'broker time',
  },
  /** A row whose card he deleted and then destroyed (0022): it can be written again, and not restored. */
  destroyed: (hashtag: string, when: string): ReactNode =>
    `You deleted the ${hashtag} that held this, on ${when}, and then deleted it permanently — so it is not ticked. Tick it to write it again.`,
  /** A row whose card he deleted (D-324). */
  deleted: (hashtag: string, when: string): ReactNode =>
    `You deleted the ${hashtag} that held this, on ${when} — so it is not ticked. Tick it to write it again, or restore the deleted card instead.`,

  synced: (count: number) => `Already in the journal: ${String(count)}.`,
  /** §31, approved: closing deals are rows since 23B-1d, so only the orders are left. */
  /** §34 (23B-5), proposed: a plan the broker's own order state closes. */
  ended: { CANCELED: 'cancelled', EXPIRED: 'expired', REJECTED: 'rejected' },
  /** Under a plan row for an order already ended — unticked, written only if he wants the record. */
  endedOrder: (state: string, brokerTime: string): ReactNode =>
    `This order was ${state} at broker ${brokerTime}, so it is not ticked. If you tick it, the plan is written already closed.`,
  closeAll: (count: number) => (count === 1 ? 'Close the plan MetaTrader ended' : `Close the ${String(count)} plans MetaTrader ended`),
  closureLine: (hashtag: string, time: string, ticket: string, state: string, brokerTime: string): ReactNode =>
    `${hashtag} ${time} — order ${ticket} ${state} at broker ${brokerTime}`,
  closeOnly: (count: number) => (count === 1 ? 'Close 1 plan' : `Close ${String(count)} plans`),
  closed: (count: number) => (count === 1 ? '1 plan closed.' : `${String(count)} plans closed.`),

  /**
   * A `#result` row (23B-1d) — `FARSI_COPY_REVIEW.md` §31, approved 2026-10-08. Its amount is that one deal's net:
   * profit + commission + swap. The hashtags arrive from the registry, never spelled here.
   */
  net: (amount: string): ReactNode => `net ${amount}`,
  fromTrade: 'from its trade',
  fromTypedTrade: (hashtag: string, time: string): ReactNode => `from your ${hashtag} at ${time}`,
  noTrade: (hashtag: string): ReactNode =>
    `Its opening deal is not in the journal or in this read, so it is written without its ${hashtag}.`,
  /**
   * §31, APPROVED 2026-10-08: the opening deal was read, on another day, and no card holds it — `noTrade` would be
   * false. Re-worded by the owner on 23B-3 for the row as it now starts — unticked — saying what a tick would do.
   */
  tradeNotInJournal: (hashtag: string, day: string): ReactNode =>
    `Its opening deal, on ${day}, is in no ${hashtag} yet, so it is not ticked. If you tick it, it is written without a ${hashtag}; better to sync that day first.`,
  /** §31, approved 2026-10-08 (reworded 23B-1c): a reversal — the only deal that is neither side. */
  notClosing: (ticket: string, hashtag: string): ReactNode =>
    `${ticket} is a reversal (INOUT), which the journal does not record as a ${hashtag}.`,

  noEntry: (ticket: string): ReactNode => `${ticket} names no entry price (a stop-limit's is not read), so no plan is written for it.`,
  orderUnreadable: (ticket: string, symbol: string): ReactNode => `${ticket}: the terminal cannot describe ${symbol}, so it is not priced.`,
  orderUnconvertible: (ticket: string, detail: string): ReactNode => `${ticket} could not be read exactly: ${detail}`,
  /** 2026-10-13 (D-518): a deal the connector refused, and why nothing of its position is among the rows. */
  dealUnconvertible: (ticket: string, detail: string): ReactNode =>
    `Deal ${ticket} could not be read exactly, so nothing of its position is offered: ${detail}`,

  /** §33, APPROVED 2026-10-08 (23B-3): the same panel over every day since the account opened ("sync what's missing"). */
  missingTitle: 'Sync what’s missing',
  /** §33, APPROVED 2026-10-08 (23B-3): a close whose opening deal is before the account opened — the initial balance holds its entry. */
  beforeOpened: (hashtag: string, day: string): ReactNode =>
    `Its opening deal, on ${day}, is before this account opened in the journal, so it is written without its ${hashtag}.`,
  missingNothing: 'Nothing is missing: the journal holds every deal MetaTrader shows since this account opened.',

  /** §35, PROPOSED (23B-4): an opening deposit or withdrawal, among ones that do not add up to the initial balance. */
  openingSum: (sum: string, initial: string): ReactNode =>
    `Before your first trade, deposits and withdrawals add up to ${sum}, not the initial balance of ${initial}, so it is not ticked. Tick it only if the initial balance does not already hold it.`,
  /** §35, PROPOSED (23B-4): the row is placed with an offset measured on another date (before the first, or in a gap). */
  clockAssumed: 'The broker’s clock was not measured for this date, so its time uses the offset measured on another date — check it.',

  /** §37, approved 2026-10-10 (23C-2): the stops of trades already in the journal — one tick for the group, blank fields only. */
  stopAll: (count: number) =>
    count === 1
      ? 'Write the stops MetaTrader saw onto 1 trade already in the journal — empty fields only'
      : `Write the stops MetaTrader saw onto ${String(count)} trades already in the journal — empty fields only`,
  stopsOnly: (count: number) => (count === 1 ? 'Write the stops of 1 trade' : `Write the stops of ${String(count)} trades`),
  stopped: (count: number) => (count === 1 ? 'Stops written on 1 trade.' : `Stops written on ${String(count)} trades.`),
  stopKept: (typed: string): ReactNode => `Yours is kept: ${typed}.`,
  stopDropped: 'Its first stop was on the winning side of the entry, so it is not written as the stop.',

  /** §38, approved 2026-10-10 (D-380): a read that could not measure the clock — the market is closed — placed by a stored one. */
  clockFrom: (day: string, offset: string): ReactNode =>
    `The market is closed, so the broker’s clock could not be measured now. Every row uses the offset measured on ${day} (${offset}) and is marked clock assumed — check the times.`,
  clockAssumedFrom: (day: string): ReactNode => `Clock assumed: placed by the offset measured on ${day} — check its time.`,

  /**
   * §47 (SYNC-1), his choice of two: no clock measured by this read and none stored, because the price it is read from
   * is not moving. It says why, and what resolves it — one read with the market open is kept from then on (D-380).
   */
  clockRefused: 'The broker’s clock is read from a moving price and the market is closed, so nothing is synced. It resolves once the market is open — read again then.',
  /** §47: the same refusal when the market is not the reason — the detail is the measurement's own. */
  clockUnreliable: (detail: string): ReactNode => `The broker’s clock could not be read reliably (${detail}), so nothing is synced. Read again.`,

  /**
   * **The one-time question** (D-244; here since SYNC-1, D-442) — §47. Explicit, named, and asked once: never a silent
   * bind. Its second sentence is the owner's choice (2026-10-11): what linking starts.
   */
  bind: {
    question: (accountName: string, company: string, terminalNumber: string): ReactNode =>
      `Link "${accountName}" to ${company} account ${terminalNumber}? This login’s deals will then be synced and recorded into this journal account.`,
    confirm: 'Link this account',
    cancel: 'Not now',
    failed: 'That account could not be linked, so nothing is synced.',
    /** With the login, by his ruling of 2026-10-11 (§47): which account the journal account is now linked to. */
    done: (terminalNumber: string): ReactNode => `Linked to account ${terminalNumber}.`,
  },
  /** Both numbers, and the way out: the account form is where a move of broker is said deliberately (D-244). */
  accountMismatch: (journalNumber: string, terminalNumber: string): ReactNode =>
    `This journal account is account ${journalNumber}. The terminal is logged in to ${terminalNumber}, so nothing from it is synced into this account. Open the account and change its MetaTrader account number if you have moved broker.`,

  /**
   * **A row the sync will not write, and why** — §47. These four were the fill panel's sentences, borrowed; they are
   * the sync's own since SYNC-1 and say "synced". Each names what it saw: the broker's own string, both scales, the fee.
   */
  unknownSymbol: (symbol: string): ReactNode =>
    `This account does not define ${symbol}, so its prices cannot be read and it is not synced.`,
  scaleMismatch: (symbol: string, terminalScale: string, journalScale: string): ReactNode =>
    `The terminal prices ${symbol} to a scale of ${terminalScale} and this account’s definition uses ${journalScale}. Syncing it would put every price out by that factor, so it is not synced.`,
  /** In money, not in minor units (the owner's ruling, 2026-10-07): the caller formats it and adds the currency. */
  feeCharged: (fee: string): ReactNode =>
    `The broker charged a fee on this deal (${fee}) and this journal has nowhere to record it, so it is not synced. Record this trade by hand.`,
  alreadyRecorded: (ticket: string): ReactNode =>
    `${ticket} is already on a #trade in this account, so it cannot be recorded twice.`,
  changed: 'MetaTrader or the journal changed since this preview. Here is the new one — check it and confirm again.',
}

export default words
