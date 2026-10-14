import { z } from 'zod'

import { PriceScaleSchema } from './instrument.ts'
import { IdSchema, IsoInstantSchema, LocalDaySchema, ScaledPriceSchema, SymbolSchema } from './primitives.ts'

/**
 * **A price he wants to hear about** (`price_alerts`, migration 0032; 5L-D part B, owner's brief 2026-10-14, D-551).
 * The DDL holds the same rules by name; this is the first message.
 *
 * - `up` — touched from below: fires when the **Ask** reaches the level. `down` — from above: when the **Bid** does.
 *   `either` — whichever side the price is on when it is armed, kept in `approach`.
 * - It fires **once** («فعال شد»); he re-arms it or deletes it. `armed_count` is R24's step, so a re-armed alert may
 *   fire once more and the alert log's unique key keeps it from firing twice.
 * - It expires at the end of the broker day it was armed on, unless it is «چندروزه» (`multi_day`).
 */
export const PRICE_ALERT_DIRECTIONS = ['up', 'down', 'either'] as const
export const PriceAlertDirectionSchema = z.enum(PRICE_ALERT_DIRECTIONS)
export const PriceAlertApproachSchema = z.enum(['from_below', 'from_above'])
export const PriceAlertStateSchema = z.enum(['armed', 'fired', 'expired'])

export const PRICE_ALERT_NOTE_MAX = 60

/** One line of at most 60 characters, no edge spaces — what the table's CHECK holds. */
export const PriceAlertNoteSchema = z
  .string()
  .max(PRICE_ALERT_NOTE_MAX)
  .refine((note) => note === note.trim() && !/[\0\r\n]/.test(note), 'one line, with no space at either end')

interface Facts {
  readonly direction: string
  readonly approach: string | null
  readonly state: string
  readonly fired_at: string | null
  readonly fired_quote_scaled: number | null
}

/** `price_alert_approach_follows_direction` and `price_alert_fired_has_its_facts`. */
const hasItsFacts = (alert: Facts): boolean =>
  (alert.direction === 'up' ? alert.approach === 'from_below' : alert.direction === 'down' ? alert.approach === 'from_above' : true)
  && (alert.state === 'fired') === (alert.fired_at !== null && alert.fired_quote_scaled !== null)
  && (alert.fired_at === null) === (alert.fired_quote_scaled === null)
  && (alert.state !== 'fired' || alert.approach !== null)

export const PriceAlertSchema = z
  .strictObject({
    id: IdSchema,
    account_id: IdSchema,
    symbol: SymbolSchema,
    price_scaled: ScaledPriceSchema,
    price_scale: PriceScaleSchema,
    direction: PriceAlertDirectionSchema,
    approach: PriceAlertApproachSchema.nullable(),
    note: PriceAlertNoteSchema,
    card_id: IdSchema.nullable(),
    multi_day: z.union([z.literal(0), z.literal(1)]),
    state: PriceAlertStateSchema,
    armed_count: z.int().positive(),
    armed_broker_day: LocalDaySchema,
    fired_at: IsoInstantSchema.nullable(),
    fired_quote_scaled: ScaledPriceSchema.nullable(),
    created_at: IsoInstantSchema,
  })
  .refine(hasItsFacts, 'an up alert approaches from below, a down one from above, and only a fired one has a fired time and price')

/** What he sends: the level as he typed it, read at the instrument's own scale on the server. */
export const PriceAlertInputSchema = z.strictObject({
  symbol: SymbolSchema,
  /** The level as typed, `3358.40` — parsed with no float (`parsePriceToScaled`). */
  price: z.string().min(1).max(32),
  direction: PriceAlertDirectionSchema,
  note: PriceAlertNoteSchema,
  card_id: IdSchema.nullable(),
  multi_day: z.boolean(),
})

export type PriceAlert = z.infer<typeof PriceAlertSchema>
export type PriceAlertInput = z.infer<typeof PriceAlertInputSchema>
export type PriceAlertDirection = z.infer<typeof PriceAlertDirectionSchema>
export type PriceAlertApproach = z.infer<typeof PriceAlertApproachSchema>
