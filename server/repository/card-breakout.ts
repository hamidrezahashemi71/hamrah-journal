import { breakoutMomentOf } from '../../shared/breakout/moment.ts'
import { getCardKind, type CardKindId } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { addPendingBreakout } from './breakout-snapshots.ts'
import type { WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { createCard } from './cards.ts'

/**
 * **A card written by him or by a sync, with what BRK-1 adds at that moment** (D-869, D-870) — the one way the two live
 * create paths write a card (`createCardNow`, the day sync's `applyDaySyncWrites`). A restore writes through
 * `createCard(…, AS_RECORDED)` and adds nothing: it puts back the file's own rows (an older file has none — never
 * back-filled).
 *
 * 1. **The automatic link** (the brief's item 3, the owner's ruling 4): a card of a kind drawn from another (`drawnFrom`
 *    — the #plan, from an #analysis) that he saves himself with no link gets the newest card of that kind on the same
 *    account and day, written in the 90 minutes before, whose symbol is the plan's or not known. «ساخت #plan»'s own link
 *    is kept; a plan the sync makes from a MetaTrader order is linked by nobody — nor is a duplicated one (PLAN-DUP-1): its
 *    link is its source's, which he may have taken off (`link: 'as-sent'`).
 * 2. **The pending snapshot** of a kind with a `breakout` moment, holding that moment and the link it made — the record
 *    the card's «خودکار» line reads. The pass fills it once.
 *
 * Inside the caller's transaction, as `createCard` is.
 */
export const AUTO_LINK_SECONDS = 90 * 60

export function createCardWithBreakout(db: Db, card: Card, written: WrittenBy, link: 'automatic' | 'as-sent' = 'automatic'): Card {
  const drawnFrom = getCardKind(card.kind).drawnFrom
  // His own save: a plan the sync makes is one MetaTrader placed (`plan_source`), and is linked by nobody.
  const auto = link === 'automatic' && drawnFrom !== null && card.analysis_card_id === null && card.plan_source === null ? autoLinkFor(db, card, drawnFrom) : null
  const created = createCard(db, auto === null ? card : { ...card, analysis_card_id: auto }, written)
  const asOf = breakoutMomentOf(created)
  if (asOf !== null) addPendingBreakout(db, { card_id: created.id, account_id: created.account_id, as_of: asOf, auto_analysis_card_id: auto })
  return created
}

/** The newest card of `kind` the plan may have come from: same account and day, the 90 minutes before its save. */
function autoLinkFor(db: Db, card: Card, kind: CardKindId): string | null {
  const row = db.prepare(
    `SELECT id FROM cards
      WHERE account_id = ? AND kind = ? AND day = ? AND ${visible('live')}
        AND unixepoch(created_at, 'subsec') BETWEEN unixepoch(?, 'subsec') - ? AND unixepoch(?, 'subsec')
        AND (analysis_symbol IS NULL OR analysis_symbol IS ?)
      ORDER BY unixepoch(created_at, 'subsec') DESC, rowid DESC LIMIT 1`,
  ).get(card.account_id, kind, card.day, card.created_at, AUTO_LINK_SECONDS, card.created_at, card.symbol) as { id: string } | undefined
  return row?.id ?? null
}
