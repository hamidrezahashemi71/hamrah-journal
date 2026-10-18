import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import type { Reminder, ReminderView } from '../../../shared/schemas/reminder.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { readReminders } from './api.ts'
import { nextReadIn, ringsToShow } from './browserRings.ts'
import { REMINDER_WORDS } from './locale/index.ts'
import { pageNotifications, showRings, shownStore } from './notifier.ts'

/**
 * **His open reminders, read once above every page** (FIELD-1C, D-587, D-588) — the sidebar's list, a note's bell and
 * its form all draw from this one list, and every write answers the whole list again (`replace`).
 *
 * Read on arriving, after a restore (`journal`), when the tab is shown again, and **once by one timer** just after the
 * soonest browser reminder's time (`nextReadIn`) — the plan dialog's Q2: not a poller; with nothing waiting there is
 * no timer at all. Each read shows the browser notifications of the rings the server stamped since, once per browser,
 * and only when he allowed them.
 */
export interface RemindersState {
  readonly list: readonly ReminderView[]
  /** The open reminder of a card, or null. */
  readonly ofCard: (cardId: string) => Reminder | null
  /** The server's answer to a write: the whole open list. */
  readonly replace: (list: readonly ReminderView[]) => void
  readonly reload: () => void
}

const RemindersContext = createContext<RemindersState>({ list: [], ofCard: () => null, replace: () => undefined, reload: () => undefined })

export const useReminders = (): RemindersState => use(RemindersContext)

export function RemindersProvider({ journal, children }: { journal: number; children: ReactNode }) {
  const words = useWords(REMINDER_WORDS)
  const [list, setList] = useState<readonly ReminderView[]>([])
  const [nonce, setNonce] = useState(0)
  const shown = useRef(shownStore(() => window.localStorage))
  const reload = useCallback(() => { setNonce((count) => count + 1) }, [])

  useEffect(() => {
    const controller = new AbortController()
    readReminders(controller.signal).then(setList).catch(() => {
      // A list that could not be read is the last one read: no bell is drawn from a guess, and the next read corrects it.
    })
    return () => { controller.abort() }
  }, [journal, nonce])

  useEffect(() => {
    const shownAgain = (): void => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', shownAgain)
    return () => { document.removeEventListener('visibilitychange', shownAgain) }
  }, [reload])

  // Each new list: show its new rings, then wait — once — until just after the next time to come.
  useEffect(() => {
    const now = new Date()
    showRings(ringsToShow(list, now, shown.current.keys()), pageNotifications(), words.notification, shown.current)
    const wait = nextReadIn(list, now)
    if (wait === null) return undefined
    const timer = window.setTimeout(reload, wait)
    return () => { window.clearTimeout(timer) }
  }, [list, reload, words.notification])

  const value = useMemo<RemindersState>(() => ({
    list,
    ofCard: (cardId) => list.find((view) => view.reminder.card_id === cardId)?.reminder ?? null,
    replace: setList,
    reload,
  }), [list, reload])
  return <RemindersContext value={value}>{children}</RemindersContext>
}
