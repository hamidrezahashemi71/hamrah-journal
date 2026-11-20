import { PREP_INDICATOR } from '../artifacts.ts'
import type { ModuleManifest } from '../manifest.ts'

/** **Market prep** (§2 module, the engine of his style): `HamrahPrep`'s files read into the day's levels, and the routine. */
export const manifest: ModuleManifest = {
  id: 'prep', kind: 'core', requires: ['metatrader'], entitlement: null, consent: null,
  egress: [], secrets: [],
  tables: ['prep_runs', 'prep_levels', 'day_routines'],
  external: [PREP_INDICATOR],
}
