import type { ModuleManifest } from '../manifest.ts'

/**
 * **Backup, restore, export and the analytics views** (core, §2): files beside the database, no table of its own — a
 * restore writes every table, and every table is in every backup (§3 rule 4).
 */
export const manifest: ModuleManifest = {
  id: 'backup', kind: 'core', requires: ['journal'], entitlement: null, consent: null,
  egress: [], secrets: [], tables: [], external: [],
}
