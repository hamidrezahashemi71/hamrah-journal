import type { RevisionBatch } from '../../shared/schemas/card-revision.ts'
import type { Db } from '../db/connection.ts'
import { updateCard } from './cards.ts'
import { WriteRefused } from './refusals.ts'

/**
 * **A bulk change, or its undo, refused whole** (SETUP-BULK-1, D-1189) — 409 with a code and what its words need; the page says
 * it (C3), the English is for the log. Nothing was written.
 */
export type BulkRefusalCode = 'SIM' | 'RETIRED' | 'TOO_MANY' | 'STALE' | 'REFUSED' | 'NOT_LAST' | 'UNDONE' | 'CHANGED'

export class BulkRefused extends WriteRefused {
  override name = 'BulkRefused'
  override readonly coded: { readonly code: BulkRefusalCode; readonly detail: Readonly<Record<string, unknown>> }

  constructor(code: BulkRefusalCode, message: string, detail: Readonly<Record<string, unknown>> = {}) {
    super(message)
    this.coded = { code, detail }
  }
}

/**
 * One card of a batch, by the ordinary edit. **A card no longer there is a throw, never a skip**, and a rule of the journal that
 * refuses it is a 409 naming the card — either way the transaction takes every other card back with it.
 */
export function writePlay(db: Db, cardId: string, setupId: string | null, at: string, batch: RevisionBatch): void {
  const ref = (): string | null => (db.prepare('SELECT ref FROM cards WHERE id = ?').get(cardId) as { ref: string | null } | undefined)?.ref ?? null
  try {
    if (updateCard(db, cardId, { setup_id: setupId }, at, { by: 'owner', batch }) === null) throw new BulkRefused('REFUSED', `the card ${cardId} is no longer in the journal`, { ref: ref(), reason: 'GONE' })
  } catch (cause: unknown) {
    if (cause instanceof BulkRefused || !(cause instanceof WriteRefused)) throw cause
    throw new BulkRefused('REFUSED', cause.message, { ref: ref(), reason: cause.message })
  }
}
