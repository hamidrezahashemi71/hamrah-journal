import { describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import { afterGuardOf, type GuardListener, type GuardSeen } from './guard-listener.ts'
import { loopTick } from './loop.ts'

/**
 * **The one core hook after the guard** (SCAN-1, D-1191), as `mount.ts` wires it: the listeners become `loopTick`'s `after`
 * items, beside the fills and ends listeners. A listener sees the status the tick LEFT — never the one before it — and a
 * listener that throws is reported: the tick still resolves, every listener after it still runs, and the next tick's
 * guard still runs.
 *
 * Red-proofed against this file alone: `loopTick`'s per-listener try taken out (the throwing listener rejects the tick and
 * silences those after it); `seen` read when the listeners are built instead of at their call (the status before the tick).
 */
const NOW = new Date('2026-12-15T11:40:00+03:30')

function recorder(): GuardListener & { readonly heard: { now: Date; seen: GuardSeen }[] } {
  const heard: { now: Date; seen: GuardSeen }[] = []
  return { heard, afterGuard: (now, seen) => { heard.push({ now, seen }) } }
}

const throwing: GuardListener = { afterGuard: () => { throw new Error('the snapshot could not be composed') } }

describe('a listener after the guard', () => {
  it('is called after the guard’s tick resolved, with the status that tick left and the guard’s last read', async () => {
    let status: GuardStatus = { state: 'starting' }
    const order: string[] = []
    const listener = recorder()
    const tick = loopTick({
      passes: [], on: true, report: () => undefined,
      guard: { tick: async () => { order.push('guard'); await Promise.resolve(); status = { state: 'clock' } } },
      after: afterGuardOf([{ afterGuard: (now, seen) => { order.push('listener'); listener.afterGuard(now, seen) } }], () => ({ status, live: null }), () => NOW),
    })
    await tick()
    expect(order).toEqual(['guard', 'listener'])
    expect(listener.heard).toEqual([{ now: NOW, seen: { status: { state: 'clock' }, live: null } }])
  })

  it('that throws is reported; the tick resolves, the listeners after it run, and the next tick’s guard runs', async () => {
    const reported: unknown[] = []
    const after = recorder()
    const fills: string[] = []
    let guardTicks = 0
    const tick = loopTick({
      passes: [], on: true, report: (cause) => reported.push(cause),
      guard: { tick: () => { guardTicks += 1; return Promise.resolve() } },
      after: [() => { fills.push('fills') }, ...afterGuardOf([throwing, after], () => ({ status: { state: 'off' }, live: null }), () => NOW)],
    })
    await expect(tick()).resolves.toBeUndefined()
    await expect(tick()).resolves.toBeUndefined()
    expect(guardTicks).toBe(2)
    expect(fills).toEqual(['fills', 'fills'])
    expect(after.heard).toHaveLength(2)
    expect(reported.map((cause) => (cause as Error).message)).toEqual(['the snapshot could not be composed', 'the snapshot could not be composed'])
  })

  it('runs whether or not a guard runs — handed the status that says so', async () => {
    const listener = recorder()
    const tick = loopTick({ passes: [], on: false, report: () => undefined, guard: { tick: () => Promise.reject(new Error('never called')) }, after: afterGuardOf([listener], () => ({ status: { state: 'off' }, live: null }), () => NOW) })
    await tick()
    expect(listener.heard.map((one) => one.seen.status)).toEqual([{ state: 'off' }])
  })
})
