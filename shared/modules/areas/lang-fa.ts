import type { ModuleManifest } from '../manifest.ts'

/**
 * **Farsi** (ruled a module, not core — O4, 2026-11-20): every `fa.ts`, the Jalali dates. In the build and on today;
 * cut out as a pack in phase 3, when English becomes a raw install's language.
 */
export const manifest: ModuleManifest = {
  id: 'lang-fa', kind: 'core', requires: ['settings'], entitlement: null, consent: null,
  egress: [], secrets: [], tables: [], external: [],
}
