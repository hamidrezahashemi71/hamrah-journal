import { useCallback, useEffect, useRef, useState } from 'react'

import { holdLanguage } from '../../app/chooseLanguage.ts'
import { parseRoute, routeToHash } from '../../app/routes.ts'
import { leaveAsks } from './categorySave.ts'

/** One address one way: `#/settings` and `#/settings/account` are the same place, not a move between two. */
const placeOf = (hash: string): string => routeToHash(parseRoute(hash))

/** Where «بروم» goes: an address, or a language whose write was held (`chooseLanguage.ts`). */
type Pending = { readonly hash: string } | { readonly proceed: () => boolean }

/**
 * **«ذخیره نشده — بروم؟» before any way out** (UX-6B, D-819) — another category, another account, a sidebar item, the
 * back button: every one of them is a change of the address, so one listener asks for all of them. It puts the address
 * back (`replaceState`, which fires nothing) until he answers; the router then reads the old address and nothing moves.
 * «بروم» goes, once, to where he was going. A reload or a closed tab gets the browser's own question.
 *
 * **On `popstate` as well as `hashchange`, both in the capture phase**: a move fires `popstate` first, and the router's
 * store re-reads the address on any render — the back button's move was drawn before `hashchange` came, seen in e2e.
 * Answered at the first of the two, the second finds the address already back and is no move.
 *
 * **A language is a way out too** (DS-2 item 00, D-822): it reloads the page, and its write used to land before the
 * browser's question. While dirty this holds the language, so the same question comes first and «بروم» writes it;
 * the reload that follows is not asked about a second time.
 */
export function useLeaveGuard(dirty: boolean): { readonly asking: boolean; readonly stay: () => void; readonly leave: () => void } {
  const [target, setTarget] = useState<Pending | null>(null)
  const here = useRef(window.location.hash)
  const confirmed = useRef<string | null>(null)
  const released = useRef(false)
  const dirtyNow = useRef(dirty)
  useEffect(() => { dirtyNow.current = dirty }, [dirty])

  useEffect(() => {
    const onMove = (): void => {
      const to = window.location.hash
      const confirmedPlace = confirmed.current === null ? null : placeOf(confirmed.current)
      if (leaveAsks({ dirty: dirtyNow.current, from: placeOf(here.current), to: placeOf(to), confirmed: confirmedPlace })) {
        window.history.replaceState(window.history.state, '', here.current === '' ? window.location.pathname : here.current)
        setTarget({ hash: to })
        return
      }
      here.current = to
      confirmed.current = null
    }
    window.addEventListener('popstate', onMove, { capture: true })
    window.addEventListener('hashchange', onMove, { capture: true })
    return () => {
      window.removeEventListener('popstate', onMove, { capture: true })
      window.removeEventListener('hashchange', onMove, { capture: true })
    }
  }, [])

  useEffect(() => {
    if (!dirty) return
    const onUnload = (event: BeforeUnloadEvent): void => { if (!released.current) event.preventDefault() }
    window.addEventListener('beforeunload', onUnload)
    const release = holdLanguage((proceed) => { setTarget({ proceed }) })
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      release()
    }
  }, [dirty])

  const stay = useCallback(() => { setTarget(null) }, [])
  const leave = useCallback(() => {
    if (target === null) return
    setTarget(null)
    if ('proceed' in target) {
      // The reload comes after Telegram's answer, so this is set before it; a write the browser refused reloads nothing
      // and leaves the question in place.
      released.current = target.proceed()
      return
    }
    confirmed.current = target.hash
    window.location.hash = target.hash
  }, [target])
  return { asking: target !== null, stay, leave }
}
