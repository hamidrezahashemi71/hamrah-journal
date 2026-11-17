import { describe, expect, it } from 'vitest'

import { canStepBack, STEPS_KEPT, stepsAfter } from './back.ts'

/**
 * **The back icon's two paths** (UX-10A item 5, D-1015): after a move inside the app it steps back; on a tab opened
 * straight onto a page — or after the landing's own rewrite — it goes to the journal, never out of the app. Red-proof,
 * against this file alone: a replaced entry pushed instead of replacing — the landing case red.
 */
const walk = (moves: readonly (readonly [string, boolean])[]): string[] =>
  moves.reduce<string[]>((steps, [hash, replaced]) => stepsAfter(steps, hash, replaced), [])

describe('the back icon’s steps', () => {
  it('a tab opened straight onto a page has nowhere inside the app to step back to', () => {
    expect(canStepBack(walk([['#/stats', false]]))).toBe(false)
  })

  it('the landing’s rewrite of #/ replaces it — the journal is the first page, not the second', () => {
    const steps = walk([['', false], ['#/accounts/a/2026-11?day=2026-11-17', true]])
    expect(steps).toEqual(['#/accounts/a/2026-11?day=2026-11-17'])
    expect(canStepBack(steps)).toBe(false)
  })

  it('a move inside the app can be stepped back, and a back pops it', () => {
    const day = '#/accounts/a/2026-11?day=2026-11-17'
    const there = walk([[day, false], ['#/settings', false]])
    expect(canStepBack(there)).toBe(true)
    expect(stepsAfter(there, day, false)).toEqual([day])
  })

  it('the same address again is no move, and the list is kept short', () => {
    expect(walk([['#/stats', false], ['#/settings', false], ['#/settings', false]])).toEqual(['#/stats', '#/settings'])
    const long = walk(Array.from({ length: STEPS_KEPT + 10 }, (_, at) => [`#/p${String(at)}`, false] as const))
    expect(long).toHaveLength(STEPS_KEPT)
    expect(canStepBack(long)).toBe(true)
  })
})
