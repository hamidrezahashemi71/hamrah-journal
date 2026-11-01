import { z } from 'zod'

/**
 * **The mechanical player's book on the replay, as the SIM journal's player reads and drives it** (SIM-4,
 * HAMRAH_SIM_SPEC.md §8, SIM-P1…P5). Simulator controls like `/sim/clock` and `/sim/trade` — never the connector's
 * contract, never read by any reader of it; only `server/sim/player/` calls them.
 *
 * - `GET /sim/player` — where its book stands: the replay's start, the last bar applied (its cursor, the journal's to
 *   move), the first order ticket of this start (an order of an earlier start is gone: a restarted replay is a fresh
 *   book), and its own account number (the twin account is bound to it — named `account`: the replay's guard refuses
 *   a string spelling a MetaTrader function, and `login` is one).
 * - `POST /sim/player` — `{op: 'step', through}`: the closed bars up to `through` applied; or `{op: 'place', …}`: one
 *   LIMIT order, the same id with the same figures the same order.
 * - `GET /sim/player/deals?from&to` — its deals, in `/deals`' own shape (`DealsSnapshotSchema`).
 */
export const SIM_PLAYER_PATH = '/sim/player'
export const SIM_PLAYER_DEALS_PATH = '/sim/player/deals'

export const PlayerStateSchema = z.strictObject({
  ok: z.literal(true),
  t: z.int().positive(),
  started: z.int().positive(),
  cursor: z.int().positive(),
  first_ticket: z.int().positive(),
  /** Its own login, which the twin account is bound to (the account's + 500 000, SIM-P1). */
  account: z.int().positive(),
  /** The played symbol: the one its orders are in. */
  symbol: z.string().min(1),
})
export type PlayerState = z.infer<typeof PlayerStateSchema>

export const PlayerSteppedSchema = z.strictObject({
  ok: z.literal(true),
  cursor: z.int().positive(),
  /** Its pending orders and open positions after the step — what "never pyramids" reads. */
  open: z.int().nonnegative(),
})
export type PlayerStepped = z.infer<typeof PlayerSteppedSchema>

export const PlayerPlacedSchema = z.strictObject({ ok: z.literal(true), ticket: z.int().positive() })

/** One order, as `POST /sim/player` takes it: a LIMIT at the entry, set up at the minute the hit was known. */
export interface PlayerOrder {
  readonly id: string
  readonly side: 'BUY' | 'SELL'
  readonly price_scaled: number
  readonly sl_scaled: number
  readonly tp_scaled: number
  readonly lots_hundredths: number
  readonly setup: number
  readonly expiry: number
}
