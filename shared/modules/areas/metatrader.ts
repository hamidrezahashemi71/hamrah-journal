import { CONNECTOR, RECORDER } from '../artifacts.ts'
import type { ModuleManifest } from '../manifest.ts'

/**
 * **The MetaTrader read path** (core, §2 and O3): the Python connector (GET only, on loopback), the recorder EA,
 * `server/terminal`, `server/live`, day sync, the «متاتریدر» page. What it keeps: the instruments a terminal confirmed,
 * the broker's clock, every stop and target move, and whether the journal was watching that day.
 */
export const manifest: ModuleManifest = {
  id: 'metatrader', kind: 'core', requires: ['journal'], entitlement: null, consent: null,
  egress: [], secrets: [],
  tables: ['instruments', 'instrument_confirmation_history', 'broker_clock_offsets', 'position_level_moves', 'day_watch'],
  external: [CONNECTOR, RECORDER],
}
