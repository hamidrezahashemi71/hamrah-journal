import type { ModuleManifest } from '../manifest.ts'

/**
 * **Settings, the design system, the themes and locale mechanisms, English** (core, §2). Its preferences are this
 * machine's files and the browser's storage; the per-account rules it edits are `risk`'s table.
 */
export const manifest: ModuleManifest = {
  id: 'settings', kind: 'core', requires: [], entitlement: null, consent: null,
  egress: [], secrets: [], tables: [], external: [],
}
