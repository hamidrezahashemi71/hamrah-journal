import { createContext, useCallback, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import { DAY_CHANGED } from '../../app/dayChanged.ts'
import { MOOD_CHANGED } from '../day-mood/api.ts'
import { DAY_RULES_CHANGED, readDayRulesToday } from './api.ts'
import { DayRulesContext, revealKey, rulesDay, type DayRulesState } from './dayRules.ts'
import { countReveal } from './reveals.ts'
import { veilPinnedOff } from './veil.ts'

/** How often the rules are read again while he works: the rollover clears the gate by this, and by nothing else. */
const REFRESH_MS = 60_000

type Read = { readonly accountId: string; readonly status: 'loading' | 'ready' | 'failed'; readonly today: DayRulesToday | null }

type Looks = readonly [ReadonlySet<string>, Dispatch<SetStateAction<ReadonlySet<string>>>]

/**
 * The looks he took this session, held by the outermost provider and shared with every one inside it (`AccountRules`,
 * D-1144): a look is one account's on one day, wherever he took it — so the eye on «آمار» and the header's agree.
 */
const LooksContext = createContext<Looks | null>(null)

/**
 * **Reads today's day rules for the account on screen, for every view under it** (GREEN-2, D-666). Again when he sets
 * a mood, when «قوانین روز» is saved, on every write the bus announces (UX-7 item 4), when the window comes back into
 * view, and once a minute — one mechanism, so the
 * broker's rollover reopens the day within a minute of it, with no timer of its own (scope-warden's cut, D-670).
 *
 * A read that fails keeps the last answer: a banner that vanished on a dropped request would say the day was open.
 */
export function DayRulesProvider({ accountId, children }: { accountId: string | null; children: ReactNode }) {
  const [read, setRead] = useState<Read | null>(null)
  const shared = useContext(LooksContext)
  const [ownRevealed, setOwnRevealed] = useState<ReadonlySet<string>>(() => new Set())
  const own = useMemo<Looks>(() => [ownRevealed, setOwnRevealed], [ownRevealed])
  const [revealed, setRevealed] = shared ?? own
  const [unveiled] = useState(() => veilPinnedOff(() => window.localStorage))

  useEffect(() => {
    if (accountId === null) return
    let controller = new AbortController()
    const load = (): void => {
      controller.abort()
      controller = new AbortController()
      const { signal } = controller
      readDayRulesToday(accountId, signal)
        .then((today) => { setRead({ accountId, status: 'ready', today }) })
        .catch(() => {
          if (signal.aborted) return
          setRead((last) => (last?.accountId === accountId && last.status === 'ready' ? last : { accountId, status: 'failed', today: null }))
        })
    }
    const onVisible = (): void => { if (document.visibilityState === 'visible') load() }
    load()
    window.addEventListener(MOOD_CHANGED, load)
    window.addEventListener(DAY_RULES_CHANGED, load)
    window.addEventListener(DAY_CHANGED, load)
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(load, REFRESH_MS)
    return () => {
      controller.abort()
      window.removeEventListener(MOOD_CHANGED, load)
      window.removeEventListener(DAY_RULES_CHANGED, load)
      window.removeEventListener(DAY_CHANGED, load)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
    }
  }, [accountId])

  const mine = read !== null && read.accountId === accountId ? read : null
  const day = rulesDay(mine?.today ?? null)
  const reveal = useCallback(() => {
    if (accountId === null) return
    const key = revealKey(accountId, day)
    setRevealed((keys) => new Set([...keys, key]))
    countReveal(() => window.localStorage, accountId, day)
  }, [accountId, day])
  const hide = useCallback(() => {
    if (accountId === null) return
    const key = revealKey(accountId, day)
    setRevealed((keys) => new Set([...keys].filter((one) => one !== key)))
  }, [accountId, day])

  const value = useMemo<DayRulesState>(() => ({
    accountId,
    status: mine?.status ?? 'loading',
    today: mine?.today ?? null,
    unveiled,
    revealed,
    reveal,
    hide,
  }), [accountId, mine, unveiled, revealed, reveal, hide])
  const provided = <DayRulesContext value={value}>{children}</DayRulesContext>
  return shared === null ? <LooksContext value={own}>{provided}</LooksContext> : provided
}
