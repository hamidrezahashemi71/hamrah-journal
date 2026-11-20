import type { ModuleManifest } from '../manifest.ts'

/**
 * **«گفت‌وگو», the morning card and the evening draft** (§2 module: data leaves the machine). Through the official SDK,
 * which is given no address and so sends to its default host.
 */
export const manifest: ModuleManifest = {
  id: 'ai', kind: 'core', requires: ['journal'], entitlement: null, consent: null,
  egress: ['api.anthropic.com'], secrets: ['anthropic.json'],
  tables: ['ai_threads', 'ai_messages', 'ai_quality_labels'],
  external: [],
}
