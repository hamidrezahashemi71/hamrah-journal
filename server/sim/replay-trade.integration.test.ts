import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DealsSnapshotSchema } from '../../shared/schemas/deal.ts'
import { TerminalSnapshotSchema } from '../../shared/schemas/terminal.ts'
import { brokerUnix, writeBarDay, type BarDay, type BarRow } from '../test-support/bar-day.ts'
import { startTestReplay, type TestReplay } from '../test-support/replay.ts'

/**
 * **The manual trade, on the replay** (SIM-2b, D-748): `POST /sim/trade` opens a market position at the played
 * minute's quote — BUY at the ask, SELL at the bid — with no request file, so no answer is ever written for it and the
 * journal reads a position the executor never filled («دستی»). Refused, in a sentence, where a terminal would refuse.
 *
 * Wednesday 2026-10-21 (UTC+3): 4020.00 bid, 16 points of spread, from 01:05; no bar at 01:10 (a missing minute).
 */
const DAY = '2026-10-21'
const at = (hhmm: string): number => brokerUnix(`${DAY}T${hhmm}:00`)

function rows(): BarRow[] {
  return Array.from({ length: 10 }, (_unused, minute): BarRow => ({ time: at('01:05') + minute * 60, open: 402_000, high: 402_050, low: 401_950, close: 402_000, spread: 16 }))
    .filter((row) => row.time !== at('01:10'))
}

let day: BarDay
let replay: TestReplay
beforeAll(async () => {
  day = writeBarDay(rows(), DAY)
  replay = await startTestReplay({ config: day.config })
})
afterAll(async () => { await replay.close(); day.remove() })

const trade = async (body: unknown): Promise<{ status: number; body: Record<string, unknown> }> => {
  const response = await fetch(`${replay.url}/sim/trade`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() as Record<string, unknown> }
}

describe('POST /sim/trade', () => {
  it('opens a BUY at the ask with his stop and target, as a position and a filled market order of its own', async () => {
    await replay.setClock(at('01:06'))
    const opened = await trade({ side: 'BUY', lots_hundredths: 2, sl_scaled: 401_000, tp_scaled: 403_000 })
    expect(opened).toEqual({ status: 200, body: { ok: true, position: 5_000_001, price_scaled: 402_016 } })
    const snapshot = TerminalSnapshotSchema.parse(await (await fetch(`${replay.url}/snapshot`)).json())
    expect(snapshot.positions).toEqual([expect.objectContaining({ ticket: 'POSITION:5000001', direction: 'LONG', volume_lots_hundredths: 2, entry_scaled: 402_016, stop_scaled: 401_000, target_scaled: 403_000 })])
    const t = at('01:06')
    const deals = DealsSnapshotSchema.parse(await (await fetch(`${replay.url}/deals?from=${String(t - 86_400)}&to=${String(t + 86_400)}`)).json())
    expect(deals.deals).toEqual([expect.objectContaining({ order: 5_000_001, position_id: 5_000_001, deal_type: 'BUY', entry: 'IN', price_scaled: 402_016, reason: 0 })])
    expect(deals.orders).toEqual([expect.objectContaining({ ticket: 'ORDER:5000001', placed_type: 'BUY', state: 'FILLED', position_id: 5_000_001 })])
  })

  it('opens a SELL at the bid, with no stop and no target when he gives none', async () => {
    expect(await trade({ side: 'SELL', lots_hundredths: 1, sl_scaled: 0, tp_scaled: 0 })).toMatchObject({ status: 200, body: { ok: true, price_scaled: 402_000 } })
  })

  it('refuses what a terminal refuses: a stop on the wrong side, a target on the wrong side, a volume it does not take', async () => {
    expect(await trade({ side: 'BUY', lots_hundredths: 1, sl_scaled: 403_000, tp_scaled: 0 })).toMatchObject({ status: 400, body: { ok: false, error: expect.stringMatching(/stop is on the wrong side/) as unknown } })
    // Inside the spread: under the ask a BUY fills at, but above the bid it closes on — hit at once, so refused.
    expect(await trade({ side: 'BUY', lots_hundredths: 1, sl_scaled: 402_010, tp_scaled: 0 })).toMatchObject({ status: 400, body: { error: expect.stringMatching(/stop is on the wrong side/) as unknown } })
    expect(await trade({ side: 'SELL', lots_hundredths: 1, sl_scaled: 402_010, tp_scaled: 0 })).toMatchObject({ status: 400, body: { error: expect.stringMatching(/stop is on the wrong side/) as unknown } })
    expect(await trade({ side: 'SELL', lots_hundredths: 1, sl_scaled: 0, tp_scaled: 403_000 })).toMatchObject({ status: 400, body: { error: expect.stringMatching(/target is on the wrong side/) as unknown } })
    expect(await trade({ side: 'BUY', lots_hundredths: 1_000_000, sl_scaled: 0, tp_scaled: 0 })).toMatchObject({ status: 400, body: { error: expect.stringMatching(/not a volume XAUUSD takes/) as unknown } })
    expect(await trade({ side: 'BUY', lots_hundredths: 1 })).toMatchObject({ status: 400, body: { error: expect.stringMatching(/exactly/) as unknown } })
  })

  it('refuses a minute with no bar forming — the market is shut, as a terminal’s would be', async () => {
    await replay.setClock(at('01:10'))
    expect(await trade({ side: 'BUY', lots_hundredths: 1, sl_scaled: 0, tp_scaled: 0 })).toMatchObject({ status: 400, body: { error: expect.stringMatching(/market is closed/) as unknown } })
  })
})

describe('POST /sim/trade with 3 points of slippage (SIM-F6)', () => {
  let slipped: BarDay
  let replay3: TestReplay
  beforeAll(async () => {
    slipped = writeBarDay(rows(), DAY, { slippagePoints: 3 })
    replay3 = await startTestReplay({ config: slipped.config })
  })
  afterAll(async () => { await replay3.close(); slipped.remove() })

  it('moves a BUY up from the ask and a SELL down from the bid — against him both ways — and says so on the clock', async () => {
    await replay3.setClock(at('01:06'))
    const send = async (side: 'BUY' | 'SELL'): Promise<unknown> => (await fetch(`${replay3.url}/sim/trade`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ side, lots_hundredths: 1, sl_scaled: 0, tp_scaled: 0 }),
    })).json()
    expect(await send('BUY')).toMatchObject({ ok: true, price_scaled: 402_019 })
    expect(await send('SELL')).toMatchObject({ ok: true, price_scaled: 401_997 })
    expect((await replay3.clock()).slippage_points).toBe(3)
  })
})
