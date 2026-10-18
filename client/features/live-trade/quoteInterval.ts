import { useCallback, useState } from 'react'

import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import { intervalOf, type IntervalMs } from './livePoll.ts'

/**
 * **How often an open #trade card reads MetaTrader once «قیمت لحظه‌ای» is pressed** (FIELD-1B, D-578) — Settings →
 * «قیمت لحظه‌ای». A preference of this browser, as the theme is (D-145): the phone and the laptop may differ, and it is
 * in no journal and no backup. Storage that throws reads as the default and writes as nothing, never as an error.
 */
export const QUOTE_INTERVAL_STORAGE_KEY = 'hamrah.quoteInterval'

const local = (): Storage => window.localStorage

export function readQuoteInterval(storage: () => ReadableStorage = local): IntervalMs {
  try {
    return intervalOf(storage().getItem(QUOTE_INTERVAL_STORAGE_KEY))
  } catch {
    return intervalOf(null)
  }
}

/** False when the browser refused it — the choice holds for this page, it just will not be remembered. */
export function writeQuoteInterval(interval: IntervalMs, storage: () => WritableStorage = local): boolean {
  try {
    storage().setItem(QUOTE_INTERVAL_STORAGE_KEY, String(interval))
    return true
  } catch {
    return false
  }
}

/** The Settings control's state: read once, written on each choice. */
export function useQuoteInterval(): readonly [IntervalMs, (interval: IntervalMs) => void] {
  const [interval, setChosen] = useState(() => readQuoteInterval())
  const choose = useCallback((next: IntervalMs) => {
    setChosen(next)
    writeQuoteInterval(next)
  }, [])
  return [interval, choose]
}
