import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { CreateAccountInputSchema, UpdateAccountInputSchema } from '../../shared/schemas/account.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { DailyBackup } from '../backup/daily.ts'
import type { BuildIdentity } from '../build-id.ts'
import type { Db } from '../db/connection.ts'
import { currentBalance, dayLoss, runningBalance } from '../domain/balance.ts'
import * as accounts from '../repository/accounts.ts'
import { dayAttachments, dayWatchOf } from './day-attachments.ts'
import { openingBalanceCards } from '../../shared/reconcile/opening-balance-cards.ts'
import * as cards from '../repository/cards.ts'
import * as instruments from '../repository/instruments.ts'
import { listAccountsWithBalance } from './account-balance.ts'
import { backupRoutes } from './backups.ts'
import { cardImageRoutes } from './card-image-routes.ts'
import { cardRevisionRoutes } from './card-revision-routes.ts'
import { searchRoutes } from './search-routes.ts'
import { attachRoutes } from './attach-routes.ts'
import { feedMoveRoutes } from './feed-move-routes.ts'
import { cardWriteRoutes } from './card-write-routes.ts'
import { PLAN_CHART_PATH, planChartRoutes } from './plan-chart-routes.ts'
import { createPlanChartStore, type PlanChartStore } from '../plan-chart/settings-store.ts'
import { clockNoticeRoutes } from './clock-notice.ts'
import { accountRoutes } from './account-routes.ts'
import { deletedCardRoutes } from './deleted-cards.ts'
import { planDuplicateRoutes } from './plan-duplicate-routes.ts'
import { planRoutes } from './plans.ts'
import { reminderRoutes } from './reminder-routes.ts'
import { waitTaskRoutes } from './wait-task-routes.ts'
import { lessonRoutes } from './lesson-routes.ts'
import { settingsRoutes } from './settings-routes.ts'
import { playBulkRoutes } from './play-bulk-routes.ts'
import { playRoutes } from './play-routes.ts'
import { afterResultRoutes } from './after-result-routes.ts'
import { typedRiskRoutes } from './typed-risk-routes.ts'
import { riskFrameRoutes } from './risk-frame-routes.ts'
import { tagRoutes } from './tag-routes.ts'
import { tradeContextRoutes } from './trade-context-routes.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import { accountTypeAllowed } from './account-type-allowed.ts'
import { healthRoutes } from './health.ts'
import { faultLine, toErrorResponse } from './error-response.ts'
import { serveMediaFile } from './images.ts'
import { localRequestGuard } from './local-request.ts'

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
  /**
   * The automatic daily backup (14d, D-212). A start always passes one (`start/journal.ts`); absent, no write takes a
   * backup — which is what every test written before 14d assumes about the backups folder.
   */
  dailyBackup?: DailyBackup
  /**
   * The commit this process's source was at when it started, and the served client's `build.json`
   * (`server/build-id.ts`, D-308). Reported by `/api/health`; absent, both are null.
   */
  identity?: BuildIdentity
  instance?: JournalInstance // his journal or the simulator's (D-734): `/api/health`, the account types allowed; WORK when absent
  /**
   * «پلن تازه روی چارت نشان داده شود» (UX-11 item 28, D-1051) — `composeJournal` makes the one store and gives the same to
   * the day sync's routes; absent (a test's app), one on `dataRoot`.
   */
  planChart?: PlanChartStore
}

/** A request that can change the journal. */
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

const notFound = { error: 'not found' } as const

export function createApp({
  db,
  mediaRoot,
  dataRoot,
  backupsRoot,
  now = () => new Date(),
  newId = () => crypto.randomUUID(),
  dailyBackup,
  identity = { root: null, commit: null, build: null },
  instance = 'WORK',
  planChart = createPlanChartStore(dataRoot),
}: AppDeps) {
  const stamp = (): string => nowIsoWithOffset(now())
  const newPlanOnChart = (): boolean => planChart.read().new_plan_on_chart
  const typeAllowed = accountTypeAllowed(instance) // SIM only in a SIM journal, and only SIM there (SIM-D2, D-737)

  return new Hono()
    .onError((error, c) => {
      const { status, body } = toErrorResponse(error)
      if (status === 500) console.error(faultLine(c.req.method, c.req.path, error)) // B3: a 500 leaves its trace (D-981)
      return c.json(body, status)
    })

    /**
     * **Before every route: this machine's name, and his own page** (SEC-1, D-1059) — first, so nothing registered
     * after it, here or by a mount, is answered to a rebound `Host` or another site's page, and a refused write never
     * reaches the backup below. `server/start/routes.integration.test.ts` holds it first (C16).
     */
    .use('*', localRequestGuard)

    /**
     * **The first successful write of the day takes a backup** (D-212). Every write goes through this
     * app, so this is the one place that sees them all. It runs after the handler — the row is
     * committed — only when the write succeeded, never for `/api/backups` (see `backups.ts`), and on the
     * next turn of the loop, so the save never waits on the copy. `afterWrite` never throws.
     */
    .use('*', async (c, next) => {
      await next()
      const succeeded = c.error === undefined && c.res.status < 400
      if (dailyBackup && succeeded && WRITE_METHODS.has(c.req.method) && !c.req.path.startsWith('/api/backups')) {
        setImmediate(() => { dailyBackup.afterWrite() }) // after the response is on its way (D-212)
      }
    })

    // Which journal, and which code, is answering (`health.ts`, D-070, D-308).
    .route('/api/health', healthRoutes({ dataRoot, mediaRoot, backupsRoot, identity, instance }))

    /**
     * The instruments a position can be taken in ON THIS ACCOUNT (0027): a definition is the account's own. Read-only
     * here; one is written once, from the account's own terminal (`instrument-define.ts`).
     *
     * The risk form needs `price_scale` to turn `4394.12` into an integer at all, and
     * `value_per_unit_minor`, `lot_step` and `min_lot` to size the position — so this is the one
     * piece of the table the calculator cannot work without.
     */
    .get('/api/accounts/:id/instruments', (c) => c.json(instruments.listInstruments(db, c.req.param('id'))))
    .route('/api', riskFrameRoutes({ db })) // his risk frame per symbol, typed on Settings (RISK-FRAME-1, D-1207)

    .get('/api/accounts', (c) => c.json(listAccountsWithBalance(db)))

    .post('/api/accounts', zValidator('json', CreateAccountInputSchema), typeAllowed, (c) => {
      const input = c.req.valid('json')
      const at = stamp()
      const account = accounts.createAccount(db, {
        ...input,
        id: newId(),
        // A new account is on the list; only the archive route puts one away (0016, D-366).
        archived_at: null,
        created_at: at,
        updated_at: at,
      })
      return c.json(account, 201)
    })

    /** With its `#balance` cards before the first trade (23B-5, D-361): what an edit of the initial balance warns about. */
    .get('/api/accounts/:id', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      return c.json({ ...account, opening_balance_cards: openingBalanceCards(cards.listBalanceAffectingCards(db, account.id)) })
    })

    .patch('/api/accounts/:id', zValidator('json', UpdateAccountInputSchema), typeAllowed, (c) => {
      const updated = accounts.updateAccount(db, c.req.param('id'), c.req.valid('json'), stamp())
      return updated === null ? c.json(notFound, 404) : c.json(updated)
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

      const dayCards = cards.listCardsByDay(db, account.id, day)

      return c.json({
        day,
        cards: dayCards,
        ...dayAttachments(db, account.id, dayCards), watch: dayWatchOf(db, account.id, day, localDay(now())), // images, closures, settling cards — one query each; WATCH-1's line
        balances,
        balance_minor: currentBalance(account.initial_balance_minor, results),
        ...dayLoss(account.initial_balance_minor, results, day), // the daily loss limit's two figures (D-205)
      })
    })

    /** Writing a card — and a #note's reminder with it, in one transaction — `card-write-routes.ts` (FIELD-1C); drawing one under another (LIVE-1); moving one in its day's list (FEED-MOVE-1). */
    .route('/api', cardWriteRoutes({ db, now, newId, newPlanOnChart })).route('/api', attachRoutes({ db, now })).route('/api', feedMoveRoutes({ db }))
    .route('/api', planDuplicateRoutes({ db, mediaRoot, now, newId, newPlanOnChart })) // «تکثیر» (PLAN-DUP-1, D-1116)
    .route(PLAN_CHART_PATH, planChartRoutes(planChart))
    /** Deleting a card (and its counts), restoring it, and a day's deleted cards — `deleted-cards.ts` (14e, D-218). */
    .route('/api', deletedCardRoutes({ db, now, newId, mediaRoot, backupsRoot }))
    /** The one-time notice that the broker's clock moved — `clock-notice.ts` (23B-4). */
    .route('/api', clockNoticeRoutes({ db, now }))
    /** The open plans, and "I withdrew this plan" with its undo — `plans.ts` (23B-5, D-359). */
    .route('/api', planRoutes({ db, now, newId }))
    /** An account's counts and its month, archiving it and putting it back — `account-routes.ts` (UX-1 item 4, D-366). */
    .route('/api', accountRoutes({ db, now, mediaRoot }))
    .route('/api', settingsRoutes({ db, now, newId })) // the Settings page's two lists, setups and AI sources (SET-1, 0029)
    .route('/api', playRoutes({ db, now })).route('/api', playBulkRoutes({ db, now, newId, simulated: instance === 'SIM' })) // a trade's play, settled after the fact (PLAY-1A, D-993); the play of many cards in one action, and its undo (SETUP-BULK-1, D-1189)
    .route('/api', afterResultRoutes({ db, now })) // the questions after a result: today's pending, «طبق پلن؟» into the blank, the trigger once (HOUG-1, D-1024)
    .route('/api', typedRiskRoutes({ db, now })) // a closed trade's risk typed afterwards, and its undo — «تکمیل داده‌ها» (PLAYS-1C, D-1002)
    .route('/api', reminderRoutes({ db, now, newId })).route('/api', waitTaskRoutes({ db, now, newId })).route('/api', lessonRoutes({ db, now, newId })) // reminders (FIELD-1C, D-587); «فهرست انتظار» (WAIT-1, D-785); «درس‌ها» (MENTOR-1A, D-917)
    .route('/api', tagRoutes({ db, now, newId })).route('/api', tradeContextRoutes({ db, now })) // tags and ★ (D-593, D-594), a trade's five answers (SMB7-B) — no card edit
    /** A card's images — attach, reorder, remove — each joining its save's revision — `card-image-routes.ts` (D-604). */
    .route('/api', cardImageRoutes({ db, now, newId, mediaRoot }))
    .route('/api', cardRevisionRoutes({ db })) // a card's edit history, read when opened (FIELD-1E, D-606)
    .route('/api', searchRoutes({ db, now, cut: instance === 'SIM' ? 'played-instant' : 'none' })) // one search, read-only (SEARCH-1, D-1175)
    /** Backup and restore (SPEC.md §2) — `backups.ts`, mounted here (D-215). */
    .route('/api/backups', backupRoutes({ db, mediaRoot, dataRoot, backupsRoot, now, dailyBackup, instance }))

    /**
     * The stored files themselves. A second proxy prefix in dev — see D-039 and the guard test
     * in `client/app/dev-server.test.ts`, which is what stops a client source directory from
     * ever shadowing it.
     */
    .get('/media/*', (c) => serveMediaFile(mediaRoot, c.req.path.slice('/media/'.length)))
}

/** What the typed client is built from (D-007). */
export type AppType = ReturnType<typeof createApp>
