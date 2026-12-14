import { z } from 'zod'

import { IdSchema } from '../schemas/primitives.ts'
import { RevisionIdSchema } from '../schemas/live-facts.ts'
import type { CardKindDefinition } from './types.ts'

/**
 * **A moment of an open position** — the `#live` kind (LIVE-1, owner's decision 2026-11-02 14:27; migration 0057).
 *
 * Born, never written: when he edits an OPEN `#trade` by hand — a comment, a field, a screenshot — the journal files that
 * edit as a `#live` card at that moment, drawn under its trade, so the day reads analysis → plan → trade → live… in
 * order. His edit stays on the trade as he made it (the trade's history keeps the event, FIELD-1E); the #live is the
 * row the feed tells it with: the text he added (its `body`), and what the event changed and pasted, read from the
 * revision it names. A sync, the guard, an automatic screenshot or a restore never makes one (owner's ruling 14:35),
 * and a `#plan` never has one — #live belongs to what actually happens in MetaTrader.
 *
 * `live_of_card_id` is required: a #live is nothing without its trade, so the column CASCADEs with it (0057).
 * `live_revision_id` may be null only on one a restore put back without its revision (D-605).
 */
export const LivePayloadSchema = z.strictObject({
  body: z.string(),
  live_of_card_id: IdSchema,
  live_revision_id: RevisionIdSchema.nullable().default(null),
})

export const liveKind = {
  id: 'LIVE',
  hashtag: '#live',
  refLetter: 'L',
  label: 'Live',
  bodyLabel: 'note',
  accent: 'kind-live',
  schema: LivePayloadSchema,
  /** His screenshots, like every kind's (owner's ruling, 23B-5, D-360). */
  hasImages: true,
  /** Made by the journal from his edit — never from the picker, a digit or the create route; his text and images are his to edit. */
  entry: 'automatic',
  writing: 'form',
  /** A moment of one position: a second card would annotate it twice. */
  copy: 'never',
  priceAlert: 'none',
  reminder: 'none',
  lesson: 'none',
  madeUnder: 'none',
  duplicate: 'none',
  whilePaused: 'written',
  moves: 'never',
  scenario: 'none',
  breakout: 'none',
  balanceTerms: [],
  pnlTerms: [],
  linkedFrom: null,
  settles: null,
  drawnFrom: null,
  /** **The trade it annotates**, through `live_of_card_id` — read by the link depth, so a restore puts the trade back first. */
  liveOf: 'TRADE',
  annotated: 'none',
  contextAsk: 'none',
  filledFromTerminal: [],
} as const satisfies CardKindDefinition

export type LivePayload = z.infer<typeof LivePayloadSchema>
