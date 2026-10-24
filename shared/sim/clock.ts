import { z } from 'zod'

/**
 * **The simulated clock, as the journal reads it from the replay** (SIM-1, HAMRAH_SIM_SPEC.md SIM-K1…K3, SIM-K6).
 *
 * T is broker-clock seconds (SIM-K1). The replay never streams it: it answers `GET /sim/clock` with an **anchor** —
 * where T stood at a real instant, at what speed and whether it runs — and both sides compute T from that anchor and
 * the real clock with one formula, `clockAt` here and `clock_at` in `sim/replay/hamrah_sim_replay/clock.py`, so the
 * two agree without a round trip on every read (SIM-K6). T advances in whole minutes (SIM-K2).
 */
export const SIM_SPEEDS = [1, 5, 30] as const

export const SimAnchorSchema = z.strictObject({
  t: z.int().positive(),
  wall_ms: z.int().positive(),
  speed: z.union(SIM_SPEEDS.map((speed) => z.literal(speed))),
  playing: z.boolean(),
  hide_dates: z.boolean(),
})
export type SimAnchor = z.infer<typeof SimAnchorSchema>

export const SimClockSchema = z.strictObject({
  ok: z.literal(true),
  t: z.int().positive(),
  anchor: SimAnchorSchema,
  broker_offset_minutes: z.int().min(-14 * 60).max(14 * 60),
  symbol: z.string().min(1),
  spread: z.string().min(1),
  first_time: z.int().positive(),
  /**
   * The played symbol's quote at T (SIM-B3, so nothing after T), for the transport bar (owner's first run F5, D-743):
   * scaled integers and their scale, as every price here. Null before the file's first bar.
   */
  quote: z.strictObject({ bid_scaled: z.int().positive(), ask_scaled: z.int().positive(), price_scale: z.int().positive() }).nullable(),
  /** Points every simulated fill and exit is moved against the trader (SIM-F6, D-745) — said wherever a result is. */
  slippage_points: z.int().nonnegative(),
})
export type SimClock = z.infer<typeof SimClockSchema>

/** One control of SIM-K3, as `POST /sim/clock` takes it — the replay's and the SIM journal's `/api/sim/clock`. */
export const SimClockOpSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.enum(['play', 'pause', 'step', 'next_day']) }),
  z.strictObject({ op: z.literal('speed'), speed: z.union(SIM_SPEEDS.map((speed) => z.literal(speed))) }),
  z.strictObject({ op: z.literal('seek'), t: z.int().positive() }),
  z.strictObject({ op: z.literal('hide_dates'), on: z.boolean() }),
])
export type SimClockOp = z.infer<typeof SimClockOpSchema>

/** Where the SIM journal answers for the clock (its own routes, mounted only in SIM). */
export const SIM_CLOCK_API = '/api/sim/clock'

/**
 * T at a real instant, by the anchor — the twin of `clock_at` in clock.py, held to it by `replay-clock.integration.test.ts`.
 * **Self-contained on purpose**: the SIM page's clock (`server/sim/browser-clock.ts`) is this function's own source,
 * so it may name nothing outside itself — one formula, not a third copy.
 */
export function clockAt(anchor: SimAnchor, wallMs: number): number {
  const minuteS = 60
  const minuteMs = 60_000
  if (!anchor.playing) return anchor.t
  const elapsed = Math.max(0, wallMs - anchor.wall_ms)
  return anchor.t + minuteS * Math.floor((elapsed * anchor.speed) / minuteMs)
}
