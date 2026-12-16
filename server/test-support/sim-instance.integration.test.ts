import { describe, expect, it } from 'vitest'

import { brokerUnix, type BarRow } from './bar-day.ts'
import { FETCH_BAD_PORTS, freeRefusedPort } from './fetchable-port.ts'
import { startSimInstance } from './sim-instance.ts'

/**
 * **A simulator a test starts serves on ports `fetch` will call** (D-1204, BATCH 10 session 4's found 1). Commit 8's whole
 * run had `sim-fills` and `sim-prop` red on "fetch failed … bad port" — the replay told `0` took 6666 and 6667, which the
 * Fetch Standard refuses — and green alone. Forced here: the first port offered to the replay and to the journal is a
 * free one `fetch` refuses; the instance starts, neither port is on the list, and the journal answers.
 * Red-proofs, against this file alone: the replay given the port offered; the journal given the port offered.
 */
const DAY = '2025-03-12'
const rows: BarRow[] = Array.from({ length: 5 }, (_unused, minute): BarRow => ({
  time: brokerUnix(`${DAY}T01:05:00`) + minute * 60, open: 290_000, high: 290_050, low: 289_950, close: 290_000, spread: 16,
}))

describe('startSimInstance on ports fetch refuses', () => {
  it('passes both over, and the journal answers', async () => {
    const replay = await freeRefusedPort()
    const journal = await freeRefusedPort([replay])
    const sim = await startSimInstance(rows, DAY, 120, { replay, journal })
    try {
      expect(FETCH_BAD_PORTS.has(sim.ports.replay)).toBe(false)
      expect(FETCH_BAD_PORTS.has(sim.ports.journal)).toBe(false)
      expect(await sim.get<unknown[]>('/api/accounts')).toHaveLength(1)
    } finally {
      await sim.stop()
    }
  }, 120_000)
})
