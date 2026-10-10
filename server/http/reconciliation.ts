import { Hono } from 'hono'

import { compareBalances, reconcile, type History, type Reconciliation } from '../../shared/reconcile/reconcile.ts'
import { bindingOf } from '../../shared/terminal-fill.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listLiveCardsFrom, listTicketedCards } from '../repository/card-batch.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { accountBalanceMinor } from './account-balance.ts'
import { readMissing } from './missing-sync.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'

/**
 * **The reconciliation badge's one read** (day 23B-2): the journal's balance against MetaTrader's, and on a
 * difference, the causes. On the terminal sub-app because it reaches MetaTrader (D-241).
 *
 * It reads `/snapshot` first — the fast read — for `account_info()`'s BALANCE. Only when the two figures differ does it
 * read the account's whole history for the causes, the same read "sync what's missing" previews. Asked on page load
 * and after every card write (the client's re-check), never on a timer. **Never a false ✅**: a terminal it cannot
 * read, or one on another login, is "cannot reconcile", whatever the figures would have said.
 */
export function reconciliationRoutes(source: TerminalSource, db: Db, now: () => Date = () => new Date()) {
  async function reconciliationOf(accountId: string, signal: AbortSignal): Promise<Reconciliation | null> {
    const account = getAccount(db, accountId)
    if (account === null) return null
    const reading = await source.read(signal)
    if (reading.state === 'absent') return { state: 'unavailable', unavailable: { reason: reading.reason } }
    if (reading.state === 'unreadable') return { state: 'unavailable', unavailable: { reason: 'unreadable', detail: reading.detail } }

    const terminal_login = reading.snapshot.account.number
    const binding = bindingOf(account.mt5_account_number, terminal_login)
    if (binding !== 'matching') return { state: 'unavailable', unavailable: { reason: 'binding', binding, terminal_login } }

    const journal = accountBalanceMinor(db, account)
    const mt5 = reading.snapshot.account.balance_minor
    const agreed = compareBalances(journal, mt5)
    if (agreed !== null) return agreed

    const missing = await readMissing(source, db, account.id, now(), signal)
    const history: History = missing === null || missing.reading.state !== 'present' || missing.answer.proposal === null
      ? { state: 'unread', detail: missing === null ? 'not found' : readingDetail(missing.reading) }
      : {
          state: 'read', snapshot: missing.reading.snapshot, proposal: missing.answer.proposal,
          ticketed: listTicketedCards(db, account.id), scopeCards: listLiveCardsFrom(db, account.id, account.opened_on),
          openedOn: account.opened_on, initialBalanceMinor: account.initial_balance_minor,
          clockHistory: listOffsetsFor(db, account.id, missing.reading.snapshot.account.number),
        }
    return reconcile(journal, mt5, history)
  }

  return new Hono().get('/', async (c) => {
    const found = await reconciliationOf(c.req.query('account') ?? '', c.req.raw.signal)
    return found === null ? c.json({ error: 'not found' } as const, 404) : c.json(found)
  })
}

function readingDetail(reading: { readonly state: string; readonly detail?: string; readonly reason?: string }): string {
  return reading.detail ?? reading.reason ?? reading.state
}

export const RECONCILIATION_PATH = '/reconciliation'
