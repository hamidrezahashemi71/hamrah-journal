import { z } from 'zod'

import { CardKindIdSchema } from '../card-kinds/index.ts'
import type { Card } from './card.ts'
import { IdSchema, IsoInstantSchema, TicketSchema } from './primitives.ts'

/**
 * **A ticket whose card he destroyed** (`deleted_card_tickets`, migration 0022; 5L-B, owner's ruling 2026-10-11).
 *
 * A deleted card is its own record that he deleted it; destroying it for good removed that record, so the destroy
 * writes this row instead. A sync — his own, or the live guard's automatic recording — reads both, and never writes
 * back what he removed unless he ticks it himself.
 */
export const DeletedTicketSchema = z.strictObject({
  account_id: IdSchema,
  kind: CardKindIdSchema,
  mt5_ticket: TicketSchema,
  /** The id the destroyed card had. No card holds it any more. */
  card_id: IdSchema,
  /** When he deleted the card — its own `deleted_at`. */
  deleted_at: IsoInstantSchema,
})

export type DeletedTicket = z.infer<typeof DeletedTicketSchema>

/**
 * What a sync is told of a ticket he removed: a card he deleted, or — `destroyed` — one he then destroyed for good,
 * which can no longer be restored.
 */
/**
 * **A card of this kind he deleted, holding this row's ticket** (23B-1, D-324). A deleted card's ticket is free
 * (D-229), so the row is proposed — but **unticked**, with a line saying he deleted it: a sync never quietly
 * writes back what he chose to remove. `destroyed`: he then destroyed it (0022) — nothing is left to restore.
 */
export interface DeletedHolder {
  readonly card_id: string
  readonly deleted_at: string
  readonly destroyed?: true
}

export type RemovedTicket = Pick<Card, 'id' | 'kind' | 'mt5_ticket' | 'deleted_at'> & { readonly destroyed?: true }
