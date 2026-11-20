import type { ModuleManifest } from '../manifest.ts'

/** **Reminders, the waiting list, price alerts** (core, §2): small, no outside dependency. */
export const manifest: ModuleManifest = {
  id: 'reminders', kind: 'core', requires: ['journal'], entitlement: null, consent: null,
  egress: [], secrets: [],
  tables: ['reminders', 'wait_tasks', 'price_alerts'],
  external: [],
}
