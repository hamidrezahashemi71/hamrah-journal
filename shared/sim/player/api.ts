import { z } from 'zod'

import { IdSchema, LocalDaySchema } from '../../schemas/primitives.ts'

/**
 * **The SIM journal's own route for the mechanical player** (SIM-4) — mounted only in the simulator (`boot.ts`): his
 * journal has no such path, so it answers 404 there (the brief's "a WORK instance refuses the toggle entirely").
 *
 * - `GET ?account_id=<his SIM account, or its twin>&day=<day>` — the switch, and the twin's day as one quiet line; asked of
 *   the twin itself, `self` says so — its page draws its cards as the player's.
 * - `POST {account_id, on}` — the switch; the first switch-on makes the twin (R1).
 */
export const SIM_PLAYER_API = '/api/sim/player'

export const PlayerDaySchema = z.strictObject({
  trades: z.int().nonnegative(),
  closed: z.int().nonnegative(),
  net_minor: z.int(),
  r_hundredths: z.int().nullable(),
})

export const PlayerViewSchema = z.strictObject({
  /** Whose page asked: his SIM account, or the twin itself. */
  self: z.enum(['OWNER', 'TWIN']),
  /** Null until his first switch-on: no twin yet. */
  twin_id: IdSchema.nullable(),
  on: z.boolean(),
  /** His SIM account has no risk % set: the player takes nothing, and says so (R5). */
  no_risk_pct: z.boolean(),
  /** The twin's day; null with no twin. */
  day: PlayerDaySchema.nullable(),
  currency: z.string().min(1),
})
export type PlayerView = z.infer<typeof PlayerViewSchema>

export const PlayerQuerySchema = z.strictObject({ account_id: IdSchema, day: LocalDaySchema })
export const PlayerSwitchSchema = z.strictObject({ account_id: IdSchema, day: LocalDaySchema, on: z.boolean() })
