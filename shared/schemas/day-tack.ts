import { z } from 'zod'

/**
 * **«سنجاق» — up to two cards at the top of their day** (DAY-PIN-1, 0087, D-1117; his rulings of 2026-11-23 14:46). In code
 * the word is **tack**: "pin" is PIN-1's always-on-top window (`plan-pin`), and the two never share a word.
 */

/** A tacked card's place in its day: 1, then 2, in the order he tacked them. The table's CHECK holds the same two. */
export const TackPlaceSchema = z.union([z.literal(1), z.literal(2)])
export type TackPlace = z.infer<typeof TackPlaceSchema>

/** `cards.day_tack` — every kind's, and the day's mark rather than the card's: in no create and no patch, as ★ is (D-594). */
export const DAY_TACK_PAYLOAD = { day_tack: TackPlaceSchema.nullable().default(null) } as const

/** `PUT /api/cards/:id/day-tack`. */
export const DayTackInputSchema = z.strictObject({ tacked: z.boolean() })
