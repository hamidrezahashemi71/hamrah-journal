import { useCallback, useState } from 'react'

import { browserTimeZone } from '../../../shared/sessions/zone-clock.ts'
import type { ReadableStorage, WritableStorage } from '../../app/language.ts'

/**
 * **His own clock beside the broker's** (WRAP-3-LIVE item 2, D-763) — Settings → «نمایش ساعت محلی», on by default. The
 * journal and MetaTrader speak broker time (UTC+3, half an hour behind Tehran), and on the first live day he was
 * translating clocks in his head through a news window. A preference of this browser, as the theme and the quote
 * interval are (D-145, D-578): in no journal and no backup. Storage that throws reads as on and writes as nothing.
 *
 * The figures are never guessed here: a card's local time is its own `occurred_at` — the instant the server placed
 * with the account's measured clock (D-348) — and the news line's is the server's own. Off, only the broker's shows.
 */
export const LOCAL_CLOCK_STORAGE_KEY = 'hamrah.localClock'

export type LocalClock = 'shown' | 'hidden'

const local = (): Storage => window.localStorage

export function readLocalClock(storage: () => ReadableStorage = local): LocalClock {
  try {
    return storage().getItem(LOCAL_CLOCK_STORAGE_KEY) === 'hidden' ? 'hidden' : 'shown'
  } catch {
    return 'shown'
  }
}

/** False when the browser refused it — the choice holds for this page, it just will not be remembered. */
export function writeLocalClock(choice: LocalClock, storage: () => WritableStorage = local): boolean {
  try {
    storage().setItem(LOCAL_CLOCK_STORAGE_KEY, choice)
    return true
  } catch {
    return false
  }
}

/** Read once per mount — a page reached from Settings mounts again — and written on each choice. */
export function useLocalClock(): readonly [LocalClock, (choice: LocalClock) => void] {
  const [choice, setChosen] = useState(() => readLocalClock())
  const choose = useCallback((next: LocalClock) => {
    setChosen(next)
    writeLocalClock(next)
  }, [])
  return [choice, choose]
}

/** His clock's name: «تهران» in Tehran's zone, «محلی» in any other — never a zone the browser does not report. */
export type ZoneName = 'tehran' | 'local'

export function zoneNameOf(timeZone: string | undefined): ZoneName {
  return timeZone === 'Asia/Tehran' ? 'tehran' : 'local'
}

export const browserZoneName = (): ZoneName => zoneNameOf(browserTimeZone())
