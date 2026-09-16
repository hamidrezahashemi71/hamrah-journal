import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { ZodError } from 'zod'

import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import {
  CreateAccountInputSchema,
  UpdateAccountInputSchema,
} from '../../shared/schemas/account.ts'
import { CreateCardInputSchema, UpdateCardInputSchema } from '../../shared/schemas/card.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import { takeBackup } from '../backup/export.ts'
import { BackupRefused } from '../backup/refusal.ts'
import { previewRestore, restoreNewestBackup } from '../backup/restore.ts'
import type { Db } from '../db/connection.ts'
import { currentBalance, dayLoss, runningBalance } from '../domain/balance.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import { deleteMediaFiles, mediaRelativePath, writeMediaFile } from '../media/storage.ts'
import * as accounts from '../repository/accounts.ts'
import * as cardImages from '../repository/card-images.ts'
import * as cards from '../repository/cards.ts'
import * as instruments from '../repository/instruments.ts'
import {
  ImageOrderSchema,
  RequestRefused,
  readUpload,
  serveMediaFile,
  type FormEntry,
  type Upload,
} from './images.ts'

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
  /** The resolved data root — reported by `/api/health`, which is why it is a dependency. */
  dataRoot: string
  backupsRoot: string
  now?: () => Date
  newId?: () => string
}

const notFound = { error: 'not found' } as const

/**
 * Turn a rejected write into a 400 rather than a 500.
 *
 * Three layers below here refuse bad data on purpose: `CardSchema` applies the kind-conditional
 * rules to the assembled row, the DB `CHECK`/`FOREIGN KEY` constraints refuse it again, and an
 * upload that is too big or not an image type we store is turned away at the edge. All of them
 * throw. Without this, a person typing a profit onto a Note would see a server error — the app
 * looking broken when in fact it worked exactly as designed. Anything we do not recognise is a
 * real fault and keeps its 500.
 */
function toErrorResponse(error: Error): { status: 400 | 500; body: { error: string } } {
  // Already phrased for a person, and already the answer to "why was that refused?".
  //
  // `BackupRefused` is the same thing thrown from a layer that may not import this one
  // (ARCHITECTURE.md §1) — a damaged backup, a missing screenshot, nothing to restore. It is
  // listed here rather than being wrapped at the route so that a genuine fault during a restore,
  // a full disk say, keeps its 500 instead of being dressed up as the user's mistake (D-025).
  //
  // `CardLinkRefused` likewise: a trade recorded from a note, or from another account's plan, is
  // refused by the repository (D-091) in a sentence that says which rule it broke.
  if (
    error instanceof RequestRefused ||
    error instanceof BackupRefused ||
    error instanceof cards.CardLinkRefused
  ) {
    return { status: 400, body: { error: error.message } }
  }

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

export function createApp({
  db,
  mediaRoot,
  dataRoot,
  backupsRoot,
  now = () => new Date(),
  newId = () => crypto.randomUUID(),
}: AppDeps) {
  const stamp = (): string => nowIsoWithOffset(now())

  return new Hono()
    .onError((error, c) => {
      const { status, body } = toErrorResponse(error)
      return c.json(body, status)
    })

    /**
     * **Say which journal you are.**
     *
     * This exists to close a defect class that has now cost this project four separate bugs —
     * D-039, D-053, D-060, D-070 — with one shared root: *the harness's assumption about what it
     * was talking to was never itself verified.* D-070 is the sharpest. A stale
     * `node --watch server/main.ts` from an earlier session held the API port, pointed at the
     * **real** `data/`; the e2e run's own server could not bind and died quietly, Vite's proxy
     * forwarded every write to the old one, and 71 test accounts went into the actual journal —
     * while every single spec passed, because a perfectly good server was answering. It was just
     * the wrong one.
     *
     * Nothing in the suite could have caught that, because nothing in the suite ever asked. So
     * the e2e run now asks, once, before the first spec: is the data root the one I expect? That
     * is a few lines and it would have caught D-070 on run one.
     *
     * These are **resolved** paths, not configured ones — the answer to "where are you actually
     * writing", not "what were you told". `pid` is here for the same reason: when two servers are
     * in play, the port cannot tell them apart (they both want the same one) but the pid can.
     */
    .get('/api/health', (c) =>
      c.json({
        data_root: dataRoot,
        media_root: mediaRoot,
        backups_root: backupsRoot,
        pid: process.pid,
      }),
    )

    /**
     * The instruments a position can be taken in. Read-only: editing them is `§15`'s dialog, a
     * separate feature with its own session.
     *
     * The risk form needs `price_scale` to turn `4394.12` into an integer at all, and
     * `value_per_unit_minor`, `lot_step` and `min_lot` to size the position — so this is the one
     * piece of the table the calculator cannot work without.
     */
    .get('/api/instruments', (c) => c.json(instruments.listInstruments(db)))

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
          cards.listBalanceAffectingCards(db, account.id),
        ),
      })
    })

    /**
     * A day: its cards, and the running balance after each card that moves it.
     *
     * The running balance is computed over ALL of the account's balance-affecting cards, not just
     * this day's — the balance after a card depends on everything before it, not on where the day
     * starts. Which kinds those are is the registry's answer, not this route's.
     */
    .get('/api/accounts/:id/days/:day', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)

      const day = c.req.param('day')
      const results = cards.listBalanceAffectingCards(db, account.id)
      const balances: Record<string, number> = {}
      for (const point of runningBalance(account.initial_balance_minor, results)) {
        balances[point.id] = point.balance_after_minor
      }

      // One query for the day's images, not one per card: per card is an N+1 that grows with the day.
      const dayCards = cards.listCardsByDay(db, account.id, day)

      return c.json({
        day,
        cards: dayCards,
        images: cardImages.listImagesByCards(db, dayCards.map((card) => card.id)),
        balances,
        balance_minor: currentBalance(account.initial_balance_minor, results),
        ...dayLoss(account.initial_balance_minor, results, day), // the daily loss limit's two figures (D-205)
      })
    })

    /**
     * The plans no trade has been recorded from yet — derived by a join, never a status column
     * (Part 2 §9). Account-wide rather than per day: a plan written before the open is still open
     * when the day tab moves on.
     */
    .get('/api/accounts/:id/open-plans', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      return c.json(cards.listOpenPlans(db, account.id))
    })

    /**
     * The position columns ride in on the spread rather than being named one by one, which is
     * what keeps a column added in a future migration out of this route entirely: they are
     * already parsed, already defaulted to null by `CardRowSchema`, and this layer holds no rules
     * about them. Only the four the server owns or defaults are written out below.
     */
    .post('/api/cards', zValidator('json', CreateCardInputSchema), (c) => {
      const input = c.req.valid('json')
      const at = stamp()
      const day = input.day ?? localDay(now())

      const card = cards.createCard(db, {
        ...input,
        day,
        occurred_at: input.occurred_at ?? at,
        timeframe: input.timeframe ?? null,
        body: input.body ?? '',
        profit_minor: input.profit_minor ?? null,
        loss_minor: input.loss_minor ?? null,
        balance_at_plan_minor: balanceAtPlan(db, input.kind, input.account_id),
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

    /**
     * Attach an image to a card. The competitive claim of the whole app runs through here
     * (SPEC.md §8) — this is where a `Ctrl+V` screenshot lands.
     *
     * **Files are written before the row, which is the opposite of the delete order and is
     * correct.** On the way in, a row must never point at a file that does not exist yet; on the
     * way out, a file must never outlive nothing — ARCHITECTURE.md §5 states the delete
     * direction, and this is its mirror image, not an exception to it. If the insert is refused
     * the bytes are unlinked before the error leaves this handler, so a rejected upload leaves
     * the disk exactly as it found it.
     *
     * The thumbnail is generated by the browser (D-050) and arrives as a second part. It is
     * optional: an image with no thumbnail still renders, from the original.
     */
    .post('/api/cards/:id/images', async (c) => {
      const cardId = c.req.param('id')
      if (cards.getCard(db, cardId) === null) return c.json(notFound, 404)

      const form = await c.req.formData()
      const original = await readUpload(form.get('file'), 'file')
      const thumb: Upload | null =
        form.get('thumb') === null ? null : await readUpload(form.get('thumb'), 'thumb')

      const at = stamp()
      const id = newId()
      const filePath = mediaRelativePath(id, original.extension, at)
      const thumbPath = thumb === null ? null : mediaRelativePath(`${id}-t`, thumb.extension, at)

      const written: string[] = []
      try {
        writeMediaFile(mediaRoot, filePath, original.bytes)
        written.push(filePath)
        if (thumb !== null && thumbPath !== null) {
          writeMediaFile(mediaRoot, thumbPath, thumb.bytes)
          written.push(thumbPath)
        }

        const image = cardImages.createCardImage(db, {
          id,
          card_id: cardId,
          file_path: filePath,
          thumb_path: thumbPath,
          original_name: readName(form.get('original_name')),
          mime_type: original.mimeType,
          // Measured, never taken from the client: the row records what was actually written.
          byte_size: original.bytes.byteLength,
          width: readDimension(form.get('width')),
          height: readDimension(form.get('height')),
          sort_index: nextSortIndex(cardImages.getMaxImageSortIndex(db, cardId)),
          created_at: at,
        })
        return c.json(image, 201)
      } catch (cause: unknown) {
        deleteMediaFiles(mediaRoot, written)
        throw cause
      }
    })

    /**
     * Reorder a card's images (SPEC.md §2). The list must be exactly that card's images.
     *
     * The repository refuses anything else with a plain `Error` — it is a data-layer invariant
     * and may not know about HTTP. Rephrasing it here as a `RequestRefused` is what turns the
     * stale-list case into a 400 the person can read rather than a 500 that looks like a crash.
     */
    .patch('/api/cards/:id/images/order', zValidator('json', ImageOrderSchema), (c) => {
      const cardId = c.req.param('id')
      if (cards.getCard(db, cardId) === null) return c.json(notFound, 404)

      try {
        return c.json(cardImages.reorderCardImages(db, cardId, c.req.valid('json').ids))
      } catch (cause: unknown) {
        throw new RequestRefused(
          cause instanceof Error ? cause.message : 'that image order could not be applied',
        )
      }
    })

    /** One image: its row, its file, its thumbnail, and the siblings re-indexed (SPEC.md §5). */
    .delete('/api/images/:id', (c) => {
      const removed = cardImages.deleteCardImage(db, mediaRoot, c.req.param('id'))
      return removed ? c.json({ deleted: true }) : c.json(notFound, 404)
    })

    /**
     * Backup and restore (SPEC.md §2).
     *
     * Three routes, no more. There is deliberately **no listing endpoint and no `:id`**: a
     * backup manager is a different feature from a backup, and `scope-warden` cut it. `GET`
     * answers "what would a restore do", which is what the confirmation has to state truthfully
     * (SPEC.md §5, rule 6) — the same pattern as `/api/accounts/:id/counts` (D-048).
     */
    .get('/api/backups', (c) => c.json(previewRestore(db, backupsRoot)))

    .post('/api/backups', (c) => c.json(takeBackup(db, backupsRoot, mediaRoot, now()), 201))

    /**
     * Replace the journal with the newest backup.
     *
     * No try/catch here, deliberately — unlike the image-reorder route above, which rephrases a
     * repository `Error` as a `RequestRefused`. The restore already throws a **typed** refusal
     * (`BackupRefused`) for the cases that are a person's problem rather than the server's: a
     * damaged backup, a missing screenshot, nothing to restore. `toErrorResponse` maps that type
     * to 400 directly.
     *
     * Catching everything here instead would have been the bug: it would dress a genuine fault
     * mid-restore — a full disk, a permissions error — as the user's mistake, and D-025 exists to
     * keep real faults loud.
     */
    .post('/api/backups/restore', (c) =>
      c.json(restoreNewestBackup(db, backupsRoot, mediaRoot, now())),
    )

    /**
     * The stored files themselves. A second proxy prefix in dev — see D-039 and the guard test
     * in `client/app/dev-server.test.ts`, which is what stops a client source directory from
     * ever shadowing it.
     */
    .get('/media/*', (c) => serveMediaFile(mediaRoot, c.req.path.slice('/media/'.length)))
}

/**
 * The account's derived balance, frozen onto a card at the moment it is created — or `null` for a
 * kind that carries no position (`PHASE2_PLAN_CARD_SPEC.md` Part 3 §14).
 *
 * **Whether to compute one is read off the registry**, not decided by a `switch (kind)`: a column
 * belongs to a kind exactly when that kind's payload schema declares it, which is the same rule
 * `CardSchema` applies to the row (D-015). A fifth kind that carries a position gets this with no
 * edit here; one that does not never pays for the query.
 *
 * Why store it at all, when D-003 says the balance is never stored: the two are different things.
 * D-003 forbids caching a value that is a function of *current* state. This freezes an **input**
 * that was current then — the denominator the risk percentage was chosen against. Recomputed
 * against today's balance, a 1% plan made at $10,000 reads 0.83% once the account reaches
 * $12,000: a figure that was never true and that nobody chose.
 *
 * A missing account returns null and lets the foreign key refuse the insert, rather than
 * inventing a second "no such account" path that would have to be kept in step with it.
 */
function balanceAtPlan(db: Db, kind: CardKindId, accountId: string): number | null {
  if (!Object.hasOwn(getCardKind(kind).schema.shape, 'balance_at_plan_minor')) return null

  const account = accounts.getAccount(db, accountId)
  if (account === null) return null

  return currentBalance(
    account.initial_balance_minor,
    cards.listBalanceAffectingCards(db, accountId),
  )
}

/** `original_name` is metadata and stops at the row — it never reaches a path (D-050, §5). */
function readName(value: FormEntry): string | null {
  return typeof value === 'string' && value !== '' ? value.slice(0, 255) : null
}

/**
 * A pixel dimension from the client, or null.
 *
 * These are the two fields the browser is trusted for (D-050), and the reason that is safe is
 * that a wrong value costs a reserved layout box of the wrong shape — never a corrupt row. A
 * value that is not a positive integer is dropped rather than stored, because `CardImageSchema`
 * would refuse it and losing the image over a layout hint would be the worse trade.
 */
function readDimension(value: FormEntry): number | null {
  if (typeof value !== 'string') return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}

/** What the typed client is built from (D-007). */
export type AppType = ReturnType<typeof createApp>
