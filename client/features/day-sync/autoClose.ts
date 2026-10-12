import { useEffect, useRef, useState } from 'react'

import type { DaySyncAnswer } from '../../../server/http/day-sync.ts'

/**
 * **A sync panel with nothing in it closes by itself** (UX-5 item B1, D-501) — ten seconds after it has said so, unless
 * he touches it. He opens the day sync to check, most days there is nothing new, and the panel then sat open over the
 * day until he closed it by hand.
 *
 * Two halves: what "nothing" means, which is pure and tested (`autoClose.test.ts`), and the timer, which is the
 * browser's and is held by `day-sync.spec.ts` with a clock it controls.
 *
 * Nothing moves on the way out — the panel is simply gone, as it is when he presses Close — so there is no animation
 * for `prefers-reduced-motion` to switch off, and no countdown to read (`scope-warden`'s cut: no extra line, no string).
 */
export const AUTO_CLOSE_MS = 10_000

/**
 * **Whether the preview offers him nothing at all**: MetaTrader was read, the proposal was made, and it holds no row
 * to write, no row refused, no plan to close, no stop to fill and no plan to link — and the clock was measured by this
 * read, so there is no notice about an assumed one to read either.
 *
 * Anything else stays open: a terminal that is not running, an answer that cannot be read, a refusal, the one-time
 * question about linking the account. Those are things to read or to answer, not an empty panel.
 */
export function offersNothing(answer: DaySyncAnswer | null | undefined): boolean {
  if (answer === null || answer === undefined || answer.reading.state !== 'present') return false
  const proposal = answer.proposal
  if (proposal === null || !proposal.ok || proposal.clock_from !== null) return false
  return proposal.rows.length + proposal.refused.length + proposal.closures.length + proposal.stops.length + proposal.plan_links.length === 0
}

/**
 * Calls `onClose` once, `AUTO_CLOSE_MS` after `armed` became true — and never, once the returned `touched` has been
 * called. A touch is for good: a panel he has interacted with is his to close, even if he then reads again and it is
 * empty once more.
 *
 * `onClose` is read through a ref, so a parent that re-renders with a new function does not restart the ten seconds.
 */
export function useAutoClose(armed: boolean, onClose: () => void): () => void {
  const [touched, setTouched] = useState(false)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    if (!armed || touched) return undefined
    const timer = window.setTimeout(() => { close.current() }, AUTO_CLOSE_MS)
    return () => { window.clearTimeout(timer) }
  }, [armed, touched])
  return () => { setTouched(true) }
}
