import { useState } from 'react'

import type { ReadableStorage, WritableStorage } from '../../app/language.ts'

/**
 * **Whether «وضعیت روز» stands open** (UX-6A item 1, D-809) — a preference of this browser, as the balance eye is
 * (D-576, D-145). Open on a fresh browser, so nothing he has not folded is hidden; storage that throws — a private
 * window, blocked site data — reads as open and writes as nothing, never as an error.
 */
export const DAY_STATUS_STORAGE_KEY = 'hamrah.dayStatus'

export function readDayStatusOpen(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(DAY_STATUS_STORAGE_KEY) !== 'folded'
  } catch {
    return true
  }
}

/** False when the browser refused it — the block still folds, it just will not be remembered. */
export function writeDayStatusOpen(storage: () => WritableStorage, open: boolean): boolean {
  try {
    storage().setItem(DAY_STATUS_STORAGE_KEY, open ? 'open' : 'folded')
    return true
  } catch {
    return false
  }
}

/**
 * The fold, held by the page (`MonthPage`): it decides what sticks — folded, the month and one line stay on screen;
 * open, the whole block scrolls away with the page and the day's bar sticks to the top (owner's ruling, D-809).
 */
export function useDayStatusOpen(): readonly [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => readDayStatusOpen(() => window.localStorage))
  const change = (next: boolean): void => {
    writeDayStatusOpen(() => window.localStorage, next)
    setOpen(next)
  }
  return [open, change]
}
