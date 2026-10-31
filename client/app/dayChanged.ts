import { useEffect, useEffectEvent } from 'react'

/**
 * **One event for "what the day view reads has changed" — the write bus** (UX-7 item 4, D-845).
 *
 * Every write that can change what the day view shows — a card, an instrument, the day sync, a setting, the day's
 * context or mood — says so here once it is answered (`announceDayChanged`, called by the API function that made it,
 * so no caller can forget), and every read the day view makes listens (`useResource(…, { refetch: 'on-day-change' })`)
 * and reads again. The guard's poll says so too when it sees the server change something by itself (`guardChangeOf`).
 * No page reload is ever the way to see a write.
 *
 * Not a cache and not a store (D-036 stands): nothing is kept here, nothing is keyed, nothing decides what is stale —
 * one event, and every listener re-reads. A second announce in the same task is the same re-read (React batches the
 * state it sets), so a caller that also announces costs nothing.
 */
export const DAY_CHANGED = 'hamrah:day-changed'

export function announceDayChanged(): void {
  window.dispatchEvent(new Event(DAY_CHANGED))
}

/** A write's answer, announced once it is answered — a refused write throws first and announces nothing. */
export async function announced<T>(write: Promise<T>): Promise<T> {
  const answer = await write
  announceDayChanged()
  return answer
}

/** Calls `listener` on each announce while the component is mounted. */
export function useOnDayChanged(listener: () => void): void {
  const heard = useEffectEvent(listener)
  useEffect(() => {
    const onChanged = (): void => { heard() }
    window.addEventListener(DAY_CHANGED, onChanged)
    return () => {
      window.removeEventListener(DAY_CHANGED, onChanged)
    }
  }, [])
}
