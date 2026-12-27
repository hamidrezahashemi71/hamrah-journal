import { useEffect, useState } from 'react'

/** How often a line that says an age or a passed time looks at the clock: the guard's own beat. */
const LOOK_MS = 5_000

/** The clock, in milliseconds, for lines that must not stand still while a form or a row stays open (SCAN-2, D-1271). */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => { setNow(Date.now()) }, LOOK_MS)
    return () => { window.clearInterval(timer) }
  }, [])
  return now
}
