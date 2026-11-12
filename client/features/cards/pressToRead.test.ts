import { describe, expect, it } from 'vitest'

import { PRESS_MOVE_PX, pressIsAClick } from './pressToRead.ts'

/**
 * **A press that moved is a drag, never the click that reads a card** (UX-8 B2, D-981; no DOM layer here, D-034 — the
 * surface's `clickOpensCard` check is the browser's, held by `card-interaction.spec.ts`). Reproduced in Chromium before
 * the fix: a press on the kind chip moved 2–4 px and released opened the read screen. Red-proof, this file alone: the
 * threshold taken out (every press a click) — the moved cases went red.
 */
describe('pressIsAClick', () => {
  const at = { x: 100, y: 200 }

  it('a press released where it went down, or a hand’s jitter under the threshold, is the click', () => {
    expect(pressIsAClick(at, at)).toBe(true)
    expect(pressIsAClick(at, { x: 102, y: 200 })).toBe(true)
  })

  it('a press that moved the threshold or more is a drag — the 3-4 px case that opened the read screen too', () => {
    expect(PRESS_MOVE_PX).toBe(3)
    expect(pressIsAClick(at, { x: 103, y: 200 })).toBe(false)
    expect(pressIsAClick(at, { x: 103, y: 202 })).toBe(false)
    expect(pressIsAClick(at, { x: 140, y: 120 })).toBe(false)
  })

  it('a click no pointer went down for — one the keyboard made — is the click', () => {
    expect(pressIsAClick(null, at)).toBe(true)
  })
})
