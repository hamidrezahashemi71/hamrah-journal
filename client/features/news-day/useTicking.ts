import { useEffect, useState } from 'react'

/**
 * "Now", read again every 15 s — so the countdown moves while the page stays open. Its own file since UX-6A (D-809):
 * the news line and «وضعیت روز»'s folded line both count down by it.
 */
export function useTicking(): number {
  const [nowMs, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => { setNow(Date.now()) }, 15_000)
    return () => { window.clearInterval(timer) }
  }, [])
  return nowMs
}
