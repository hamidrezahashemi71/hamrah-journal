import { useRef, type TouchEvent } from 'react'

import { dayStepOf } from '../cards/keymap.ts'

/**
 * **A horizontal swipe on the day view moves one day** (WRAP-1 item 7, owner's brief 2026-10-14). Pure: the finger's
 * travel and the layout's direction in, a step out.
 *
 * - **At least 60 px, and mostly sideways** — more than twice as far across as down — so reading down a day by touch
 *   never turns a page.
 * - **It drags the strip** (the plan dialog's ruling): the finger pulling the content one way brings in the day that
 *   lies on the other side, as the tabs lie on screen — so in Farsi a swipe to the left goes back a day.
 */
export const SWIPE_MIN_PX = 60

export function swipeStepOf(dx: number, dy: number, direction: 'ltr' | 'rtl'): 1 | -1 | null {
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) <= 2 * Math.abs(dy)) return null
  // Pulling the content left brings in what lies to its right — what the → key moves to.
  return dayStepOf(dx < 0 ? 'ArrowRight' : 'ArrowLeft', direction)
}

/** Where a swipe never starts: a box he types in, a modal, or anything that scrolls or drags on its own. */
const NOT_A_SWIPE = 'input, textarea, select, [contenteditable="true"], dialog, [role="tablist"], [data-no-swipe]'

/**
 * The impure half: touch events, not pointer events, because a pointer that the browser takes for a pan is
 * cancelled before it ends, and the swipe would never be seen. No touch, no handlers fire: a mouse never swipes.
 */
export function useDaySwipe(onStep: ((step: 1 | -1) => void) | undefined) {
  const start = useRef<{ x: number; y: number } | null>(null)

  return {
    onTouchStart(event: TouchEvent<HTMLElement>) {
      const touch = event.touches[0]
      const target = event.target instanceof Element ? event.target : null
      start.current = event.touches.length !== 1 || touch === undefined || target?.closest(NOT_A_SWIPE) != null ? null : { x: touch.clientX, y: touch.clientY }
    },
    onTouchEnd(event: TouchEvent<HTMLElement>) {
      const from = start.current
      const touch = event.changedTouches[0]
      start.current = null
      if (from === null || touch === undefined || onStep === undefined) return
      const step = swipeStepOf(touch.clientX - from.x, touch.clientY - from.y, document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr')
      if (step !== null) onStep(step)
    },
  }
}
