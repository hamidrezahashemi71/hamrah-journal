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
})
export type SimClock = z.infer<typeof SimClockSchema>

/** One control of SIM-K3, as `POST /sim/clock` takes it. */
export type SimClockOp =
  | { readonly op: 'play' | 'pause' | 'step' | 'next_day' }
  | { readonly op: 'speed'; readonly speed: (typeof SIM_SPEEDS)[number] }
  | { readonly op: 'seek'; readonly t: number }
  | { readonly op: 'hide_dates'; readonly on: boolean }

const MINUTE_S = 60
const MINUTE_MS = 60_000

/** T at a real instant, by the anchor — the twin of `clock_at` in clock.py, held to it by `replay-clock.integration.test.ts`. */
export function clockAt(anchor: SimAnchor, wallMs: number): number {
  if (!anchor.playing) return anchor.t
  const elapsed = Math.max(0, wallMs - anchor.wall_ms)
  return anchor.t + MINUTE_S * Math.floor((elapsed * anchor.speed) / MINUTE_MS)
}
