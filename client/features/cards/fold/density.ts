import type { ReadableStorage } from '../../../app/language.ts'
import type { Density } from './folds.ts'

/**
 * **«فشرده», remembered — and only it** (UX-11 item 15, his answer of 2026-11-22; D-1064, amending D-209). A day still
 * opens folded, always, unless his last choice of the three was compact: then every day opens compact. «باز کردن همه»
 * and «جمع کردن همه» take the key away, so nothing else is ever remembered. A preference of this browser, as the day's
 * order is (`cardOrder.ts`); never a `hamrah.cards*` key (`e2e/fold.spec.ts` holds that none is written). Storage that
 * throws — a private window, blocked site data — reads as folded, never an error.
 */
export const DENSITY_STORAGE_KEY = 'hamrah.dayDensity'

/** Just enough of `Storage` to write one key or take it away. Structural, so the test needs no DOM. */
export interface DensityStorage {
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

/** The density a day opens with: compact if that was the last choice, else folded (D-209). */
export function readDensity(storage: () => ReadableStorage): 'folded' | 'compact' {
  try {
    return storage().getItem(DENSITY_STORAGE_KEY) === 'compact' ? 'compact' : 'folded'
  } catch {
    return 'folded'
  }
}

/** False when the browser refused it — the cards still change, the choice is just not remembered. */
export function writeDensity(storage: () => DensityStorage, density: Density): boolean {
  try {
    if (density === 'compact') storage().setItem(DENSITY_STORAGE_KEY, 'compact')
    else storage().removeItem(DENSITY_STORAGE_KEY)
    return true
  } catch {
    return false
  }
}
