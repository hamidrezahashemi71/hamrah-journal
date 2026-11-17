import type { CardOrder } from '../../../../shared/attach/thread.ts'
import type { ReadableStorage, WritableStorage } from '../../../app/language.ts'

/**
 * **The day's order, newest first unless he turned it** (UX-10A item 2, D-1015) — a preference of this browser, as the
 * day status's fold is (D-809). Newest first on a fresh browser (his brief). Storage that throws — a private window,
 * blocked site data — reads as newest, never an error. A plain module, so the e2e harness can read the key
 * (`HARNESS_PINS`); the hook that follows it is `useCardOrder.ts`.
 */
export const CARD_ORDER_STORAGE_KEY = 'hamrah.dayOrder'

export function readCardOrder(storage: () => ReadableStorage): CardOrder {
  try {
    return storage().getItem(CARD_ORDER_STORAGE_KEY) === 'oldest' ? 'oldest' : 'newest'
  } catch {
    return 'newest'
  }
}

/** False when the browser refused it — the order still turns, it just will not be remembered. */
export function writeCardOrder(storage: () => WritableStorage, order: CardOrder): boolean {
  try {
    storage().setItem(CARD_ORDER_STORAGE_KEY, order)
    return true
  } catch {
    return false
  }
}
