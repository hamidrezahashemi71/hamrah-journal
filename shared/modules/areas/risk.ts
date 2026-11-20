import type { ModuleManifest } from '../manifest.ts'

/**
 * **Risk rules and the live guard** (core, §2): `live-guard`, `day-rules`, `prop-rules`, `survive`, `sizing`. It contacts
 * nothing itself; its level-2 and level-3 alerts reach his phone through the recorder EA's MetaTrader push (the
 * notify queue) — MetaTrader's own service, not a host of the journal's.
 */
export const manifest: ModuleManifest = {
  id: 'risk', kind: 'core', requires: ['journal', 'metatrader'], entitlement: null, consent: null,
  egress: [], secrets: [],
  tables: ['account_guard_settings', 'alert_events', 'alert_pushes', 'alert_voids', 'news_ignores', 'profit_lock_days', 'pyramid_legs'],
  external: [],
}
