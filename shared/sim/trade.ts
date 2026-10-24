import { z } from 'zod'

/**
 * **The simulator's manual trade** (SIM-2b, D-748) — «معاملهٔ دستی» in the transport bar: a market order at the played
 * minute's quote, opened by the replay with no request file, so the journal records it «دستی» as it records a trade he
 * places by hand. The SIM journal passes it through (`/api/sim/trade`, mounted only there) and judges nothing: the
 * replay refuses what a terminal would, and says why. Prices and lots as the journal holds them — scaled integers,
 * hundredths; 0 is no stop or no target.
 */
export const SimTradeSchema = z.strictObject({
  side: z.enum(['BUY', 'SELL']),
  lots_hundredths: z.int().positive(),
  sl_scaled: z.int().nonnegative(),
  tp_scaled: z.int().nonnegative(),
})
export type SimTrade = z.infer<typeof SimTradeSchema>

/** What the replay answers: the position it opened and at what price, or its refusal in a sentence. */
export const SimTradeAnswerSchema = z.union([
  z.strictObject({ ok: z.literal(true), position: z.int().positive(), price_scaled: z.int().positive() }),
  z.strictObject({ ok: z.literal(false), error: z.string().min(1) }),
])
export type SimTradeAnswer = z.infer<typeof SimTradeAnswerSchema>

export const SIM_TRADE_API = '/api/sim/trade'
