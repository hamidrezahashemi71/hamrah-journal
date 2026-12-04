import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { guardEnabled, startGuardLoop, TICK_MS } from './loop.ts'
import type { Guard } from './tick.ts'

/**
 * **The live guard's loop** (5L-A, D-386; `scope-warden`'s condition: a tick is skipped while the one before it is
 * still running). Fake timers throughout — no test waits five real seconds, and none starts a real loop.
 */
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

function guardThat(tick: () => Promise<void>): Guard & { ticks: number } {
  const guard = {
    ticks: 0,
    tick: () => {
      guard.ticks += 1
      return tick()
    },
    status: () => ({ state: 'starting' as const }),
    ask: () => null,
  }
  return guard
}

describe('startGuardLoop', () => {
  it('ticks every five seconds, and not before the first five have passed', async () => {
    const guard = guardThat(() => Promise.resolve())
    const stop = startGuardLoop(guard)
    expect(guard.ticks).toBe(0)
    await vi.advanceTimersByTimeAsync(TICK_MS * 3)
    expect(guard.ticks).toBe(3)
    stop()
    await vi.advanceTimersByTimeAsync(TICK_MS * 3)
    expect(guard.ticks).toBe(3)
  })

  /** A MetaTrader read that takes 12 s runs through two ticks; they are skipped, not queued behind it. */
  it('never starts a tick while the one before it is still running', async () => {
    let finish: () => void = () => undefined
    const guard = guardThat(() => new Promise<void>((resolve) => { finish = resolve }))
    const stop = startGuardLoop(guard)
    await vi.advanceTimersByTimeAsync(TICK_MS * 3)
    expect(guard.ticks).toBe(1)

    finish()
    await vi.advanceTimersByTimeAsync(TICK_MS)
    expect(guard.ticks).toBe(2)
    stop()
  })

  it('reports a tick that throws and goes on ticking', async () => {
    const reported: unknown[] = []
    const guard = guardThat(() => Promise.reject(new Error('the connector answered nonsense')))
    const stop = startGuardLoop(guard, TICK_MS, (cause) => reported.push(cause))
    await vi.advanceTimersByTimeAsync(TICK_MS * 2)
    expect(guard.ticks).toBe(2)
    expect(reported).toHaveLength(2)
    stop()
  })
})

describe('guardEnabled', () => {
  it('is on unless the environment says off — which every test run does', () => {
    expect(guardEnabled({})).toBe(true)
    expect(guardEnabled({ HAMRAH_LIVE_GUARD: 'on' })).toBe(true)
    expect(guardEnabled({ HAMRAH_LIVE_GUARD: 'off' })).toBe(false)
    expect(guardEnabled({ HAMRAH_LIVE_GUARD: ' OFF ' })).toBe(false)
  })
})
