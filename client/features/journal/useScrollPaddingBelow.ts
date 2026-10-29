import { useEffect } from 'react'

/**
 * **What scrolls into view lands below the sticky stack, not under it** (UX-6A, D-809): the page's
 * `scroll-padding-block-start` is the month header's height (`offset`, measured by `useStickyOffset`) plus the day's
 * controls bar under it. A focus step, a jump to a card, or `scrollIntoView` then stops where the card is seen — it
 * mattered once «وضعیت روز», open, made the sticky header tall. Re-measured when the bar wraps; cleared on leaving the
 * day, so no other page inherits it.
 */
export function useScrollPaddingBelow(bar: HTMLElement | null, offset: number): void {
  useEffect(() => {
    if (bar === null) return
    const root = document.documentElement
    const apply = (): void => { root.style.scrollPaddingBlockStart = `${String(offset + bar.getBoundingClientRect().height)}px` }
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(bar)
    return () => {
      observer.disconnect()
      root.style.scrollPaddingBlockStart = ''
    }
  }, [bar, offset])
}
