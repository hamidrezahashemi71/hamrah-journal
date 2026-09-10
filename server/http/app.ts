import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { ZodError } from 'zod'

import {
  CreateAccountInputSchema,
  UpdateAccountInputSchema,
} from '../../shared/schemas/account.ts'
import { CreateCardInputSchema, UpdateCardInputSchema } from '../../shared/schemas/card.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { currentBalance, runningBalance } from '../domain/balance.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import * as accounts from '../repository/accounts.ts'
import * as cardImages from '../repository/card-images.ts'
import * as cards from '../repository/cards.ts'

/**
 * The HTTP surface. Routes translate a request into a repository call and back — they hold no
 * rules and write no SQL. Anything that looks like a decision belongs in `server/domain/`.
 *
 * **This is where ids and the clock enter the system.** The repositories take them as arguments
 * (D-017) precisely so that there is exactly one place, here at the edge, where a card learns
 * what time it is. `now` and `newId` are injectable so the tests are deterministic.
 */
export interface AppDeps {
  db: Db
  mediaRoot: string
  now?: () => Date
  newId?: () => string
}

const notFound = { error: 'not found' } as const

/**
 * Turn a rejected write into a 400 rather than a 500.
 *
 * Two layers below here refuse bad data on purpose: `CardSchema` applies the kind-conditional
 * rules to the assembled row, and the DB `CHECK`/`FOREIGN KEY` constraints refuse it again. Both
 * throw. Without this, a person typing a profit onto a Note would see a server error — the app
 * looking broken when in fact it worked exactly as designed. Anything we do not recognise is a
 * real fault and keeps its 500.
 */
function toErrorResponse(error: Error): { status: 400 | 500; body: { error: string } } {
  if (error instanceof ZodError) {
    const issue = error.issues[0]
    const where = issue?.path.join('.')
    return {
      status: 400,
      body: { error: where ? `${where}: ${issue?.message ?? 'invalid'}` : 'invalid request' },
    }
  }

  const code: unknown = (error as { code?: unknown }).code
  if (typeof code === 'string' && code.startsWith('SQLITE_CONSTRAINT')) {
    return { status: 400, body: { error: error.message } }
  }

  return { status: 500, body: { error: 'internal error' } }
}

export function createApp({ db, mediaRoot, now = () => new Date(), newId = () => crypto.randomUUID() }: AppDeps) {
  const stamp = (): string => nowIsoWithOffset(now())

  return new Hono()
    .onError((error, c) => {
      const { status, body } = toErrorResponse(error)
      return c.json(body, status)
    })

    .get('/api/accounts', (c) => c.json(accounts.listAccounts(db)))

    .post('/api/accounts', zValidator('json', CreateAccountInputSchema), (c) => {
      const input = c.req.valid('json')
      const at = stamp()
      const account = accounts.createAccount(db, {
        ...input,
        id: newId(),
        created_at: at,
        updated_at: at,
      })
      return c.json(account, 201)
    })

    .get('/api/accounts/:id', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      return account === null ? c.json(notFound, 404) : c.json(account)
    })

    .patch('/api/accounts/:id', zValidator('json', UpdateAccountInputSchema), (c) => {
      const updated = accounts.updateAccount(db, c.req.param('id'), c.req.valid('json'), stamp())
      return updated === null ? c.json(notFound, 404) : c.json(updated)
    })

    .delete('/api/accounts/:id', (c) => {
      const removed = accounts.deleteAccount(db, mediaRoot, c.req.param('id'))
      return removed === null ? c.json(notFound, 404) : c.json(removed)
    })

    /** The true child counts, so a delete confirmation can state them (SPEC.md §5). */
    .get('/api/accounts/:id/counts', (c) => {
      const id = c.req.param('id')
      if (accounts.getAccount(db, id) === null) return c.json(notFound, 404)
      return c.json(accounts.countAccountChildren(db, id))
    })

    /** The month page: a tab per day with its card count, plus the account balance. */
    .get('/api/accounts/:id/months/:month', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)

      const month = c.req.param('month')
      return c.json({
        month,
        days: cards.countCardsByDayInMonth(db, account.id, month),
        balance_minor: currentBalance(
          account.initial_balance_minor,
          cards.listResultCards(db, account.id),
        ),
      })
    })

    /**
     * A day: its cards, and the running balance after each RESULT card.
     *
     * The running balance is computed over ALL of the account's results, not just this day's —
     * the balance after a card depends on everything before it, not on where the day starts.
     */
    .get('/api/accounts/:id/days/:day', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)

      const day = c.req.param('day')
      const results = cards.listResultCards(db, account.id)
      const balances: Record<string, number> = {}
      for (const point of runningBalance(account.initial_balance_minor, results)) {
        balances[point.id] = point.balance_after_minor
      }

      return c.json({
        day,
        cards: cards.listCardsByDay(db, account.id, day),
        balances,
        balance_minor: currentBalance(account.initial_balance_minor, results),
      })
    })

    .post('/api/cards', zValidator('json', CreateCardInputSchema), (c) => {
      const input = c.req.valid('json')
      const at = stamp()
      const day = input.day ?? localDay(now())

      const card = cards.createCard(db, {
        account_id: input.account_id,
        kind: input.kind,
        day,
        occurred_at: input.occurred_at ?? at,
        timeframe: input.timeframe ?? null,
        body: input.body ?? '',
        profit_minor: input.profit_minor ?? null,
        loss_minor: input.loss_minor ?? null,
        sort_index: nextSortIndex(cards.getMaxSortIndex(db, input.account_id, day)),
        id: newId(),
        created_at: at,
        updated_at: at,
      })
      return c.json(card, 201)
    })

    /**
     * Patch a card. Moving one to another day re-positions it at the END of that day
     * (SPEC.md §5) — otherwise it would keep the index it held in its old day and collide with
     * whatever already sits there.
     */
    .patch('/api/cards/:id', zValidator('json', UpdateCardInputSchema), (c) => {
      const id = c.req.param('id')
      const patch = c.req.valid('json')

      const current = cards.getCard(db, id)
      if (current === null) return c.json(notFound, 404)

      const movedTo = patch.day !== undefined && patch.day !== current.day ? patch.day : null
      const withPosition: cards.CardUpdate =
        movedTo === null
          ? patch
          : {
              ...patch,
              sort_index: nextSortIndex(cards.getMaxSortIndex(db, current.account_id, movedTo)),
            }

      const updated = cards.updateCard(db, id, withPosition, stamp())
      return updated === null ? c.json(notFound, 404) : c.json(updated)
    })

    /**
     * The true child counts for a card, so its delete confirmation can state them (SPEC.md §5),
     * exactly as `/api/accounts/:id/counts` does one level up.
     *
     * Every card answers `{ images: 0 }` until day 8 makes images creatable. It is a real query
     * regardless: a hardcoded zero here would be a sentence that quietly goes wrong the day
     * images arrive, and nothing would fail to say so.
     */
    .get('/api/cards/:id/counts', (c) => {
      const id = c.req.param('id')
      if (cards.getCard(db, id) === null) return c.json(notFound, 404)
      return c.json({ images: cardImages.countImagesByCard(db, id) })
    })

    .delete('/api/cards/:id', (c) => {
      const images = cards.deleteCard(db, mediaRoot, c.req.param('id'))
      return images === null ? c.json(notFound, 404) : c.json({ images })
    })
}

/** What the typed client is built from (D-007). */
export type AppType = ReturnType<typeof createApp>
