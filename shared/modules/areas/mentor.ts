import type { ModuleManifest } from '../manifest.ts'

/** **The mentor** (§2 module: style, as content): the tips, the lessons and the tip window. */
export const manifest: ModuleManifest = {
  id: 'mentor', kind: 'core', requires: ['journal'], entitlement: null, consent: null,
  egress: [], secrets: [],
  tables: ['lessons', 'lesson_impressions', 'lesson_tags'], // 0082 (TAG-2): his tags on a lesson — the tags are the journal's
  external: [],
}
