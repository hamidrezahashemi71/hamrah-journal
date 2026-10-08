import { Hono } from 'hono'

import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { countAccountChildren, getAccount, setAccountArchived } from '../repository/accounts.ts'

/**
 * **An account's counts, and archiving it** (UX-1 item 4, migration 0016, D-366), mounted at `/api` by `app.ts` — its
 * own file for D-215's reason, `app.ts` being at its ceiling; the counts route moved here with the archive.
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
    .post('/accounts/:id/archive', (c) => {
      const account = setAccountArchived(db, c.req.param('id'), nowIsoWithOffset(now()))
      return account === null ? c.json({ error: 'not found' } as const, 404) : c.json(account)
    })
    .post('/accounts/:id/unarchive', (c) => {
      const account = setAccountArchived(db, c.req.param('id'), null)
      return account === null ? c.json({ error: 'not found' } as const, 404) : c.json(account)
    })
}
