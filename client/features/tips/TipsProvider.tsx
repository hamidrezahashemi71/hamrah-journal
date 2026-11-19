import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react'

import { themeOf } from '../../../shared/theme.ts'
import type { ShownTip, TipPresence, TipResponse, TipsToday } from '../../../shared/tips/wire.ts'
import { DAY_CHANGED } from '../../app/dayChanged.ts'
import { isDialogOpen } from '../../app/dialogOpen.ts'
import { MOOD_CHANGED } from '../day-mood/api.ts'
import { answerTip, lookTips, readTips } from './api.ts'

/**
 * **Today's tips, for every view** (MENTOR-1B) — beside `DayRulesProvider`, for the same account, so the day page's slots
 * and its side column read one source. It reads on open, after every write, on a mood, when the page comes back into
 * view and every minute, as the day's rules do; **a read is a GET**, and only when it says a tip is due does the page
 * send its one POST, the look that writes it — so a page that shows no tip sends nothing but GETs.
 *
 * Each read carries the page's presence: whether a dialog is open — every order he enters in the journal is one (the
 * plan form, «ارسال», the calculator) — and the theme the window should wear. A dialog opening or closing, or the theme
 * changing, reads at once; while one stays open it reads every 20 s, so the server's hold (`hold.ts`) is renewed and
 * lapses 30 s after a tab goes quiet. A failed read keeps the tips drawn: a tip is a voice, and silence is allowed.
 */
interface TipsValue {
  readonly day: string | null
  readonly tips: readonly ShownTip[]
  readonly answer: (tip: ShownTip, response: TipResponse) => Promise<void>
}

const TipsContext = createContext<TipsValue | null>(null)

/** Null outside the provider (the simulator's player, a test render): a slot then draws nothing. */
export function useTips(): TipsValue | null {
  return use(TipsContext)
}

const REFRESH_MS = 60_000
const BUSY_RENEW_MS = 20_000

/** Whether any dialog of the app is open — a native `<dialog>` is how every one of them is drawn (DS §3 Dialog). */
const presenceNow = (): TipPresence => ({
  busy: isDialogOpen(document),
  // The page's theme as the window should wear it — any of the list (D-1021); an unwritten attribute is dark's `:root`.
  theme: themeOf(document.documentElement.dataset.theme) ?? 'dark',
})

export function TipsProvider({ accountId, children }: { accountId: string | null; children: ReactNode }) {
  const [today, setToday] = useState<{ readonly accountId: string; readonly read: TipsToday } | null>(null)

  useEffect(() => {
    if (accountId === null) return
    let controller = new AbortController()
    let presence = presenceNow()
    const read = (): void => {
      controller.abort()
      controller = new AbortController()
      const { signal } = controller
      readTips(accountId, presence, signal)
        .then(async (answer) => (answer.pending ? lookTips(accountId, signal) : answer))
        .then((answer) => { setToday({ accountId, read: answer }) })
        .catch(() => undefined)
    }
    const onVisible = (): void => { if (document.visibilityState === 'visible') read() }
    const onDom = (): void => {
      const now = presenceNow()
      if (now.busy === presence.busy && now.theme === presence.theme) return
      presence = now
      read()
    }
    const observer = new MutationObserver(onDom)
    observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'data-theme'] })
    read()
    window.addEventListener(DAY_CHANGED, read)
    window.addEventListener(MOOD_CHANGED, read)
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(read, REFRESH_MS)
    const renew = window.setInterval(() => { if (presence.busy) read() }, BUSY_RENEW_MS)
    return () => {
      controller.abort()
      observer.disconnect()
      window.removeEventListener(DAY_CHANGED, read)
      window.removeEventListener(MOOD_CHANGED, read)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
      window.clearInterval(renew)
    }
  }, [accountId])

  const mine = today !== null && today.accountId === accountId ? today.read : null
  const value = useMemo<TipsValue>(() => ({
    day: mine?.day ?? null,
    tips: mine?.tips ?? [],
    answer: (tip, response) => answerTip(tip.impression_id, response),
  }), [mine])
  return <TipsContext value={value}>{children}</TipsContext>
}
