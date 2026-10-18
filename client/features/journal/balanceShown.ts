import type { ReadableStorage, WritableStorage } from '../../app/language.ts'

/**
 * **Whether the balance tile shows its figures** (FIELD-1A item 4, D-576) — the eye beside the tile's title. A
 * preference of this browser, not of the journal (D-145): hidden on the laptop he shares a screen from, shown on his
 * own. Shown unless this browser said otherwise; storage that throws — a private window, blocked site data — reads as
 * shown and writes as nothing, never as an error.
 */
export const BALANCE_STORAGE_KEY = 'hamrah.balance'

export function readBalanceShown(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(BALANCE_STORAGE_KEY) !== 'hidden'
  } catch {
    return true
  }
}

/** False when the browser refused it — the tile still changes, it just will not be remembered. */
export function writeBalanceShown(storage: () => WritableStorage, shown: boolean): boolean {
  try {
    storage().setItem(BALANCE_STORAGE_KEY, shown ? 'shown' : 'hidden')
    return true
  } catch {
    return false
  }
}
