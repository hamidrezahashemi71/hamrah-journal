import type { ModuleManifest } from '../manifest.ts'

/** **Statistics and completion** (core, §2): `stats`, `completion`, `plays` — the mechanism; it reads, it owns no table. */
export const manifest: ModuleManifest = {
  id: 'stats', kind: 'core', requires: ['journal'], entitlement: null, consent: null,
  egress: [], secrets: [], tables: [], external: [],
}
