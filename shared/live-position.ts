import { z } from 'zod'

import { PriceScaleSchema } from './schemas/instrument.ts'
import type { LiveSnapshot } from './schemas/live.ts'
import { DirectionSchema, MinorAmountSchema, ScaledPriceSchema, VolumeLotsSchema } from './schemas/primitives.ts'

/**
 * **One open position as MetaTrader holds it now, for its #trade card** (FIELD-1B, D-579) — the current stop, the
 * volume still open and the swap: what the card's live lines are figured from beside the quote. Read from the
 * connector's `GET /live`, the same read the guard and `position_level_moves` take (D-387, D-571), and **written
 * nowhere**: no figure here is a journal value (ADDENDUM_live_quotes.md §3).
 *
 * Whose position it is, is checked and never assumed, as the quote's is (D-532): the terminal must be on the login the
 * account is linked to, and the account must define the symbol at the scale the terminal holds it. `closed` is a
 * terminal on that login holding no such ticket — the one answer that stops the card's poller for good.
 */
export const POSITION_ABSENCES = ['connector', 'terminal', 'route', 'unreadable', 'other-account', 'undefined-symbol', 'scale'] as const

export const PositionAnswerSchema = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('open'),
    symbol: z.string().min(1).max(32),
    direction: DirectionSchema,
    price_scale: PriceScaleSchema,
    entry_scaled: ScaledPriceSchema,
    stop_scaled: ScaledPriceSchema.nullable(),
    target_scaled: ScaledPriceSchema.nullable(),
    volume_lots_hundredths: VolumeLotsSchema,
    swap_minor: MinorAmountSchema,
  }),
  z.strictObject({ state: z.literal('closed') }),
  z.strictObject({ state: z.literal('absent'), reason: z.enum(POSITION_ABSENCES) }),
])

export type PositionAnswer = z.infer<typeof PositionAnswerSchema>

/**
 * The answer for `ticket` (`POSITION:n`) in a snapshot. `scaleOf` is the account's own definition's scale for a
 * symbol, or null when it defines none. Pure.
 */
export function positionAnswer(snapshot: LiveSnapshot, login: number, ticket: string, scaleOf: (symbol: string) => number | null): PositionAnswer {
  if (snapshot.account.number !== login) return { state: 'absent', reason: 'other-account' }
  const position = snapshot.positions.find((one) => one.ticket === ticket)
  if (position === undefined) return { state: 'closed' }
  const scale = scaleOf(position.symbol)
  if (scale === null) return { state: 'absent', reason: 'undefined-symbol' }
  if (scale !== position.price_scale) return { state: 'absent', reason: 'scale' }
  return {
    state: 'open', symbol: position.symbol, direction: position.direction, price_scale: position.price_scale,
    entry_scaled: position.entry_scaled, stop_scaled: position.stop_scaled, target_scaled: position.target_scaled,
    volume_lots_hundredths: position.volume_lots_hundredths, swap_minor: position.swap_minor,
  }
}
