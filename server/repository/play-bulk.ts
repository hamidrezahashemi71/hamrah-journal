import { type BulkFacts, bulkPreviewOf, sameExpect } from '../../shared/play-bulk/preview.ts'
import { mayHoldOrder } from '../../shared/play-bulk/refusal.ts'
import type { BulkBlocked, PlayBulkDone, PlayBulkExpect, PlayBulkPreview } from '../../shared/schemas/play-bulk.ts'
import { setupOutside } from '../../shared/survive/setup-lock.ts'
import type { Db } from '../db/connection.ts'
import { PlayRefused } from './card-play.ts'
import { listUnendedOrders } from './executor-orders.ts'
import { getGuardSettings } from './guard-settings.ts'
import { BulkRefused, writePlay } from './play-bulk-card.ts'
import { readBulkBook, readPasted } from './play-bulk-read.ts'
import { lastBulk } from './play-bulk-undo.ts'
import { readPlayBook } from './setup-history.ts'
import { getSetupInUse } from './setups.ts'
import { isTwin } from './sim-players.ts'

/**
 * **The play of many cards changed in one action: the preview's facts, and the one write** (SETUP-BULK-1, D-1189). The rules —
 * what a code brings, what is refused, what is written — are `shared/play-bulk/`'s, pure; the undo is `play-bulk-undo.ts`'s.
 *
 * **All or nothing, and never over a change he has not seen.** The write rebuilds the preview inside its own transaction and
 * compares it with what he confirmed; any difference is `STALE`, with the fresh preview, and nothing is written. Every card
 * is written by `updateCard` — every guard of a hand edit, one revision each — under one batch mark (0092).
 *
 * **Between MetaTrader's answer and the commit**: the executor's reader is synchronous, so the question, the rebuild and the
 * commit are one stretch of this process — no request, no send and no sync of the journal runs between them. What MetaTrader
 * itself does in those milliseconds is the window every reader of S7 has.
 */
export interface BulkAsk {
  readonly account: { readonly id: string; readonly name: string }
  readonly refs: readonly string[]
  readonly setupId: string | null
  /** A simulator's journal or account: the played clock steps back, so "after the close" cannot be read there. */
  readonly sim: boolean
  /** S7's key for a plan's orders, or null when nobody can say (`server/http/own-orders-door.ts`). */
  readonly ownOrdersKey: (planId: string) => string | null
}

/**
 * The preview without the account's last change. **A plan one of whose orders is recorded not yet at its end is held whatever S7
 * says**: its `plan-filled` is the first deal's, and the rest of a part-filled order may still be working. Read each time, so
 * inside the write it is as the journal stands then.
 */
function shownOf(db: Db, ask: BulkAsk, mayHold: (planId: string) => boolean): Omit<PlayBulkPreview, 'last'> {
  const accountId = ask.account.id
  const unended = new Set(listUnendedOrders(db, accountId).map((order) => order.plan_card_id))
  const target = ask.setupId === null ? null : getSetupInUse(db, ask.setupId)
  if (ask.setupId !== null && target === null) throw new PlayRefused(`there is no setup ${ask.setupId}`)
  const facts: BulkFacts = {
    refs: [...new Set(ask.refs)], accountId, target, sim: ask.sim, mayHoldOrder: (planId) => unended.has(planId) || mayHold(planId),
    pasted: readPasted(db, [...new Set(ask.refs)]), book: readBulkBook(db, accountId), twin: isTwin(db, accountId),
    offList: target !== null && setupOutside(getGuardSettings(db, accountId).allowed_setups, target), plays: readPlayBook(db, accountId),
  }
  return { account: ask.account.name, ...bulkPreviewOf(facts) }
}

/** What the change would do, and the account's last one — a read; `refs` empty is the dialog opening. */
export function previewPlays(db: Db, ask: BulkAsk): PlayBulkPreview {
  return { ...shownOf(db, ask, (planId) => mayHoldOrder(ask.ownOrdersKey(planId))), last: lastBulk(db, ask.account.id) }
}

const BLOCKED: Readonly<Record<BulkBlocked, string>> = {
  SIM: 'the simulator’s clock can step back, so a bulk change of plays is not made there',
  RETIRED: 'this play is retired — cards are not moved to it',
  TOO_MANY: 'more cards would change than one bulk change may move',
}

export interface BulkWrite extends BulkAsk {
  readonly setupId: string
  readonly expect: PlayBulkExpect
  readonly at: string
  readonly batchId: string
}

export function changePlays(db: Db, input: BulkWrite): PlayBulkDone {
  // Each plan asked once, before the transaction; inside it the same answers hold, and a plan nobody asked about "may hold one".
  const asked = new Map<string, boolean>()
  shownOf(db, input, (planId) => {
    const held = asked.get(planId) ?? mayHoldOrder(input.ownOrdersKey(planId))
    asked.set(planId, held)
    return held
  })
  return db.transaction((): PlayBulkDone => {
    const shown = shownOf(db, input, (planId) => asked.get(planId) ?? true)
    if (shown.blocked !== null) throw new BulkRefused(shown.blocked, BLOCKED[shown.blocked])
    if (!sameExpect(input.expect, shown.expect)) {
      throw new BulkRefused('STALE', 'something changed since the preview — nothing was written', { preview: { ...shown, last: lastBulk(db, input.account.id) } })
    }
    for (const { card_id } of shown.expect.written) writePlay(db, card_id, input.setupId, input.at, { id: input.batchId, role: 'CHANGE' })
    return { batch_id: input.batchId, changed: shown.expect.changing.length, written: shown.expect.written.length }
  }).immediate()
}
