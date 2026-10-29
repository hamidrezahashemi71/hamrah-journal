import { useEffect, useRef, useState, type RefObject } from 'react'

/**
 * **How tall the sticky header is right now**, in pixels — what the day's controls stick beneath (day 17 §4).
 *
 * A measurement rather than a constant, because the header **wraps**: inside the 600px column a long month label,
 * its Jalali range and a six-figure balance drop the balance onto a second line (`MonthHeader.module.css`), and the
 * height also moves with the font size the browser is set to. A hardcoded offset would be right on his machine and
 * wrong on a wider window, a longer month name, or at 125% text — and the failure is silent: the controls sit under
 * the header, hiding the first row of the day, or float a gap below it.
 *
 * `ResizeObserver` rather than a resize listener: the header changes height when its *content* wraps, which no
 * window event reports. Zero until the first measurement, which is one frame in which the bar sticks to the top of
 * the panel — the honest starting value, and nothing jumps into place from a wrong number.
 */
export function useStickyOffset(ref: RefObject<HTMLElement | null>): number {
  const [offset, setOffset] = useState(0)

  useEffect(() => {
    const element = ref.current
    if (element === null) return

    const observer = new ResizeObserver(() => {
      setOffset(element.getBoundingClientRect().height)
    })
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [ref])

  return offset
}

/**
 * **The sticky stack with «وضعیت روز»** (UX-6A, D-809, owner's ruling): the top bar always sticks; the month header sticks
 * under it while the block is folded — the month and one line — and scrolls away with the page while it is open, so
 * nothing tall ever sits over the cards. `stickyOffset` is where the day's controls stick: under the top bar alone
 * while open, under both while folded. `toolbar` is where the header sticks.
 */
export function useStickyStack(statusOpen: boolean) {
  const toolbarRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const toolbar = useStickyOffset(toolbarRef)
  const header = useStickyOffset(headerRef)
  return { toolbarRef, headerRef, toolbar, stickyOffset: statusOpen ? toolbar : toolbar + header }
}
