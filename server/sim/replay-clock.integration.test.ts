import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { clockAt, type SimAnchor } from '../../shared/sim/clock.ts'
import { brokerUnix, writeBarDay, type BarDay, type BarRow } from '../test-support/bar-day.ts'
import { startTestReplay, type TestReplay } from '../test-support/replay.ts'

/**
 * **The simulated clock's controls** (SIM-K2, SIM-K3, SIM-K6): where a day starts, what a step and a day's jump land
 * on, what playing does to T, and that the journal's `clockAt` computes the T the replay serves at.
 */

const bar = (iso: string, open = 402_000): BarRow => ({ time: brokerUnix(iso), open, high: open + 100, low: open - 100, close: open, spread: 16 })
// Friday 2026-10-16 to Monday 2026-10-19, as his FeneFX exports run: the day opens at 01:05, a weekend in between.
const ROWS: BarRow[] = [
  bar('2026-10-15T23:58:00'), bar('2026-10-15T23:59:00'),
  bar('2026-10-16T01:05:00'), bar('2026-10-16T01:06:00'), bar('2026-10-16T01:09:00'), bar('2026-10-16T23:59:00'),
  bar('2026-10-19T01:05:00'), bar('2026-10-19T01:06:00'),
]

describe('the clock', () => {
  let day: BarDay
  let replay: TestReplay

  beforeAll(async () => {
    day = writeBarDay(ROWS, '2026-10-16')
    replay = await startTestReplay({ config: day.config })
  })
  afterAll(async () => { await replay.close(); day.remove() })

  it('starts paused at 01:00 of the configured day, at 1× (SIM-K3)', async () => {
    const clock = await replay.clock()
    expect(clock.t).toBe(brokerUnix('2026-10-16T01:00:00'))
    expect(clock.anchor).toMatchObject({ playing: false, speed: 1, hide_dates: false })
    expect(clock).toMatchObject({ symbol: 'XAUUSD', broker_offset_minutes: 180, spread: 'file' })
  })

  it('steps one M1 bar at a time, across a missing minute (SIM-K2)', async () => {
    expect((await replay.control({ op: 'step' })).t).toBe(brokerUnix('2026-10-16T01:05:00'))
    expect((await replay.control({ op: 'step' })).t).toBe(brokerUnix('2026-10-16T01:06:00'))
    expect((await replay.control({ op: 'step' })).t).toBe(brokerUnix('2026-10-16T01:09:00'))
  })

  it('jumps to the next trading day’s first bar from 01:00, over the weekend (SIM-K3)', async () => {
    expect((await replay.control({ op: 'next_day' })).t).toBe(brokerUnix('2026-10-19T01:05:00'))
    // At the file's last day there is nowhere to go, and T stays.
    expect((await replay.control({ op: 'next_day' })).t).toBe(brokerUnix('2026-10-19T01:05:00'))
  })

  it('plays in whole minutes at the chosen speed, and a pause holds T (SIM-K2)', async () => {
    await replay.setClock(brokerUnix('2026-10-16T01:05:00'))
    await replay.control({ op: 'speed', speed: 30 })
    const started = await replay.control({ op: 'play' })
    expect(started.anchor.playing).toBe(true)
    await new Promise((resolve) => { setTimeout(resolve, 2_200) }) // 30× is one minute every two seconds
    const playing = await replay.clock()
    expect(playing.t - started.t).toBe(60)
    const paused = await replay.control({ op: 'pause' })
    await new Promise((resolve) => { setTimeout(resolve, 2_200) })
    expect((await replay.clock()).t).toBe(paused.t)
  })

  it('the journal’s clockAt gives the T the replay serves, from the anchor alone (SIM-K6)', async () => {
    await replay.control({ op: 'play' })
    const answer = await replay.clock()
    const before = clockAt(answer.anchor, Date.now() - 50)
    const after = clockAt(answer.anchor, Date.now())
    expect([before, after]).toContain(answer.t)
    await replay.control({ op: 'pause' })
  })

  it('hides dates on request — a flag the transport bar reads (SIM-K3)', async () => {
    expect((await replay.control({ op: 'hide_dates', on: true })).anchor.hide_dates).toBe(true)
    expect((await replay.control({ op: 'hide_dates', on: false })).anchor.hide_dates).toBe(false)
  })

  it('refuses a speed it does not have, a clock before the file, and anything malformed', async () => {
    const post = (body: unknown): Promise<Response> => fetch(`${replay.url}/sim/clock`, {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    expect((await post({ op: 'speed', speed: 7 })).status).toBe(400)
    expect((await post({ op: 'seek', t: (ROWS[0]?.time ?? 0) - 60 })).status).toBe(400)
    expect((await post({ op: 'seek', t: '1792770806' })).status).toBe(400)
    expect((await post({ op: 'play', extra: true })).status).toBe(400)
    expect((await post({ op: 'warp' })).status).toBe(400)
    expect((await fetch(`${replay.url}/snapshot`, { method: 'POST', redirect: 'error', body: '{}' })).status).toBe(404)
  })
})

describe('clockAt, the twin of clock.py’s clock_at', () => {
  const anchor: SimAnchor = { t: 1_792_800_000, wall_ms: 1_000_000, speed: 5, playing: true, hide_dates: false }

  it('advances in whole minutes at the anchor’s speed, never before the anchor', () => {
    expect(clockAt(anchor, 1_000_000)).toBe(anchor.t)
    expect(clockAt(anchor, 1_000_000 + 11_999)).toBe(anchor.t) // 5×: a minute is 12 real seconds
    expect(clockAt(anchor, 1_000_000 + 12_000)).toBe(anchor.t + 60)
    expect(clockAt(anchor, 1_000_000 + 60_000)).toBe(anchor.t + 300)
    expect(clockAt(anchor, 0)).toBe(anchor.t)
  })

  it('stands still when paused', () => {
    expect(clockAt({ ...anchor, playing: false }, 1_000_000 + 600_000)).toBe(anchor.t)
  })
})
