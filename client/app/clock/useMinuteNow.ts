import { useEffect, useState } from 'react'

const MINUTE_MS = 60_000

/**
 * **The instant, once a minute, on the minute** (FIELD-3, D-636) — the one clock the sessions read. Each tick is set for
 * the next whole minute, so a countdown changes when the wall clock does, and a tab woken from sleep reads the clock
 * again at once rather than waiting out a timer the machine paused. The instant is an argument everywhere below it;
 * the end-to-end tests drive this through Playwright's clock.
 */
export function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const schedule = (): void => {
      timer = setTimeout(() => {
        setNow(Date.now())
        schedule()
      }, MINUTE_MS - (Date.now() % MINUTE_MS))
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
