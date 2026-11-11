import fs from 'node:fs'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { SPAWNED_SERVER_TEST_MS } from '../test-support/spawned-server.ts'
import { measureIdleStart } from './start-time.ts'

/**
 * **`pnpm verify`'s idle start-time measurement, on a real start** (D-957): it times `server/main.ts` to its banner, and
 * leaves none of its temp roots behind. One start here, not three — it runs inside the integration stage, which is
 * exactly the load the measurement stays out of; the figure is pinned only as a time, never as a budget.
 *
 * Red-proof, against this file alone: `removeOwnRoots` not called — "leaves no temp root" went red.
 */
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const ownRoots = (): string[] => fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('hamrah-start-time-'))

describe('the idle start-time measurement', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  it('times one start of server/main.ts to its banner, and leaves no temp root', async () => {
    const before = new Set(ownRoots())
    const measured = await measureIdleStart(REPO_ROOT, 1)
    expect(measured.ok, measured.ok ? '' : measured.reason).toBe(true)
    if (measured.ok) {
      expect(measured.runsMs).toHaveLength(1)
      expect(measured.runsMs[0]).toBeGreaterThan(0)
    }
    expect(ownRoots().filter((name) => !before.has(name))).toEqual([])
  })
})
