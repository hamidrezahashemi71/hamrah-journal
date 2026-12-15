import { describe, expect, it } from 'vitest'

import type { LiveReading, LiveSnapshot } from '../../shared/schemas/live.ts'
import type { LiveSource } from '../terminal/live-source.ts'
import { rememberingPositions } from './last-positions.ts'

/**
 * **The guard's own `/live` read, remembered** (SIG-A engine, D-860; SCAN-1, D-1191): the positions for the condition
 * engine, the whole answer with the moment it came back for a listener after the guard — both forgotten by any read that
 * found no terminal or could not be read, so nothing old is ever taken as read now.
 */
const SNAPSHOT = {
  account: { number: 53_270_668 },
  positions: [{ ticket: 'POSITION:1', symbol: 'XAUUSD' }],
} as unknown as LiveSnapshot

function sourceOf(readings: readonly LiveReading[]): LiveSource {
  let at = 0
  return { readLive: () => Promise.resolve(readings[Math.min(at++, readings.length - 1)] as LiveReading) }
}

describe('rememberingPositions', () => {
  it('knows nothing before a read has come back', () => {
    const live = rememberingPositions(sourceOf([{ state: 'present', snapshot: SNAPSHOT }]), () => 1_000)
    expect(live.openPositions()).toBeNull()
    expect(live.lastSnapshot()).toBeNull()
  })

  it('keeps the whole answer and the moment it came back, by the clock it was handed', async () => {
    let clock = 1_000
    const live = rememberingPositions(sourceOf([{ state: 'present', snapshot: SNAPSHOT }]), () => clock)
    clock = 5_000
    const reading = await live.readLive()
    expect(reading).toEqual({ state: 'present', snapshot: SNAPSHOT })
    expect(live.lastSnapshot()).toEqual({ snapshot: SNAPSHOT, atMs: 5_000 })
    expect(live.openPositions()).toBe(SNAPSHOT.positions)
  })

  it('forgets both after a read that found no terminal, and after one that could not be read', async () => {
    for (const failed of [{ state: 'absent', reason: 'terminal' }, { state: 'unreadable', detail: 'not this shape' }] as const) {
      const live = rememberingPositions(sourceOf([{ state: 'present', snapshot: SNAPSHOT }, failed]), () => 1_000)
      await live.readLive()
      await live.readLive()
      expect(live.lastSnapshot(), failed.state).toBeNull()
      expect(live.openPositions(), failed.state).toBeNull()
    }
  })
})
