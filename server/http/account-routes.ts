import { Hono } from 'hono'

import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { countAccountChildren, deleteAccount, getAccount, setAccountArchived } from '../repository/accounts.ts'
import { countLiveOrders } from '../repository/executor-orders.ts'
import { countUnclearInLife } from '../repository/unlinked-fills.ts'
import { monthDayTally } from '../domain/month-tally.ts'
import { countCardsByDayInMonth, listBalanceAffectingCards } from '../repository/cards.ts'
import { accountBalanceMinor, accountPerformanceOf } from './account-balance.ts'
import { challengeFor } from './account-challenge.ts'

/**
 * **An account's counts, and archiving it** (UX-1 item 4, migration 0016, D-366), mounted at `/api` by `app.ts` — its
 * own file for D-215's reason, `app.ts` being at its ceiling; the counts route moved here with the archive, and the
 * month read with SET-1, when mounting the Settings routes would have grown that file.
 *
 * Archiving is reversible, so neither archive route asks a confirmation (as "I withdrew this plan" does not, D-359):
 * nothing is deleted, nothing is moved — one column is stamped or cleared. Both are writes, so the day's automatic
 * backup is taken after them like any other, and a backup carries the stamp (the column is in the row, D-086).
 */
export function accountRoutes({ db, now, mediaRoot }: { db: Db; now: () => Date; mediaRoot: string }) {
  return new Hono()
    /**
     * **Deleting an account, and its cards, images and every row it holds** (moved here from `app.ts` with EXEC-1, that
     * file being at its ceiling). **Refused while an order sent from one of its plans may still be live** (409;
     * data-integrity-reviewer, M5): the cascade would remove its ledger row, and nothing could then cancel an order that
     * MetaTrader still holds — «لغو سفارش» first, or wait for it to end. Since EXEC-SENT-1 a send MetaTrader answered
     * unclearly counts too, unsettled and inside its order's window: that order may be waiting there (§2.6, D-1103).
     */
    .delete('/accounts/:id', (c) => {
      const id = c.req.param('id')
      const at = now().toISOString()
      const unclear = countUnclearInLife(db, id, at)
      const live = countLiveOrders(db, id, at) + unclear
      const wayOut = unclear === 0 ? `cancel ${live === 1 ? 'it' : 'them'} first` : `cancel or settle ${live === 1 ? 'it' : 'them'} first, or wait until ${live === 1 ? 'it ends' : 'they end'}`
      if (live > 0) return c.json({ error: `${String(live)} order${live === 1 ? '' : 's'} sent from a plan may still be live in MetaTrader — ${wayOut}`, live_orders: live }, 409)
      const removed = deleteAccount(db, mediaRoot, id)
      return removed === null ? c.json({ error: 'not found' } as const, 404) : c.json(removed)
    })
    /** The true child counts, so a delete confirmation can state them (SPEC.md §5). */
    .get('/accounts/:id/counts', (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(countAccountChildren(db, id))
    })
    /**
     * The month page: a tab per day with its card count, its closed trades and its net (D-573), plus the account
     * balance and its header figures (D-558) — and the prop challenge's progress, when he has set a phase (D-677).
     */
    .get('/accounts/:id/months/:month', (c) => {
      const account = getAccount(db, c.req.param('id'))
      if (account === null) return c.json({ error: 'not found' } as const, 404)

      const month = c.req.param('month')
      const marks = monthDayTally(listBalanceAffectingCards(db, account.id), month)
      const days = countCardsByDayInMonth(db, account.id, month).map((entry) => ({
        ...entry,
        closed_n: marks.get(entry.day)?.closed_n ?? 0,
        net_minor: marks.get(entry.day)?.net_minor ?? null,
      }))
      const balance_minor = accountBalanceMinor(db, account)
      return c.json({ month, days, balance_minor, performance: accountPerformanceOf(db, account), challenge: challengeFor(db, account, balance_minor) })
    })
    .post('/accounts/:id/archive', (c) => {
      const account = setAccountArchived(db, c.req.param('id'), nowIsoWithOffset(now()))
      return account === null ? c.json({ error: 'not found' } as const, 404) : c.json(account)
    })
    .post('/accounts/:id/unarchive', (c) => {
      const account = setAccountArchived(db, c.req.param('id'), null)
      return account === null ? c.json({ error: 'not found' } as const, 404) : c.json(account)
    })
}
