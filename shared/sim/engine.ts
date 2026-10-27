import { z } from 'zod'

import { LocalDaySchema } from '../schemas/primitives.ts'

/**
 * **The simulator as his journal sees it: an engine it starts, shows and stops** (SIM-3, D-750). His journal (WORK)
 * serves these routes; the simulator's own journal never does. Nothing here is a SIM journal's data — only where the
 * engine is, whether it runs, and the two settings he may change without a JSON file (D-753).
 */
export const SIM_ENGINE_API = '/api/sim-engine'

export const SIM_ENGINE_STATES = ['stopped', 'starting', 'running', 'refused'] as const
export type SimEngineState = (typeof SIM_ENGINE_STATES)[number]

/** The two of `sim.json`'s fields he sets from the page; the rest keep their file values (D-753). */
export const SimSettingsSchema = z.strictObject({
  bars: z.string().trim().min(1),
  broker_offset_minutes: z.int().min(-14 * 60).max(14 * 60),
})
export type SimSettings = z.infer<typeof SimSettingsSchema>

/** The broker offsets offered as a short list: FeneFX's winter and summer (D-733). Any other value in the file is kept and shown. */
export const SIM_OFFSET_CHOICES = [120, 180] as const

export const SimEngineStatusSchema = z.strictObject({
  state: z.enum(SIM_ENGINE_STATES),
  /** The SIM journal's page, once it answered as the SIM journal on this root — never a stranger on its port. */
  page_url: z.string().nullable(),
  /** Why it did not start (or stopped), one sentence each, as the launcher said them. */
  refusals: z.array(z.string()),
  settings: SimSettingsSchema.nullable(),
  /** Whether the bar file named in the settings is there. */
  bars_found: z.boolean(),
  /** The day it plays (SIM-3 item 3) — null when it was picked with its date hidden, so the band does not say it. */
  day: LocalDaySchema.nullable(),
  hidden: z.boolean(),
})
export type SimEngineStatus = z.infer<typeof SimEngineStatusSchema>

/** «روز بازی»: a day of the bar file, or «روز تصادفی با تاریخ پنهان» — one the server picks and does not say (D-754). */
export const SimDayChoiceSchema = z.union([z.strictObject({ day: LocalDaySchema }), z.strictObject({ random: z.literal(true) })])
export type SimDayChoice = z.infer<typeof SimDayChoiceSchema>

export const SimPickedFileSchema = z.strictObject({ path: z.string().nullable() })
export type SimPickedFile = z.infer<typeof SimPickedFileSchema>

/**
 * How often the window says it is still open, and how long the engine outlives the last word (D-751). The deadline is
 * past a minute because Chrome slows a hidden window's timers to one a minute after five (its intensive throttling):
 * TradingView in front for an hour must not end a played day. The window also speaks the moment it is shown again.
 */
export const SIM_HEARTBEAT_MS = 10_000
export const SIM_HEARTBEAT_DEADLINE_MS = 150_000
