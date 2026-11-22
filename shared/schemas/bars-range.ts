import { z } from 'zod'

import { PriceScaleSchema } from './instrument.ts'
import { ScaledPriceSchema } from './primitives.ts'

/**
 * **`GET /api/terminal/range/:symbol` — the highest high and the lowest low of a symbol's M1 bars between two broker
 * minutes** (SIG-HIST-1 item 5, D-1077), or why there are none. A read of MetaTrader's history for a form's one line,
 * written nowhere. Generic: it knows no signal, no plan, no clock time (C14).
 *
 * `present` — at the scale MetaTrader prices the symbol, which the account's own definition matches (INSTR-1), with the
 * count of bars it was read from; `absent` — nothing to read (no connector, no terminal, an old connector, no bar in the
 * minutes asked), the account defines no such symbol, or prices it at another scale; `unreadable` — an answer of
 * another shape.
 */
export const BarsRangeAnswerSchema = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('present'), price_scale: PriceScaleSchema, high_scaled: ScaledPriceSchema, low_scaled: ScaledPriceSchema, bars: z.int().positive(),
  }),
  z.strictObject({ state: z.literal('absent'), reason: z.enum(['connector', 'terminal', 'route', 'no-bars', 'undefined-symbol', 'other-scale']) }),
  z.strictObject({ state: z.literal('unreadable') }),
])
export type BarsRangeAnswer = z.infer<typeof BarsRangeAnswerSchema>
