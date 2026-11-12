import { useRef, type MouseEvent, type PointerEvent } from 'react'

import { clickOpensCard } from './cardClick.ts'

/**
 * **A press that moved is a drag, never the click that reads a card** (UX-8 B2, the owner's item of 2026-11-04, D-981).
 *
 * READ-1 opens the read screen on a click on a card's surface; LIVE-1 AMENDMENT A drags a card by its kind chip. In the
 * browser a press with a small move — under the browser's own drag threshold — starts no drag and still ends in a
 * `click`, so the read screen opened over the card he meant to drag (reproduced in Chromium: 2–4 px). Now the surface
 * remembers where the pointer went down, and a click that ended `PRESS_MOVE_PX` or more from there opens nothing. A
 * press and release in place is still the click that reads; a full drag still attaches; the keyboard's «خواندن» and
 * the «…» menu are untouched.
 */
export const PRESS_MOVE_PX = 3

interface Point {
  readonly x: number
  readonly y: number
}

/** Whether a press is the click: no pointer-down seen (a click the keyboard made), or one that moved under the threshold. */
export function pressIsAClick(down: Point | null, up: Point): boolean {
  return down === null || Math.hypot(up.x - down.x, up.y - down.y) < PRESS_MOVE_PX
}

type Handlers = { onPointerDown: (event: PointerEvent) => void; onPointerUp: (event: PointerEvent) => void; onClick: (event: MouseEvent) => void }

/**
 * The surface's handlers for one card — measured from the pointer-down to the pointer-up, both pointer events: a
 * `click`'s own coordinates are whole pixels in Chromium while a pointer event's are fractional, and mixing them read a
 * 3.6-px press as 2.75 px (seen in the attach spec, LTR). The click is only the moment of the decision.
 */
export function usePressToRead(): (read: () => void) => Handlers {
  const press = useRef<{ down: Point | null; up: Point | null }>({ down: null, up: null })
  return (read) => ({
    onPointerDown: (event) => { press.current = { down: { x: event.clientX, y: event.clientY }, up: null } },
    onPointerUp: (event) => { press.current = { ...press.current, up: { x: event.clientX, y: event.clientY } } },
    onClick: (event) => {
      const { down, up } = press.current
      press.current = { down: null, up: null }
      if (pressIsAClick(down, up ?? { x: event.clientX, y: event.clientY }) && clickOpensCard(event.target, window.getSelection())) read()
    },
  })
}
