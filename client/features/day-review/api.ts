import { hc } from 'hono/client'

import type { CarryOver, DayReviewAnswers, DayReviewPreview, DayReviewView, DayReviewWritten, ExportAnswer, OpenFolderAnswer, ReviewRefusal } from '../../../shared/schemas/day-review.ts'
import type { DayReviewAppType } from '../../../server/http/day-review-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged, announced } from '../../app/dayChanged.ts'

/**
 * The daily review's reads and writes (DAY-REVIEW-1, D-541) — on its own sub-app, mounted beside the terminal's,
 * because the preview and the two writes read MetaTrader's balance for the reconciliation (D-241).
 */
const reviews = hc<DayReviewAppType>('/api/day-review')

/** A write the gate refused: the day is not closed, or not reconciled. The reason is shown; nothing was written. */
export class ReviewGateClosed extends Error {
  readonly refusal: ReviewRefusal
  constructor(refusal: ReviewRefusal) {
    super(refusal.reason)
    this.refusal = refusal
  }
}

/** What is stored for the day, and whether the day has changed since — no read of MetaTrader. */
export async function readDayReview(accountId: string, day: string, signal: AbortSignal): Promise<DayReviewView> {
  return unwrap<DayReviewView>(await reviews.accounts[':id'].days[':day'].$get({ param: { id: accountId, day } }, { init: { signal } }))
}

/** The gate, and the computed facts when it is open. Writes nothing. */
export async function previewDayReview(accountId: string, day: string, signal: AbortSignal): Promise<DayReviewPreview> {
  return unwrap<DayReviewPreview>(await reviews.accounts[':id'].days[':day'].preview.$get({ param: { id: accountId, day } }, { init: { signal } }))
}

/** A 409 that carries a refusal is the gate's answer, not a failure: it is thrown as itself so the reason can be shown. */
async function gated(response: Response): Promise<DayReviewWritten> {
  if (response.status === 409) {
    const body = (await response.clone().json()) as { refusal?: ReviewRefusal }
    if (body.refusal !== undefined) throw new ReviewGateClosed(body.refusal)
  }
  return unwrap<DayReviewWritten>(response)
}

export async function saveDayReview(accountId: string, day: string, answers: DayReviewAnswers): Promise<DayReviewWritten> {
  return announced(gated(await reviews.accounts[':id'].days[':day'].$post({ param: { id: accountId, day }, json: answers })))
}

export async function saveReviewAnswers(accountId: string, day: string, answers: DayReviewAnswers): Promise<DayReviewView> {
  return announced(unwrap<DayReviewView>(await reviews.accounts[':id'].days[':day'].answers.$put({ param: { id: accountId, day }, json: answers })))
}

/** The facts taken again after a later edit — same gate; the older snapshot is kept. */
export async function snapshotAgain(accountId: string, day: string): Promise<DayReviewWritten> {
  return announced(gated(await reviews.accounts[':id'].days[':day'].snapshots.$post({ param: { id: accountId, day } })))
}

export async function readCarryOver(accountId: string, day: string, signal: AbortSignal): Promise<CarryOver | null> {
  const answer = await unwrap<{ carry_over: CarryOver | null }>(await reviews.accounts[':id']['carry-over'].$get({ param: { id: accountId }, query: { day } }, { init: { signal } }))
  return answer.carry_over
}

export async function markCarryOverSeen(reviewId: string): Promise<void> {
  await unwrap<{ seen: boolean }>(await reviews.reviews[':id'].seen.$post({ param: { id: reviewId } }))
  announceDayChanged()
}

/** The AI package of one day (`from` = `to`) or a range: `day.md`, `trades.csv` and `images\` per day (D-542). */
export async function exportForAi(accountId: string, from: string, to: string): Promise<ExportAnswer> {
  return unwrap<ExportAnswer>(await reviews.accounts[':id'].export.$post({ param: { id: accountId }, json: { from, to } }))
}

/** «باز کردن پوشه» (D-544): a day's package folder, or the account's (`null`) after a range. The server works out the path. */
export async function openExportFolder(accountId: string, day: string | null): Promise<OpenFolderAnswer> {
  return unwrap<OpenFolderAnswer>(await reviews.accounts[':id']['open-folder'].$post({ param: { id: accountId }, json: { day } }))
}
