import type { ModuleManifest } from '../manifest.ts'

/**
 * **The simulator** (§2 module): its own journal and replay on loopback. It reads — and on its first start writes —
 * its journal's executor token (`server/sim/boot.ts`); the mechanical player's decisions are its (`server/sim/player`).
 */
export const manifest: ModuleManifest = {
  id: 'sim', kind: 'core', requires: ['journal'], entitlement: null, consent: null,
  egress: [], secrets: ['executor.json'],
  tables: ['sim_players', 'mechanical_plays'],
  external: [],
}
