import { useEffect, useState } from 'react'

const SECOND_MS = 1_000

/**
 * **Milliseconds to the next whole second** — 1000 on a whole second, never 0: on the simulator's page every read of the
 * clock IS a whole second (its `Date` moves in whole minutes, D-735), and a 0 would spin the timer (CLOCK-1 §2.5).
 */
export function msToNextSecond(nowMs: number): number {
  return SECOND_MS - (((nowMs % SECOND_MS) + SECOND_MS) % SECOND_MS)
}

/**
 * **The instant, once a second, on the second** (CLOCK-1 C2, D-1167) — `useMinuteNow`'s shape at a second's step: each tick
 * set for the next whole second, so the face steps when the wall clock does; a tab woken from sleep reads the clock again
 * at once. Its state lives in the one component that reads it — the day's clock — so nothing else re-renders, and it is
 * mounted only while that clock is drawn: no timer when the start column is not.
 */
export function useSecondNow(): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const schedule = (): void => {
      timer = setTimeout(() => {
        setNow(Date.now())
        schedule()
      }, msToNextSecond(Date.now()))
    }
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') setNow(Date.now())
    }
    schedule()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return now
}
