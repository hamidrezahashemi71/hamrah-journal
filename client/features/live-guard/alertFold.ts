import type { AlertLevel } from '../../../shared/schemas/alert-event.ts'

/**
 * **The day's alerts as an accordion, folded by default** (FIELD-2 item 1, owner 2026-10-19, D-630). Pure.
 *
 * Folded, the list is one line — the total and the count of each level, highest first, a level with none left out
 * (§75 Q3) — and **today's level-3 alerts stay under it**: they are the hard limits, the ones he must see without a
 * press. A past day's level 3 folds with the rest (his answer Q2): it is a record, not a warning. Open, the list is the
 * whole day as it always was, level 3 in its own place — nothing is shown twice.
 *
 * Display only, like `collapse.ts`: nothing is written, the log and every count read from it are untouched.
 */

export interface LevelCount {
  readonly level: AlertLevel
  readonly count: number
}

/**
 * Where the open/folded state lives — **one for the whole browser** (his answer Q4), in `localStorage` beside the
 * sidebar's (`sidebarShown.ts`, D-145): a UI preference, no row, no backup. Stored as `'open'` or `'folded'`.
 */
export const ALERTS_OPEN_STORAGE_KEY = 'hamrah.alerts'

const HIGHEST_FIRST: readonly AlertLevel[] = [3, 2, 1]

/** Each level's count, 3 → 1, a level with no alert left out. */
export function levelCounts(alerts: readonly { readonly level: AlertLevel }[]): LevelCount[] {
  return HIGHEST_FIRST
    .map((level) => ({ level, count: alerts.filter((alert) => alert.level === level).length }))
    .filter((entry) => entry.count > 0)
}

/**
 * The alerts shown while the list is folded: today's level 3, in the day's order; on any other day, none — and **never one
 * he silenced** («ساکت تا پایان روز», UX-8 B1, D-981): one silence quiets the alert everywhere, so it folds with the rest.
 */
export function pinnedWhileFolded<Alert extends { readonly level: AlertLevel }>(alerts: readonly Alert[], live: boolean, silenced: (alert: Alert) => boolean = () => false): Alert[] {
  return live ? alerts.filter((alert) => alert.level === 3 && !silenced(alert)) : []
}
