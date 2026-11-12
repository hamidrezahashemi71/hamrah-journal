import { describe, expect, it } from 'vitest'

import { openingOneR, oneRTextOf, stepOneR, twoRTextOf, type OneRState } from './oneRTarget.ts'

/**
 * **The plan form's 1R target, step by step** (UX-8 A3, D-978): long 4134.19 with the stop 4129.92 → 1R 4138.46, 2R
 * 4142.73. The box follows entry and stop until he types in it; one he emptied follows again only when they move.
 * Red-proof, this file alone: `stepOneR` without the "he typed" branch — his 4150.00 was overwritten.
 */
const SCALE = 100
const auto = (entry: number | null, stop: number | null, side: 'LONG' | 'SHORT' = 'LONG'): string => oneRTextOf(side, entry, stop, SCALE)

/** Runs the form's effect until it settles, as React would: each step's text goes back into the box. */
function settle(state: OneRState, target: string, autoText: string): { state: OneRState; target: string } {
  let current = { state, target }
  for (let i = 0; i < 4; i += 1) {
    const next = stepOneR(current.state, { target: current.target, autoText })
    current = { state: { follows: next.follows, lastAuto: next.lastAuto, prevAuto: next.prevAuto }, target: next.set ?? current.target }
  }
  return current
}

describe('the 1R and 2R prices', () => {
  it('are 2·entry − stop and 3·entry − 2·stop at the instrument’s decimals, on the losing side only', () => {
    expect(auto(413_419, 412_992)).toBe('4138.46')
    expect(twoRTextOf('LONG', 413_419, 412_992, SCALE)).toBe('4142.73')
    expect(auto(413_419, 413_846, 'SHORT')).toBe('4129.92')
    expect([auto(413_419, 413_846), auto(413_419, null), oneRTextOf('LONG', 413_419, 412_992, null)]).toEqual(['', '', ''])
  })
})

describe('the box', () => {
  it('on a new plan fills once entry and stop are there, and follows the stop he moves', () => {
    let at = settle(openingOneR(null, '', ''), '', '')
    at = settle(at.state, at.target, auto(413_419, null))
    expect(at.target).toBe('')
    at = settle(at.state, at.target, auto(413_419, 412_992))
    expect([at.target, at.state.follows]).toEqual(['4138.46', true])
    at = settle(at.state, at.target, auto(413_419, 413_092))
    expect(at.target).toBe('4137.46')
  })

  it('is his once he types in it — entry and stop then move without it', () => {
    let at = settle(openingOneR(null, '', auto(413_419, 412_992)), '', auto(413_419, 412_992))
    at = settle(at.state, '4150.00', auto(413_419, 412_992))
    expect([at.target, at.state.follows]).toEqual(['4150.00', false])
    at = settle(at.state, at.target, auto(413_419, 413_092))
    expect(at.target).toBe('4150.00')
  })

  it('emptied by him stays empty while he types, and takes the 1R price when entry or stop next move', () => {
    let at = settle(openingOneR(null, '', auto(413_419, 412_992)), '', auto(413_419, 412_992))
    at = settle(at.state, '', auto(413_419, 412_992))
    expect([at.target, at.state.follows]).toEqual(['', false])
    at = settle(at.state, at.target, auto(413_419, 413_092))
    expect([at.target, at.state.follows]).toEqual(['4137.46', true])
  })

  it('opens following on a card whose target was the 1R price, and not on one a derivation or he gave', () => {
    expect(openingOneR('AUTO_1R', '4138.46', '4138.46')).toEqual({ follows: true, lastAuto: '4138.46', prevAuto: '4138.46' })
    expect(openingOneR(null, '4160.00', '4138.46').follows).toBe(false)
  })

  // data-integrity-reviewer m4: opening a saved plan never writes a target he never saw.
  it('a saved plan with entry and stop and no target keeps its empty box; a saved prep plan with no figures yet follows', () => {
    expect(openingOneR(null, '', '4138.46', true).follows).toBe(false)
    expect(openingOneR(null, '', '', true).follows).toBe(true)
    expect(openingOneR(null, '', '4138.46', false).follows).toBe(true)
  })
})
