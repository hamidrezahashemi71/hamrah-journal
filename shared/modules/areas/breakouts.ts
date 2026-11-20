import type { ModuleManifest } from '../manifest.ts'

/** **Breakouts, measured** (§2 module: a measurement tied to his method): read from M1 bars through the connector. */
export const manifest: ModuleManifest = {
  id: 'breakouts', kind: 'core', requires: ['metatrader'], entitlement: null, consent: null,
  egress: [], secrets: [],
  tables: ['breakout_snapshots'],
  external: [],
}
