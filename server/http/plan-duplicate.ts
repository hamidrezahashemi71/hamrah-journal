import { isDuplicable } from '../../shared/card-kinds/duplicate.ts'
import { getCardKind } from '../../shared/card-kinds/index.ts'
import { CreateCardInputSchema } from '../../shared/schemas/card-input.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { DuplicateInputSchema, DuplicateOffer, DuplicateRefusal } from '../../shared/schemas/plan-duplicate.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { z } from 'zod'
import type { Db } from '../db/connection.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import { duplicateFieldsOf, withOriginLine } from '../domain/plan-duplicate/fields.ts'
import { duplicateOffer, planStateOf } from '../domain/plan-duplicate/offer.ts'
import { duplicatePlace } from '../domain/plan-duplicate/place.ts'
import { originLineOf } from '../domain/plan-duplicate/words.ts'
import { MediaFileMissing } from '../media/storage.ts'
import type { NewPlanOnChart } from '../plan-chart/settings-store.ts'
import { attachmentChain } from '../repository/card-attachments.ts'
import { createCardImage, listImagesByCard } from '../repository/card-images.ts'
import { setMarks } from '../repository/card-marks.ts'
import { BY_OWNER, latestRevisionId } from '../repository/card-revisions.ts'
import * as cards from '../repository/cards.ts'
import { listUnendedOrders } from '../repository/executor-orders.ts'
import { refuseOwnerOnTwinCard } from '../repository/mechanical-refusals.ts'
import { markNewPlanOnChart } from '../repository/plan-chart.ts'
import { getClosure } from '../repository/plan-closures.ts'
import { listRecordedFrom } from '../repository/recorded-cards.ts'
import { WriteRefused } from '../repository/refusals.ts'
import { listTagIdsByCards, listTags, setCardTags } from '../repository/tags.ts'
import { attachUnder } from './attach-under.ts'
import { imageCopiesOf, withCopiedFiles } from './card-image-copies.ts'
import { createCardNow } from './card-write-routes.ts'

/**
 * **«تکثیر»: a #plan duplicated in one press** (PLAN-DUP-1, D-1116; the owner's rulings of 2026-11-25 15:28 and 15:35) — a new
 * open plan with every field of its source, placed at now, its order state empty, drawn under its source by the one attach
 * (`attachUnder`). It writes a plan card and nothing else: **nothing is sent, ever, by the press** — the gates judge the two
 * plans' risk together when HE sends.
 *
 * One synchronous step, as a send is: the judging, the files and the transaction, with nothing awaited between. The offer is
 * judged by the same function the menu's read asked (`offerOf`), again, here. One reading of the clock says the instant, the day
 * and what "today" is. Whatever throws leaves no card, no tag, no image row and no file. The create path, the attach and the
 * image copy are the ones that exist; `linkSignalPlan` is not called — a shadow signal makes one plan (0080).
 */
export interface DuplicateDeps {
  readonly db: Db
  readonly mediaRoot: string
  readonly now: () => Date
  readonly newId: () => string
  readonly newPlanOnChart: NewPlanOnChart
  /** S7's key on the plan's orders, as the executor's reader says it now; null when it cannot be asked. */
  readonly ownOrdersKey: (planId: string) => string | null
  /** An alternative of its either/or filled, as the send's S7 reads it; null when it cannot be asked. */
  readonly alternativeFilled: (planId: string) => boolean | null
}

/** A duplicate the journal refuses in a sentence — a 400 through `WriteRefused` (D-025). */
export class DuplicateRefused extends WriteRefused {
  override name = 'DuplicateRefused'
}

/** The plan, its state and whether «تکثیر» is offered on it — null when there is no such card, or its kind has none. */
function judged({ db, ownOrdersKey, alternativeFilled }: Pick<DuplicateDeps, 'db' | 'ownOrdersKey' | 'alternativeFilled'>, id: string): { source: Card; ended: boolean; offer: DuplicateOffer } | null {
  const source = cards.getCard(db, id)
  if (source === null || !isDuplicable(source.kind)) return null
  const state = planStateOf({
    closed: getClosure(db, id) !== null, missed: source.missed_at !== null,
    recorded: listRecordedFrom(db, source.account_id, [id]).length > 0,
  })
  const group = source.scenario_group_id
  const siblingLive = group !== null && listUnendedOrders(db, source.account_id).some(({ plan_card_id: other }) =>
    other !== null && other !== id && cards.getCard(db, other)?.scenario_group_id === group)
  return { source, ended: state === 'ended', offer: duplicateOffer(state, ownOrdersKey(id), siblingLive || alternativeFilled(id) !== false) }
}

/** What the card's «…» asks as it opens. */
export function offerOf(deps: Pick<DuplicateDeps, 'db' | 'ownOrdersKey' | 'alternativeFilled'>, id: string): DuplicateOffer | null {
  return judged(deps, id)?.offer ?? null
}

export type Duplicated = { readonly card: Card } | { readonly refused: 'not-found' | DuplicateRefusal }

export function duplicatePlan(deps: DuplicateDeps, id: string, { language }: z.infer<typeof DuplicateInputSchema>): Duplicated {
  const { db, mediaRoot, newId } = deps
  const read = judged(deps, id)
  if (read === null) return { refused: 'not-found' }
  if (!read.offer.offered) return { refused: read.offer.why }
  const { source, ended } = read
  refuseOwnerOnTwinCard(db, source.id, 'owner') // before any file: a mechanical plan is the player's (SIM-4)

  const instant = deps.now()
  const at = nowIsoWithOffset(instant)
  const drawnFrom = source.analysis_card_id === null ? null : cards.getCard(db, source.analysis_card_id)
  const place = duplicatePlace({
    at, today: localDay(instant), source,
    sortIndex: nextSortIndex(cards.getMaxSortIndex(db, source.account_id, localDay(instant))),
    sourceParent: source.attached_to_card_id === null ? null : cards.getCard(db, source.attached_to_card_id),
    chainOf: (card) => attachmentChain(db, card),
    day: cards.listCardsByDay(db, source.account_id, localDay(instant)),
  })
  if (place === null) throw new DuplicateRefused('this plan cannot take a card under it, so it was not duplicated')
  const origin = place.parentId === null ? originLineOf(language, source.ref) : null
  const input = CreateCardInputSchema.parse({
    ...duplicateFieldsOf(source, { ended, drawnFromLives: drawnFrom !== null && drawnFrom.account_id === source.account_id }),
    body: withOriginLine(source.body, origin),
    account_id: source.account_id, kind: source.kind, day: place.day, occurred_at: place.occurred_at,
  })
  // His tags that are still offered: an archived one is never put on a card that does not carry it (`setCardTags`' own rule).
  const offered = new Set(listTags(db, source.account_id).filter((tag) => tag.archived_at === null).map((tag) => tag.id))
  const tags = (listTagIdsByCards(db, [source.id])[source.id] ?? []).filter((tag) => offered.has(tag))

  const cardId = newId()
  const copies = imageCopiesOf(getCardKind(source.kind).hasImages ? listImagesByCard(db, source.id) : [], cardId, at, newId)
  const write = db.transaction((): Card => {
    const made = createCardNow(db, input, at, () => instant, () => cardId, 'duplicated')
    if (deps.newPlanOnChart()) markNewPlanOnChart(db, made)
    if (source.body_marks !== null) must(setMarks(db, cardId, source.body_marks, made.body), 'its marks')
    must(setCardTags(db, cardId, tags, at), 'its tags')
    const join = { ...BY_OWNER, join: latestRevisionId(db, cardId) }
    for (const { copy } of copies) createCardImage(db, copy, join)
    return place.parentId === null ? must(cards.getCard(db, cardId), 'itself') : attachUnder(db, cardId, place.parentId, at)
  })
  try {
    return { card: withCopiedFiles(mediaRoot, copies, write) }
  } catch (cause: unknown) {
    if (cause instanceof MediaFileMissing) throw new DuplicateRefused('an image of that plan is missing from disk, so the plan was not duplicated')
    throw cause
  }
}

/** A writer's null is a card that is not there — inside this transaction a defect, thrown so nothing of it is committed. */
function must<T>(written: T | null, what: string): T {
  if (written === null) throw new Error(`the duplicate lost ${what}`)
  return written
}
