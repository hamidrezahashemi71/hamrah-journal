import { useCallback, useEffect, useRef, useState } from 'react'

import { parseRoute, routeToHash } from '../../app/routes.ts'
import { leaveAsks } from './categorySave.ts'

/** One address one way: `#/settings` and `#/settings/account` are the same place, not a move between two. */
const placeOf = (hash: string): string => routeToHash(parseRoute(hash))

/**
 * **«ذخیره نشده — بروم؟» before any way out** (UX-6B, D-819) — another category, another account, a sidebar item, the
 * back button: every one of them is a change of the address, so one listener asks for all of them. It puts the address
 * back (`replaceState`, which fires nothing) until he answers; the router then reads the old address and nothing moves.
 * «بروم» goes, once, to where he was going. A reload or a closed tab gets the browser's own question.
 *
 * **On `popstate` as well as `hashchange`, both in the capture phase**: a move fires `popstate` first, and the router's
 * store re-reads the address on any render — the back button's move was drawn before `hashchange` came, seen in e2e.
 * Answered at the first of the two, the second finds the address already back and is no move.
 */
export function useLeaveGuard(dirty: boolean): { readonly asking: boolean; readonly stay: () => void; readonly leave: () => void } {
  const [target, setTarget] = useState<string | null>(null)
  const here = useRef(window.location.hash)
  const confirmed = useRef<string | null>(null)
  const dirtyNow = useRef(dirty)
  useEffect(() => { dirtyNow.current = dirty }, [dirty])

  useEffect(() => {
    const onMove = (): void => {
      const to = window.location.hash
      const confirmedPlace = confirmed.current === null ? null : placeOf(confirmed.current)
      if (leaveAsks({ dirty: dirtyNow.current, from: placeOf(here.current), to: placeOf(to), confirmed: confirmedPlace })) {
        window.history.replaceState(window.history.state, '', here.current === '' ? window.location.pathname : here.current)
        setTarget(to)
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
    const onUnload = (event: BeforeUnloadEvent): void => { event.preventDefault() }
    window.addEventListener('beforeunload', onUnload)
    return () => { window.removeEventListener('beforeunload', onUnload) }
  }, [dirty])

  const stay = useCallback(() => { setTarget(null) }, [])
  const leave = useCallback(() => {
    if (target === null) return
    confirmed.current = target
    setTarget(null)
    window.location.hash = target
  }, [target])
  return { asking: target !== null, stay, leave }
}
