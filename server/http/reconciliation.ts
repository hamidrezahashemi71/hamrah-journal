import { Hono } from 'hono'

import { compareBalances, reconcile, type History, type Reconciliation } from '../../shared/reconcile/reconcile.ts'
import { bindingOf } from '../../shared/terminal-fill.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import type { Balances } from '../domain/day-review/gate.ts'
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
 *
 * **That history read writes, as it always has** — the measured clock (23B-3) and, since GREEN-4, a blank order type
 * on every trade since the account opened whose order the read returns (`readMissing`, D-983): broker facts into
 * blanks, never a figure of his.
 */
/**
 * **The two balances, and nothing else** — the fast read, `/snapshot` alone. What the badge starts from, and all the
 * daily review's gate asks (D-541): equal to the cent, or by how much not, or why it cannot be said. No history is read.
 */
export async function readBalances(source: TerminalSource, db: Db, account: Account, signal: AbortSignal): Promise<Balances> {
  const reading = await source.read(signal)
  if (reading.state === 'absent') return { state: 'unavailable', unavailable: { reason: reading.reason } }
  if (reading.state === 'unreadable') return { state: 'unavailable', unavailable: { reason: 'unreadable', detail: reading.detail } }

  const terminal_login = reading.snapshot.account.number
  const binding = bindingOf(account.mt5_account_number, terminal_login)
  if (binding !== 'matching') return { state: 'unavailable', unavailable: { reason: 'binding', binding, terminal_login } }

  const journal_minor = accountBalanceMinor(db, account)
  const mt5_minor = reading.snapshot.account.balance_minor
  return compareBalances(journal_minor, mt5_minor) ?? { state: 'differs', journal_minor, mt5_minor, difference_minor: mt5_minor - journal_minor }
}

export function reconciliationRoutes(source: TerminalSource, db: Db, now: () => Date = () => new Date()) {
  async function reconciliationOf(accountId: string, signal: AbortSignal): Promise<Reconciliation | null> {
    const account = getAccount(db, accountId)
    if (account === null) return null
    const balances = await readBalances(source, db, account, signal)
    if (balances.state !== 'differs') return balances
    const { journal_minor: journal, mt5_minor: mt5 } = balances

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
