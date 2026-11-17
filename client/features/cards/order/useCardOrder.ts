import { useSyncExternalStore } from 'react'

import type { CardOrder } from '../../../../shared/attach/thread.ts'
import { readCardOrder, writeCardOrder } from './cardOrder.ts'

/**
 * **One order, read by three** (UX-10A item 2, D-1015): the list (`CardList`), the read screen's ←/→ (`walkOrder`) and the
 * toggle beside the filter — so a press turns all three at once, and another tab follows on its `storage` event. A press
 * the browser would not store still turns this page, for its life.
 */
const CHANGED = 'hamrah:card-order'
let unsaved: CardOrder | null = null

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener(CHANGED, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(CHANGED, onChange)
    window.removeEventListener('storage', onChange)
  }
}

export function useCardOrder(): CardOrder {
  return useSyncExternalStore(subscribe, () => unsaved ?? readCardOrder(() => window.localStorage), () => 'newest')
}

export function setCardOrder(order: CardOrder): void {
  unsaved = writeCardOrder(() => window.localStorage, order) ? null : order
  window.dispatchEvent(new Event(CHANGED))
}
