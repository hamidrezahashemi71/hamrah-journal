import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DealsSnapshotSchema } from '../../shared/schemas/deal.ts'
import { PlayerStateSchema, SIM_PLAYER_DEALS_PATH, SIM_PLAYER_PATH, type PlayerOrder } from '../../shared/sim/player/protocol.ts'
import { brokerUnix, writeBarDay, type BarDay, type BarRow } from '../test-support/bar-day.ts'
import { startTestReplay, type TestReplay } from '../test-support/replay.ts'
import { lateItems } from './look-ahead.ts'

/**
 * **The mechanical player's book, on the replay** (SIM-4, HAMRAH_SIM_SPEC.md §8, SIM-P1…P5): its own book, filled by the
 * account's own fill rules, moved by the journal's steps and never by the clock, never past T, flat at 23:50 — and none
 * of it on the account's answers.
 *
 * Wednesday 2026-10-21 (UTC+3), 16 points of spread: 4020.00 ± 0.50 from 10:00 to 10:12 — 10:03 dips to 4019.00, 10:05
 * rises to 4030.50 — and 23:45 to 23:55 around 4020, 23:50 opening at 4021.00.
 */
const DAY = '2026-10-21'
const at = (hhmm: string): number => brokerUnix(`${DAY}T${hhmm}:00`)
const minutes = (from: string, count: number): number[] => Array.from({ length: count }, (_unused, index) => at(from) + index * 60)

function rows(): BarRow[] {
  const flat = (time: number): BarRow => ({ time, open: 402_000, high: 402_050, low: 401_950, close: 402_000, spread: 16 })
  return [...minutes('10:00', 13), ...minutes('23:45', 11)].map((time): BarRow => {
    if (time === at('10:03')) return { ...flat(time), low: 401_900 }
    if (time === at('10:05')) return { ...flat(time), high: 403_050 }
    if (time === at('23:50')) return { ...flat(time), open: 402_100, high: 402_150 }
    return flat(time)
  })
}

let day: BarDay
let replay: TestReplay
beforeAll(async () => {
  day = writeBarDay(rows(), DAY)
  replay = await startTestReplay({ config: day.config })
})
afterAll(async () => { await replay.close(); day.remove() })

interface Answer { readonly path: string; readonly status: number; readonly body: string }
async function get(path: string): Promise<Answer> {
  const response = await fetch(`${replay.url}${path}`)
  return { path: path.split('?')[0] ?? path, status: response.status, body: await response.text() }
}
async function post(body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${replay.url}${SIM_PLAYER_PATH}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() as Record<string, unknown> }
}
const place = (order: PlayerOrder) => post({ op: 'place', ...order })
const step = (through: number) => post({ op: 'step', through })
const state = async () => PlayerStateSchema.parse(JSON.parse((await get(SIM_PLAYER_PATH)).body))
async function playerDeals(t: number) {
  const answer = await get(`${SIM_PLAYER_DEALS_PATH}?from=${String(t - 86_400)}&to=${String(t + 86_400)}`)
  expect(lateItems(answer, t)).toEqual([]) // SIM-P3: nothing after the clock, checked as every answer is
  return DealsSnapshotSchema.parse(JSON.parse(answer.body))
}

const BUY: PlayerOrder = { id: 'p-1', side: 'BUY', price_scaled: 401_950, sl_scaled: 401_500, tp_scaled: 403_000, lots_hundredths: 2, setup: at('10:01'), expiry: at('10:07') }

describe('the player\'s book (SIM-P1…P3, P5)', () => {
  it('starts at the replay\'s start, with its own login and its own tickets, and the clock never moves it', async () => {
    await replay.setClock(at('10:01'))
    const first = await state()
    expect(first).toMatchObject({ account: 10_500_001, first_ticket: 5_500_001 })
    await replay.setClock(at('10:13'))
    expect((await state()).cursor).toBe(first.cursor) // twelve minutes played: the player's book has not moved
    expect(lateItems(await get(SIM_PLAYER_PATH), at('10:13'))).toEqual([])
  })

  it('refuses what would read past T or miss a bar — a step to a bar not closed, an order set up after the clock', async () => {
    expect(await step(at('10:13'))).toMatchObject({ status: 400 }) // the bar forming at T
    expect(await place({ ...BUY, id: 'late', setup: at('10:14'), expiry: at('10:20') })).toMatchObject({ status: 400 })
    expect(await place({ ...BUY, id: 'odd', lots_hundredths: 0 })).toMatchObject({ status: 400 })
    expect(await place({ ...BUY, id: 'wrong', sl_scaled: 402_500 })).toMatchObject({ status: 400 })
  })

  it('fills a limit by the account\'s own rules and takes its target — the same id placed again is the same order', async () => {
    expect(await place(BUY)).toEqual({ status: 200, body: { ok: true, ticket: 5_500_001 } })
    expect(await place(BUY)).toEqual({ status: 200, body: { ok: true, ticket: 5_500_001 } })
    expect(await place({ ...BUY, price_scaled: 401_960 })).toMatchObject({ status: 400 })
    expect(await step(at('10:12'))).toEqual({ status: 200, body: { ok: true, cursor: at('10:12'), open: 0 } })
    expect(await place({ ...BUY, id: 'p-2', setup: at('10:10') })).toMatchObject({ status: 400 }) // at or before the cursor
    const deals = await playerDeals(at('10:13'))
    expect(deals.account.number).toBe(10_500_001)
    expect(deals.deals).toEqual([
      expect.objectContaining({ order: 5_500_001, position_id: 5_500_001, deal_type: 'BUY', entry: 'IN', price_scaled: 401_950, broker_time_unix: at('10:03') }),
      expect.objectContaining({ position_id: 5_500_001, deal_type: 'SELL', entry: 'OUT', price_scaled: 403_000, broker_time_unix: at('10:05') }),
    ])
    expect(deals.orders).toEqual(expect.arrayContaining([expect.objectContaining({ ticket: 'ORDER:5500001', placed_type: 'BUY_LIMIT', state: 'FILLED' })]))
  })

  it('shows nothing of the player on the account\'s own answers', async () => {
    const t = at('10:13')
    const account = DealsSnapshotSchema.parse(JSON.parse((await get(`/deals?from=${String(t - 86_400)}&to=${String(t + 86_400)}`)).body))
    expect([account.account.number, account.deals, account.orders]).toEqual([10_000_001, [], []])
    expect(JSON.parse((await get('/live')).body)).toMatchObject({ positions: [] })
  })

  it('refuses to send the clock back once the player has traded', async () => {
    const response = await fetch(`${replay.url}/sim/clock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'seek', t: at('10:05') }) })
    expect(response.status).toBe(400)
  })
})

describe('an order that never fills, and the day\'s end (SIM-F5, SIM-P4)', () => {
  it('expires an unfilled limit at its expiry, as the account\'s do', async () => {
    await replay.setClock(at('23:45'))
    const sell: PlayerOrder = { id: 'p-3', side: 'SELL', price_scaled: 402_200, sl_scaled: 402_600, tp_scaled: 401_000, lots_hundredths: 1, setup: at('23:45'), expiry: at('23:48') }
    expect(await place(sell)).toMatchObject({ status: 200 })
    await replay.setClock(at('23:49'))
    expect(await step(at('23:48'))).toMatchObject({ status: 200, body: { open: 0 } })
    const deals = await playerDeals(at('23:49'))
    expect(deals.orders).toEqual(expect.arrayContaining([expect.objectContaining({ placed_type: 'SELL_LIMIT', state: 'EXPIRED', done_unix: at('23:48') })]))
  })

  it('closes a position still open at 23:50 at that bar\'s open — the bid, for a BUY — with an expert\'s deal', async () => {
    expect(await place({ id: 'p-4', side: 'BUY', price_scaled: 402_000, sl_scaled: 401_000, tp_scaled: 404_000, lots_hundredths: 1, setup: at('23:49'), expiry: at('23:55') })).toMatchObject({ status: 200 })
    await replay.setClock(at('23:56'))
    expect(await step(at('23:55'))).toMatchObject({ status: 200, body: { open: 0 } })
    const closing = (await playerDeals(at('23:56'))).deals.filter((deal) => deal.entry === 'OUT').at(-1)
    expect(closing).toMatchObject({ price_scaled: 402_100, broker_time_unix: at('23:50'), reason: 3 })
  })
})
