import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * **A panel opened from a sticky bar, rendered below it, in the page's flow** (UX-1 item 6, D-369).
 *
 * The sync preview and the fill panel used to render *inside* the sticky day bar, so a tall one (three cancelled
 * orders) made the bar itself tall, and the cards scrolled underneath it out of reach. A portal into a slot the bar
 * renders after itself keeps each control owning its own open state and its own read, while the panel itself is
 * ordinary content: it scrolls away like a card, and every card below it can be reached.
 *
 * With no slot provided (a bar that has none), the panel renders where it is — the old behaviour, never nothing.
 */
const BarSlot = createContext<HTMLElement | null>(null)

export const BarSlotProvider = BarSlot.Provider

export function BelowBar({ children }: { children: ReactNode }) {
  const slot = useContext(BarSlot)
  const ref = useRef<HTMLDivElement>(null)

  /**
   * Opened while scrolled deep into the day, the panel's place is above the viewport: bring its top to just under
   * whatever is sticky over it — measured, since the bars wrap — and no further.
   */
  useLayoutEffect(() => {
    const panel = ref.current
    if (panel === null) return
    const covered = coveredHeight(panel)
    const top = panel.getBoundingClientRect().top
    if (top < covered) window.scrollBy({ top: top - covered })
  }, [])

  const content = <div ref={ref}>{children}</div>
  return slot === null ? content : createPortal(content, slot)
}

/** The lowest bottom edge of the page's sticky bars (`data-sticky-bar`): what would hide the panel's top. */
function coveredHeight(panel: HTMLElement): number {
  let bottom = 0
  for (const bar of document.querySelectorAll<HTMLElement>('[data-sticky-bar]')) {
    if (bar.contains(panel)) continue
    bottom = Math.max(bottom, bar.getBoundingClientRect().bottom)
  }
  return bottom
}
