import { PREP_INDICATOR } from '../artifacts.ts'
import type { ModuleManifest } from '../manifest.ts'

/**
 * **A plan's lines on the chart** (§2 module): the journal writes its open plans into the prep folder and `HamrahPrep`
 * draws them. A card's switch is a column of `cards`; which of its lines the switch draws is the area's one table
 * (0081, UX-11 item 3 — PLAN-CANCEL-1B's two level lines widen it, never a second one).
 */
export const manifest: ModuleManifest = {
  id: 'chart-lines', kind: 'core', requires: ['metatrader'], entitlement: null, consent: null,
  egress: [], secrets: [], tables: ['plan_chart_lines'],
  external: [PREP_INDICATOR],
}
