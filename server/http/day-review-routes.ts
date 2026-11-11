import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { parseEveningDraft, type EveningDraft } from '../../shared/ai/evening.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { UNKNOWN_NEWS_DAY } from '../../shared/news/news-days.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { SimDayResult } from '../../shared/sim/result.ts'
import {
  DayReviewAnswersSchema, ExportRangeSchema, OpenFolderSchema,
  type CarryOver, type DayReviewAnswers, type DayReview, type DayReviewPreview, type DayReviewSnapshot, type DayReviewView, type DayReviewWritten,
} from '../../shared/schemas/day-review.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { openExportFolder, type FolderOpener } from '../export/open-folder.ts'
import { draftView } from '../domain/ai/draft-view.ts'
import { draftFlags } from '../domain/day-review/draft-flags.ts'
import { dayFacts, factsDiffer } from '../domain/day-review/facts.ts'
import { dayEnded, reviewGate, type ReviewGate } from '../domain/day-review/gate.ts'
import { getAccount, listAccounts } from '../repository/accounts.ts'
import { latestEveningDraft, listEveningDrafts } from '../repository/ai-threads.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { listCardsByDay } from '../repository/cards.ts'
import {
  addSnapshot, carryOverFor, createDayReview, getDayReview, listSnapshots, markTomorrowSeen, previousDayReview, saveAnswers,
} from '../repository/day-reviews.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { exportDays } from './day-export.ts'
import { readDayReviewInput } from './day-review-input.ts'
import { newsDayOf } from './news-day-routes.ts'
import { readBalances } from './reconciliation.ts'

export interface DayReviewDeps {
  readonly source: TerminalSource
  readonly db: Db
  readonly now: () => Date
  readonly newId: () => string
  /** The commit this process loaded (`/api/health`'s), stamped on every snapshot it takes; null when unread. */
  readonly commit: string | null
  readonly mediaRoot: string
  /** Where the AI packages are written (D-542). Null: no export is made — what a test that names no folder gets. */
  readonly exportRoot: string | null
  /** «باز کردن پوشه»'s Explorer (D-544): `folderOpenerFor(env)` in `review-mount.ts`; a test passes its own. */
  readonly openFolder: FolderOpener
  /** The recorder's calendar, for the day's «روز خبر» (WRAP-2); a test that names none gets every day's news unknown. */
  readonly calendar?: CalendarSource | undefined
  /** His journal or the simulator's: the exports' `mode` (SIM-D3). WORK when absent. */
  readonly mode?: JournalInstance | undefined
  /** The simulator's slippage, for the exports (SIM-F6, D-749); absent in his journal. */
  readonly slippagePoints?: ((day: string) => number | null) | undefined
}

/**
 * **The daily review's routes** (DAY-REVIEW-1, migration 0031, D-541). Mounted by the start (`start/journal.ts`) beside the terminal's, and
 * not inside `createApp`, because the preview and the two writes reach MetaTrader for the reconciliation (D-241;
 * `terminal-isolation.test.ts`).
 *
 * - `GET  …/days/:day`            what is stored, and whether the day has changed since — no MetaTrader read
 * - `GET  …/days/:day/sim-result` the simulator's session result: the facts, no gate — the SIM journal's only (D-757)
 * - `GET  …/days/:day/preview`    the gate, and the computed facts when it is open — **writes nothing**
 * - `POST …/days/:day`            he saves: the gate is judged again here, then the review and its first snapshot
 * - `PUT  …/days/:day/answers`    his answers, changed afterwards — the snapshots are not touched
 * - `POST …/days/:day/snapshots`  the facts taken again after a later edit — same gate; the older snapshot is kept
 * - `GET  …/carry-over`           «یک کار برای فردا», for the day he has opened; `POST /reviews/:id/seen` is the once
 * - `POST …/export`               the AI package of a day or a range (D-542) — also written after each of the two writes
 * - `POST …/open-folder`          that package's folder opened in Explorer (D-544) — the server's own path, never the page's
 *
 * A refused gate is a 409 carrying the reason, never a 500 and never a silent nothing.
 */
export function dayReviewRoutes({ source, db, now, newId, commit, mediaRoot, exportRoot, openFolder, calendar, mode, slippagePoints }: DayReviewDeps) {
  const stamp = (): string => nowIsoWithOffset(now())
  const notFound = { error: 'not found' } as const
  const where = zValidator('param', z.strictObject({ id: IdSchema, day: LocalDaySchema }))

  /** The broker offset the journal has measured for this account's login, or null: unbound, or never measured. */
  const offsetOf = (account: Account): number | null => {
    const login = account.mt5_account_number
    return login === null ? null : (clockBasis(listOffsetsFor(db, account.id, login), null)?.storedFrom?.offset_minutes ?? null)
  }
  const gateOf = async (account: Account, day: string, signal: AbortSignal): Promise<ReviewGate> =>
    reviewGate(day, now(), offsetOf(account), await readBalances(source, db, account, signal))
  const factsOf = (accountId: string, day: string) => {
    const account = getAccount(db, accountId)
    return dayFacts(readDayReviewInput(db, accountId, day, account === null ? UNKNOWN_NEWS_DAY : newsDayOf(db, calendar, account, day)))
  }
  /** The day's newest evening draft (AI-1C, D-827), and when it was written; null when none was kept. */
  const draftOf = (accountId: string, day: string): { readonly draft: EveningDraft; readonly madeAt: string } | null => {
    const message = latestEveningDraft(db, accountId, day)
    const draft = message === null ? null : parseEveningDraft(message.body)
    return message === null || draft === null ? null : { draft, madeAt: message.created_at }
  }
  /** Which answers are a kept draft's, unedited — any of the day's, not only the newest (M2) — judged here, from the draft the journal keeps, never from the page (D-828). */
  const flagsOf = (accountId: string, day: string, answers: DayReviewAnswers) => draftFlags(answers, listEveningDrafts(db, accountId, day).flatMap((message) => parseEveningDraft(message.body) ?? []))

  /** The review as it now stands, with its day's AI package written again. A failed export is said beside it, never thrown. */
  const written = (account: Account, day: string): DayReviewWritten => ({ ...stored(account, day), export: exportDays({ db, mediaRoot, exportRoot, newId, calendar, mode, slippagePoints, today: () => localDay(now()) }, account, day, day) })

  const snapshotNow = (review: DayReview, gate: Extract<ReviewGate, { offered: true }>): DayReviewSnapshot => ({
    id: newId(), review_id: review.id, taken_at: stamp(), app_commit: commit,
    journal_minor: gate.reconciled.journal_minor, mt5_minor: gate.reconciled.mt5_minor, facts: factsOf(review.account_id, review.day),
  })

  /** A day's review as the day shows it. `changed_after_review` compares the frozen facts with the facts as they are now. */
  const stored = (account: Account, day: string): DayReviewView => {
    const review = getDayReview(db, account.id, day)
    const snapshots = review === null ? [] : listSnapshots(db, review.id)
    const snapshot = snapshots.at(-1) ?? null
    const previous = previousDayReview(db, account.id, day)
    const kept = draftOf(account.id, day)
    return {
      review,
      snapshot,
      snapshots_n: snapshots.length,
      changed_after_review: snapshot !== null && factsDiffer(snapshot.facts, factsOf(account.id, day)),
      /** Whether the broker's day of this date is over, by the journal's own measurement of its clock; null: not known. */
      ended: dayEnded(day, now(), offsetOf(account)),
      /** What the review before this one set for "tomorrow" — read beside this one, to answer "did I do it?". */
      previous_tomorrow: previous === null || previous.tomorrow === '' ? null : { day: previous.day, text: previous.tomorrow },
      draft: kept === null ? null : draftView(kept.draft, kept.madeAt, listCardsByDay(db, account.id, day)),
    }
  }

  return new Hono()
    .get('/accounts/:id/days/:day', where, (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      return account === null ? c.json(notFound, 404) : c.json(stored(account, day))
    })

    // The simulator's session result (SIM-3, D-757): the facts with no gate — a read that writes nothing, of a day whose
    // reconciliation against a replay proves nothing. The SIM journal's alone: his journal answers it 404.
    .get('/accounts/:id/days/:day/sim-result', where, (c) => {
      const { id, day } = c.req.valid('param')
      const account = mode === 'SIM' ? getAccount(db, id) : null
      if (account === null) return c.json(notFound, 404)
      const result: SimDayResult = { mode: 'SIM', currency: account.currency, facts: factsOf(id, day) }
      return c.json(result)
    })

    .get('/accounts/:id/days/:day/preview', where, async (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json(notFound, 404)
      const gate = await gateOf(account, day, c.req.raw.signal)
      const preview: DayReviewPreview = gate.offered ? { offered: true, facts: factsOf(id, day) } : { offered: false, refusal: gate.refusal }
      return c.json(preview)
    })

    .post('/accounts/:id/days/:day', where, zValidator('json', DayReviewAnswersSchema), async (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json(notFound, 404)
      // One review per day: said here, as a sentence, before MetaTrader is read at all.
      if (getDayReview(db, id, day) !== null) return c.json({ error: `${day} already has a review` }, 409)
      const gate = await gateOf(account, day, c.req.raw.signal)
      if (!gate.offered) return c.json({ refusal: gate.refusal }, 409)

      const at = stamp()
      const answers = c.req.valid('json')
      const review: DayReview = { id: newId(), account_id: id, day, ...answers, ...flagsOf(id, day, answers), tomorrow_seen_at: null, created_at: at, updated_at: at }
      createDayReview(db, review, snapshotNow(review, gate))
      return c.json(written(account, day), 201)
    })

    .put('/accounts/:id/days/:day/answers', where, zValidator('json', DayReviewAnswersSchema), (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      const answers = c.req.valid('json')
      if (account === null || saveAnswers(db, id, day, answers, flagsOf(id, day, answers), stamp()) === null) return c.json(notFound, 404)
      return c.json(stored(account, day))
    })

    .post('/accounts/:id/days/:day/snapshots', where, async (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      const review = account === null ? null : getDayReview(db, id, day)
      if (account === null || review === null) return c.json(notFound, 404)
      const gate = await gateOf(account, day, c.req.raw.signal)
      if (!gate.offered) return c.json({ refusal: gate.refusal }, 409)
      addSnapshot(db, snapshotNow(review, gate))
      return c.json(written(account, day), 201)
    })

    .post('/accounts/:id/export', zValidator('json', ExportRangeSchema), (c) => {
      const account = getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      const { from, to } = c.req.valid('json')
      return c.json(exportDays({ db, mediaRoot, exportRoot, newId, calendar, mode, slippagePoints, today: () => localDay(now()) }, account, from, to))
    })

    .post('/accounts/:id/open-folder', zValidator('json', OpenFolderSchema), (c) => {
      const account = getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      return c.json(openExportFolder({ exportRoot, open: openFolder }, account, listAccounts(db), c.req.valid('json').day))
    })

    .get('/accounts/:id/carry-over', zValidator('query', z.strictObject({ day: LocalDaySchema })), (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json(notFound, 404)
      const review = carryOverFor(db, id, c.req.valid('query').day)
      const carry_over: CarryOver | null = review === null ? null : { review_id: review.id, day: review.day, text: review.tomorrow }
      return c.json({ carry_over })
    })

    .post('/reviews/:id/seen', (c) => c.json({ seen: markTomorrowSeen(db, c.req.param('id'), stamp()) }))
}

export const DAY_REVIEW_PATH = '/api/day-review'

/** How the start mounts it (`start/journal.ts`); the integration test mounts it the same way. */
export function mountDayReview(app: Hono, deps: DayReviewDeps): void {
  app.route(DAY_REVIEW_PATH, dayReviewRoutes(deps))
}

export type DayReviewAppType = ReturnType<typeof dayReviewRoutes>
