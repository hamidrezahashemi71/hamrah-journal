import { BUILT_IN_PACKS, type BuiltInPack, type SimPack, type SimPacks } from '../../../shared/sim/packs.ts'

/**
 * **His packs as lists** (SIM-3d, owner's ruling 2026-10-27, D-760): a day added from the bar file's calendar, a day
 * removed with ×. The file stays the storage (`packs.json`, D-755) — he never sees it; these turn a press into the next
 * file. Pure: every pack, its name and its order are kept as they were, and only the one pack's days change.
 */
const isBuiltIn = (id: string): id is BuiltInPack => (BUILT_IN_PACKS as readonly string[]).includes(id)

/** A pack's name: his own, else the copy layer's for the four built in, else its id. */
export const packName = (pack: SimPack, names: Readonly<Record<BuiltInPack, string>>): string =>
  pack.name ?? (isBuiltIn(pack.id) ? names[pack.id] : pack.id)

const withDays = (packs: SimPacks, id: string, days: (before: readonly string[]) => string[]): SimPacks => ({
  ...packs,
  packs: packs.packs.map((pack) => (pack.id === id ? { ...pack, days: days(pack.days) } : pack)),
})

/** The day added to the pack, in date order; a day already there is not added twice. */
export const addPackDay = (packs: SimPacks, id: string, day: string): SimPacks =>
  withDays(packs, id, (before) => (before.includes(day) ? [...before] : [...before, day].sort()))

export const removePackDay = (packs: SimPacks, id: string, day: string): SimPacks =>
  withDays(packs, id, (before) => before.filter((one) => one !== day))

/** The file's text, as the server writes it back (`writePacks`). */
export const packsText = (packs: SimPacks): string => `${JSON.stringify(packs, null, 2)}\n`
