import type { ModuleManifest } from '../manifest.ts'

/** **Shadow signals and edge health** (§2 module, his style): read from M1 bars through the connector; never sent. */
export const manifest: ModuleManifest = {
  id: 'signals', kind: 'core', requires: ['metatrader'], entitlement: null, consent: null,
  egress: [], secrets: [],
  tables: ['signals', 'signal_plans', 'signal_reconciliations', 'signal_shadow_outcomes', 'edge_health'],
  external: [],
}
