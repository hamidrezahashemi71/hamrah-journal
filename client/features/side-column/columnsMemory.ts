import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import { DAY_COLUMNS, type DayColumn } from './columns.ts'

/**
 * **The columns he hid, remembered on this machine per window** (COL-HIDE-1, D-1205): the journal's under one key, the
 * simulator's under another — the simulator is its own origin, so its storage is its own too, and the key says so anyway.
 * The browser's storage behind try/catch, as a box's fold (`foldMemory.ts`): not in the database, not in a backup, no
 * route. Anything unreadable, refused, unknown or all three reads as nothing hidden.
 */
export const COLUMNS_KEY = 'hamrah.dayColumns'
export const SIM_COLUMNS_KEY = 'hamrah.sim.dayColumns'

export const columnsKeyOf = (sim: boolean): string => (sim ? SIM_COLUMNS_KEY : COLUMNS_KEY)

const NOTHING: ReadonlySet<DayColumn> = new Set()

export function readHidden(key: string, storage: () => ReadableStorage): ReadonlySet<DayColumn> {
  try {
    const parsed: unknown = JSON.parse(storage().getItem(key) ?? '[]')
    if (!Array.isArray(parsed)) return NOTHING
    const hidden = new Set(DAY_COLUMNS.filter((column) => parsed.includes(column)))
    return hidden.size === DAY_COLUMNS.length ? NOTHING : hidden
  } catch {
    return NOTHING
  }
}

export function writeHidden(key: string, storage: () => WritableStorage, hidden: ReadonlySet<DayColumn>): void {
  try {
    storage().setItem(key, JSON.stringify(DAY_COLUMNS.filter((column) => hidden.has(column))))
  } catch {
    // The browser refused: the columns still hide and show, and are all shown again on the next load.
  }
}
