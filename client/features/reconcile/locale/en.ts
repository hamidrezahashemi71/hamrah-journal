import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * The reconciliation badge and its causes (day 23B-2) — `FARSI_COPY_REVIEW.md` §33, **APPROVED** 2026-10-08. Amounts arrive
 * formatted with their currency, tickets as bare numbers, hashtags from the registry: nothing here spells a kind.
 */
const words = {
  reconciled: '✅ Matches MetaTrader',
  differs: (difference: string): ReactNode => sentence('⚠ Off from MetaTrader by ', ltr(difference)),
  cannot: 'Cannot reconcile',
  unavailable: {
    connector: 'the connector is not running',
    terminal: 'MetaTrader is not running',
    unreadable: 'MetaTrader’s answer could not be read',
    mismatched: (login: string): ReactNode => sentence('the terminal is on login ', ltr(login), ', not this account’s'),
  },
  syncMissing: 'Sync what’s missing',
  title: 'Reconcile with MetaTrader',
  figures: (journal: string, mt5: string): ReactNode => sentence('Journal ', ltr(journal), ' · MetaTrader ', ltr(mt5)),
  causesTitle: 'Why they differ',

  unsynced: (hashtag: string, ticket: string, day: string, amount: string): ReactNode =>
    sentence(ltr(hashtag), ' ', ltr(ticket), ' of ', ltr(day), ' is not in the journal yet (', ltr(amount), ').'),
  heldBack: {
    twin: 'A card you typed may already be it, so it is not ticked — your card is kept.',
    deleted: 'You deleted the card that held it, so it is not ticked.',
    openingUnrecorded: (hashtag: string): ReactNode => sentence('Its opening deal is in no ', ltr(hashtag), ', so it is not ticked.'),
    tradeRowSkipped: (hashtag: string): ReactNode => sentence('It travels with its ', ltr(hashtag), ' row, which is not ticked.'),
    /** §35, PROPOSED (23B-4): an opening deposit among ones that do not add up to the initial balance. */
    openingSum: 'It is before your first trade, and those deposits and withdrawals do not add up to the initial balance, so it is not ticked — the initial balance may already hold it.',
  },
  refused: (ticket: string, amount: string, why: ReactNode): ReactNode =>
    sentence(ltr(ticket), ' (', ltr(amount), ') is not recorded by the journal: ', why, '.'),
  refusedWhy: {
    unknownSymbol: 'its symbol is not in the journal',
    fee: 'it carries a fee the journal has no column for',
    reversal: 'it is a reversal (INOUT)',
    other: (reason: string): ReactNode => ltr(reason),
  },
  /**
   * §35, PROPOSED (23B-4) — re-worded: deposits are `#balance` rows now, so this is said only when the history could not
   * be turned into rows (the clock, or another login), and the line under the causes says which.
   */
  deposit: (amount: string, time: string, ticket: string): ReactNode =>
    sentence('A deposit of ', ltr(amount), ' at broker ', ltr(time), ' (', ltr(ticket), ') is not in the journal yet.'),
  withdrawal: (amount: string, time: string, ticket: string): ReactNode =>
    sentence('A withdrawal of ', ltr(amount), ' at broker ', ltr(time), ' (', ltr(ticket), ') is not in the journal yet.'),
  resultDiffers: (hashtag: string, ticket: string, recorded: string, deal: string): ReactNode =>
    sentence('Your ', ltr(hashtag), ' for ', ltr(ticket), ' says ', ltr(recorded), '; the deal says ', ltr(deal), '. Your value is kept.'),
  unexplained: (amount: string): ReactNode => sentence('Not explained by any of these: ', ltr(amount), '.'),
  allExplained: 'These explain the whole difference.',
  causesUnknown: {
    history: 'MetaTrader’s history could not be read, so the causes are unknown.',
    clock: 'The broker’s clock could not be measured, so the deals cannot be placed on their days.',
  },
}

export default words
