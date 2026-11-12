import { readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { brokerUnix, writeBarDay, type BarRow } from './bar-day.ts'
import { FETCH_BAD_PORTS } from './fetchable-port.ts'
import { startTestReplay } from './replay.ts'

/**
 * **A replay a test starts is started once** (FLAKY-2, D-976). The replay counts its starts beside its config
 * (`replay-starts.txt`, D-754) and numbers tickets from the count, so a second start in the same root hands out
 * 6000001 where the test asserts 5000001. `startTestReplay` once retried there when port 0 landed on a port `fetch`
 * refuses; it now chooses a fetchable port first, so the count is exactly what the test arranged.
 *
 * Forced: the first port offered is a free one `fetch` refuses — the case NOTE-1B's gate met by chance.
 */
const DAY = '2026-10-21'
const at = (hhmm: string): number => brokerUnix(`${DAY}T${hhmm}:00`)
const rows: BarRow[] = Array.from({ length: 5 }, (_unused, minute): BarRow => ({
  time: at('01:05') + minute * 60, open: 402_000, high: 402_050, low: 401_950, close: 402_000, spread: 16,
}))

async function freeFetchBadPort(): Promise<number> {
  for (const port of [...FETCH_BAD_PORTS].filter((candidate) => candidate >= 1024)) {
    const free = await new Promise<boolean>((resolve) => {
      const probe = createServer()
      probe.once('error', () => { resolve(false) })
      probe.listen(port, '127.0.0.1', () => { probe.close(() => { resolve(true) }) })
    })
    if (free) return port
  }
  throw new Error('no port fetch refuses is free on this machine — the case cannot be forced')
}

describe('startTestReplay on a port fetch refuses', () => {
  it('never starts the replay there: one start, so the first position is 5000001', async () => {
    const bad = await freeFetchBadPort()
    const day = writeBarDay(rows, DAY)
    const replay = await startTestReplay({ config: day.config }, {}, bad)
    try {
      expect(FETCH_BAD_PORTS.has(replay.port)).toBe(false)
      expect(readFileSync(join(day.folder, 'replay-starts.txt'), 'utf8').trim()).toBe('1')
      await replay.setClock(at('01:06'))
      const response = await fetch(`${replay.url}/sim/trade`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ side: 'BUY', lots_hundredths: 2, sl_scaled: 401_000, tp_scaled: 403_000 }),
      })
      expect(await response.json()).toMatchObject({ ok: true, position: 5_000_001 })
    } finally {
      await replay.close()
      day.remove()
    }
  })
})
