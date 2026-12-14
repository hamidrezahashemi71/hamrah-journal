import { z } from 'zod'

import { FeedPlaceSchema } from './feed-place.ts'
import { IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'

/**
 * **What `PUT /api/cards/:id/moved-to` takes** (FEED-MOVE-1, D-1181) — one of two strict shapes:
 *
 * - `gap` — his drop, or his step up or down: the two cards it lands between, as the day happened (null is that end of the day).
 *   He names cards, never a position: a page that is behind the day names two that are not neighbours any more, and is refused.
 * - `place` — the fifteen seconds' undo alone: the place the move answered it held before, and the card as the move left it — its
 *   place, its day and its time. His own edit of the time since has said where it belongs, even when the move had left it no place.
 */
export const FeedMoveInputSchema = z.discriminatedUnion('to', [
  z
    .strictObject({ to: z.literal('gap'), older_id: IdSchema.nullable(), newer_id: IdSchema.nullable() })
    .refine((gap) => gap.older_id !== null || gap.newer_id !== null, 'a place is beside another card'),
  z.strictObject({ to: z.literal('place'), place: FeedPlaceSchema.nullable(), instead_of: FeedPlaceSchema.nullable(), day: LocalDaySchema, occurred_at: IsoInstantSchema }),
])
