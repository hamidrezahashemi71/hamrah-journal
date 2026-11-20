import { PREP_INDICATOR } from '../artifacts.ts'
import type { ModuleManifest } from '../manifest.ts'

/**
 * **A plan's lines on the chart** (§2 module): the journal writes its open plans into the prep folder and `HamrahPrep`
 * draws them. A card's switch is a column of `cards`; the area owns no table.
 */
export const manifest: ModuleManifest = {
  id: 'chart-lines', kind: 'core', requires: ['metatrader'], entitlement: null, consent: null,
  egress: [], secrets: [], tables: [],
  external: [PREP_INDICATOR],
}
