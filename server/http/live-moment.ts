import { kindAnnotating } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import { isOpenTrade } from '../../shared/trade-open.ts'
import type { Db } from '../db/connection.ts'
import { liveAnnotationOf } from '../domain/live/annotation.ts'
import { getRevision, type WrittenBy } from '../repository/card-revisions.ts'
import * as cards from '../repository/cards.ts'
import { createLiveCard } from '../repository/live-cards.ts'
import { listSettlingCards } from '../repository/settling-cards.ts'

/**
 * **His save of an open trade, filed as a #live** (LIVE-1, owner's rulings of 2026-11-02 14:35) — called by exactly two
 * routes, his card patch and his image upload, inside the save's own transaction, with the revision that save opened.
 * A save that joined a revision already filed (the form's images after its text, D-604) passes none, so one save is one
 * #live. `live-moment-callers.test.ts` holds the two callers: a sync, the guard, a pass or a restore never reaches here.
 *
 * Returns the #live written, or null — the kind is not one whose open position is annotated, the trade is closed, or
 * the save annotated nothing (`liveAnnotationOf`).
 */
export function fileLiveMoment(
  db: Db,
  save: { readonly cardId: string; readonly revisionId: number | null; readonly written: WrittenBy },
  clock: { readonly now: () => Date; readonly newId: () => string },
): Card | null {
  if (save.revisionId === null) return null
  const card = cards.getCard(db, save.cardId)
  const live = card === null ? null : kindAnnotating(card.kind)
  if (card === null || live === null) return null
  const revision = getRevision(db, save.revisionId)
  if (revision?.card_id !== card.id) return null
  const open = isOpenTrade(card, listSettlingCards(db, card.account_id, [card.id]))
  const moment = liveAnnotationOf({ by: save.written.by, annotated: true, open, revision })
  if (moment === null) return null
  const now = clock.now()
  return createLiveCard(db, { trade: card, kind: live.id, revisionId: revision.id, body: moment.body, at: nowIsoWithOffset(now), day: localDay(now), id: clock.newId() })
}
