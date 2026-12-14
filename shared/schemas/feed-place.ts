import { z } from 'zod'

import { UtcInstantSchema } from './primitives.ts'

/**
 * **Where he moved a card to in its day's list** (FEED-MOVE-1, migration 0091, D-1179) — two columns, both null on a card he
 * never moved or that stands at its own time. Never when it happened: `occurred_at` and `sort_index` are untouched, and every
 * reader of time reads those. The list and the read screen alone read the place (`shared/feed-move/order.ts`).
 *
 * - `moved_to_index` — strictly between two positions at that instant: never an integer (`sort_index`'s own), neither money nor
 *   a price. A real number, so a place between two others costs no other card a write.
 * - `moved_to_at` — the instant it stands at, its neighbour's own, in UTC as `missed_at` and in one spelling (`utcText`).
 *
 * Out of the create, the patch and the repository's UPDATE (D-087's two places): one route writes them, and his own change of
 * the card's time or day lets them go (`updateCard`). At least as strict as the table's CHECKs, so a damaged backup file is
 * refused before anything is written, never by a raw constraint error inside the restore.
 */
export const FeedIndexSchema = z.number().gt(-1e9).lt(1e9).refine((index) => !Number.isInteger(index), 'a place is never a whole number: those are the cards’ own positions')

/** An instant as this column spells it — `2026-11-30T09:46:00.000Z`, whatever offset it was written with; the same instant to the millisecond. */
export const utcText = (at: number): string => new Date(at).toISOString()
/** A refinement runs on text that is no instant at all too: unread it is refused here, never thrown by `utcText`. */
export const FeedInstantSchema = UtcInstantSchema.refine((at) => !Number.isNaN(Date.parse(at)) && utcText(Date.parse(at)) === at, 'a place’s instant is written in UTC to the millisecond')

/** A place, as the route says it and the table's two columns hold it. */
export const FeedPlaceSchema = z.strictObject({ at: FeedInstantSchema, index: FeedIndexSchema })
export type FeedPlace = Readonly<z.infer<typeof FeedPlaceSchema>>

/** In DDL order — the list `NEVER_UPDATED` leaves out. */
export const FEED_PLACE_COLUMNS = ['moved_to_index', 'moved_to_at'] as const
/** The two, as the create and the patch leave them out. */
export const FEED_PLACE = { moved_to_index: true, moved_to_at: true } as const satisfies Record<(typeof FEED_PLACE_COLUMNS)[number], true>
/** A card at its own time: how every card is born, and what lets a place go. */
export const NO_PLACE = { moved_to_index: null, moved_to_at: null } as const satisfies Record<(typeof FEED_PLACE_COLUMNS)[number], null>

/** As the row declares them: null on everything written before 0091 (D-074). */
export const FEED_PLACE_PAYLOAD = {
  moved_to_index: FeedIndexSchema.nullable().default(null),
  moved_to_at: FeedInstantSchema.nullable().default(null),
}

/** `card_moved_to_is_whole` and `card_moved_only_where_he_writes`, as sentences. `moves` is the registry's answer for the row's kind. */
export function assertPlaceIsWhole(row: { kind: string; moved_to_index: number | null; moved_to_at: string | null }, moves: boolean, ctx: z.RefinementCtx): void {
  if ((row.moved_to_at === null) !== (row.moved_to_index === null)) {
    ctx.addIssue({ code: 'custom', path: ['moved_to_at'], message: 'a place is an instant and an index, or neither' })
  }
  if (row.moved_to_at !== null && !moves) {
    ctx.addIssue({ code: 'custom', path: ['moved_to_at'], message: `a ${row.kind} card stands at its own time` })
  }
}
