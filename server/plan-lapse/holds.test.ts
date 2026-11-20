import { describe, expect, it } from 'vitest'

import { createEditHolds, HOLD_MS, START_MS, WAKE_GAP_MS } from './holds.ts'

/**
 * **A plan in front of him is held** (UX-11 item 14 (iv), D-1037): a ping holds it `HOLD_MS`; a start holds every plan
 * that long, since it knows no ping from before it — and a wake from sleep is a start (data-integrity-reviewer's M2). The
 * store is asked as the pass asks it, every five seconds. Red-proofed against this file alone: the start's window taken
 * out; the wake not read as a start; `HOLD_MS` back at 60 s (a hidden tab's pings, a minute apart, red). The start's window
 * is shorter than a hold — it only waits for the next ping — so a fresh start (the simulator's tests) still closes on time.
 */
const TICK_MS = 5_000

/** The pass's asking, every tick from `from` to `to`: whether the plan was held at each. */
function asked(holds: ReturnType<typeof createEditHolds>, clock: { now: number }, to: number, cardId = 'a'): boolean[] {
  const answers: boolean[] = []
  while (clock.now + TICK_MS <= to) {
    clock.now += TICK_MS
    answers.push(holds.held(cardId))
  }
  return answers
}

describe('the edit holds', () => {
  it('holds every plan for its window after a start — a ping from before a restart is gone', () => {
    const clock = { now: 0 }
    const holds = createEditHolds(() => clock.now)
    expect(asked(holds, clock, START_MS - TICK_MS).every(Boolean)).toBe(true)
    expect(asked(holds, clock, START_MS)).toEqual([false])
  })

  it('holds a plan its window after its last ping, and only that plan', () => {
    const clock = { now: 0 }
    const holds = createEditHolds(() => clock.now)
    asked(holds, clock, HOLD_MS + TICK_MS)
    holds.touch('a')
    const pinged = clock.now
    expect([holds.held('a'), holds.held('b')]).toEqual([true, false])
    expect(asked(holds, clock, pinged + HOLD_MS - TICK_MS).every(Boolean)).toBe(true)
    expect(asked(holds, clock, pinged + HOLD_MS + TICK_MS).at(-1)).toBe(false)
  })

  it('a tab hidden behind his chart, its pings a minute apart, keeps the plan held throughout', () => {
    const clock = { now: 0 }
    const holds = createEditHolds(() => clock.now)
    asked(holds, clock, HOLD_MS + TICK_MS)
    const answers: boolean[] = []
    for (let ping = 0; ping < 6; ping += 1) {
      holds.touch('a')
      answers.push(...asked(holds, clock, clock.now + 61_000))
    }
    expect(answers.every(Boolean)).toBe(true)
  })

  it('a wake from sleep is a start: no ping could have come, so every plan is held its window again', () => {
    const clock = { now: 0 }
    const holds = createEditHolds(() => clock.now)
    asked(holds, clock, HOLD_MS + TICK_MS)
    expect(holds.held('a')).toBe(false)
    clock.now += WAKE_GAP_MS + 60_000 // the machine slept: the pass did not ask meanwhile
    expect(holds.held('a')).toBe(true)
    expect(asked(holds, clock, clock.now + START_MS - TICK_MS).every(Boolean)).toBe(true)
    expect(asked(holds, clock, clock.now + 2 * TICK_MS).at(-1)).toBe(false)
  })
})
