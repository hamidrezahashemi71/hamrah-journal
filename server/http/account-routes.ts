import { Hono } from 'hono'

import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { countAccountChildren, getAccount, setAccountArchived } from '../repository/accounts.ts'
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
export function accountRoutes({ db, now }: { db: Db; now: () => Date }) {
  return new Hono()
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
