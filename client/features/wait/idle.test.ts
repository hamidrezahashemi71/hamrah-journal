import { describe, expect, it } from 'vitest'

import { IDLE_MINUTES, IDLE_START, stepIdle, type IdleSignals, type IdleState } from './idle.ts'

/**
 * **The waiting list's one behaviour hook** (WAIT-1 item 3, D-789): it opens itself once when he has been flat, with no
 * plan pending, inside a session, for ten minutes — and never while a position is open, a plan is pending, or the page
 * cannot tell.
 */
const MINUTE = 60_000
const QUIET: Omit<IdleSignals, 'now'> = { openPositions: 0, planPending: false, sessionActive: true }

/** Steps once a minute from `start`, minutes 0 … `minutes`, and answers each step's `expand`. */
function run(minutes: number, signals: (minute: number) => Omit<IdleSignals, 'now'> = () => QUIET, start: IdleState = IDLE_START) {
  let state = start
  const steps = []
  for (let minute = 0; minute <= minutes; minute += 1) {
    const step = stepIdle(state, { ...signals(minute), now: minute * MINUTE })
    steps.push(step)
    state = step.state
  }
  return steps
}

describe('the box opening itself', () => {
  it('opens once, at ten quiet minutes and not a minute before', () => {
    const steps = run(30)
    expect(steps.map((step) => step.expand).indexOf(true)).toBe(IDLE_MINUTES)
    expect(steps.filter((step) => step.expand)).toHaveLength(1)
  })

  it('never opens while a position is open, a plan is pending, or no session is active', () => {
    for (const blocked of [{ openPositions: 1 }, { planPending: true }, { sessionActive: false }]) {
      expect(run(30, () => ({ ...QUIET, ...blocked })).some((step) => step.expand)).toBe(false)
    }
  })

  it('never opens when the page cannot tell — the guard not watching, or the plans not yet read', () => {
    expect(run(30, () => ({ ...QUIET, openPositions: null })).some((step) => step.expand)).toBe(false)
    expect(run(30, () => ({ ...QUIET, planPending: null })).some((step) => step.expand)).toBe(false)
  })

  it('starts the ten minutes again after a break, and opens again only after a new quiet stretch', () => {
    // Quiet 0–12 (opens at 10), a position 13–14, quiet again from 15: opens at 25.
    const steps = run(40, (minute) => (minute === 13 || minute === 14 ? { ...QUIET, openPositions: 1 } : QUIET))
    expect(steps.flatMap((step, minute) => (step.expand ? [minute] : []))).toEqual([10, 25])
  })
})

describe('the box folding', () => {
  it('folds once, the moment a position opens — not while it stays open', () => {
    const steps = run(6, (minute) => (minute >= 3 ? { ...QUIET, openPositions: 1 } : QUIET))
    expect(steps.flatMap((step, minute) => (step.fold ? [minute] : []))).toEqual([3])
  })

  it('does not fold for a position the page cannot see', () => {
    expect(run(6, () => ({ ...QUIET, openPositions: null })).some((step) => step.fold)).toBe(false)
  })
})
