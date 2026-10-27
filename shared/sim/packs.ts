import { z } from 'zod'

import { LocalDaySchema } from '../schemas/primitives.ts'

/**
 * **Scenario packs: named lists of days to play, kept as data** (SIM-3 item 3, D-755). One file in the simulator's own
 * folder, `<SIM root>/packs.json`, that he edits from the simulator's settings — never code. A pack is an id, its days,
 * and a name of his own; the four the brief names carry none, so the copy layer names them in either language.
 */
export const SIM_PACKS_API = '/api/sim-engine/packs'

export const BUILT_IN_PACKS = ['trend', 'range', 'news', 'red'] as const
export type BuiltInPack = (typeof BUILT_IN_PACKS)[number]

export const SimPackSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/),
  /** His name for it; absent for the four built in, whose names are the copy layer's. */
  name: z.string().trim().min(1).max(60).optional(),
  days: z.array(LocalDaySchema),
})
export type SimPack = z.infer<typeof SimPackSchema>

export const SimPacksSchema = z.strictObject({
  v: z.literal(1),
  packs: z.array(SimPackSchema).refine((packs) => new Set(packs.map((pack) => pack.id)).size === packs.length, 'two packs share an id'),
})
export type SimPacks = z.infer<typeof SimPacksSchema>

/**
 * The first file: trend, range and news empty (no list of his exists to seed them from — owner's ruling 2026-10-24), and
 * «روزهای قرمز من» with the four red days of cup-96938 / 96440 the brief names.
 */
export const DEFAULT_SIM_PACKS: SimPacks = {
  v: 1,
  packs: [
    { id: 'trend', days: [] },
    { id: 'range', days: [] },
    { id: 'news', days: [] },
    { id: 'red', days: ['2026-10-14', '2026-10-19', '2026-10-20', '2026-10-21'] },
  ],
}

/** The file as he edits it: its text, so a comma he misses is shown where it is rather than lost. */
export const SimPacksTextSchema = z.strictObject({ text: z.string().max(200_000) })

/** What the day picker reads: the packs and the days the current bar file holds (null: the file could not be read). */
export const SimDaysSchema = z.strictObject({
  days: z.array(LocalDaySchema).nullable(),
  error: z.string().nullable(),
})
export type SimDays = z.infer<typeof SimDaysSchema>
