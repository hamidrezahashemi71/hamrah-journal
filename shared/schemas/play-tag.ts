import { z } from 'zod'

import { DirectionSchema, IdSchema, IsoInstantSchema, LocalDaySchema, SymbolSchema } from './primitives.ts'
import { SetupIdSchema } from './setup.ts'

/**
 * **A trade's play, settled after the fact** (PLAY-1A item 1.3, D-993). A play is a setup's name (his Q2): the write is the
 * trade's own `setup_id`, into a blank only (`server/repository/card-play.ts`).
 */

/** One of today's trades that names no play — leg 1 or no leg — as «پایان روز»'s list draws it. */
export const UntaggedTradeSchema = z.strictObject({
  card_id: IdSchema,
  day: LocalDaySchema,
  occurred_at: IsoInstantSchema,
  symbol: SymbolSchema.nullable(),
  direction: DirectionSchema.nullable(),
})
export type UntaggedTrade = z.infer<typeof UntaggedTradeSchema>

/**
 * **Today's untagged trades, once the day is ended** (his Q3): the header's day — null for a login whose clock was never
 * measured — whether «پایان روز» was pressed on it, and the trades; none while the day is not ended (in-session nothing
 * asks: R17 already speaks there, and a trade is never blocked).
 */
export const UntaggedTodaySchema = z.strictObject({ day: LocalDaySchema.nullable(), ended: z.boolean(), trades: z.array(UntaggedTradeSchema) })
export type UntaggedToday = z.infer<typeof UntaggedTodaySchema>

/**
 * **The press**: the cards, and the play — a setup's id, «بدون پلی» (`NONE`) among them. One card from the day's list, or
 * one row of «تکمیل داده‌ها». `with_plan` (PLAYS-1B, his Q1) is that screen's alone: a trade written takes the plan it was
 * recorded from along, if blank — today's strip never sends it, so its press is what D-993 made it.
 */
export const PLAY_TAG_MAX = 500
export const PlayTagInputSchema = z.strictObject({
  card_ids: z.array(IdSchema).min(1).max(PLAY_TAG_MAX),
  setup_id: SetupIdSchema,
  with_plan: z.boolean().default(false),
})
/** As a caller sends it: `with_plan` may be left out (off). */
export type PlayTagInput = z.input<typeof PlayTagInputSchema>

/** Which were tagged, and which were skipped — already holding a play (never overwritten), a later leg, or not this account's. */
export const PlayTaggedSchema = z.strictObject({ tagged: z.array(IdSchema), skipped: z.array(IdSchema) })
export type PlayTagged = z.infer<typeof PlayTaggedSchema>
