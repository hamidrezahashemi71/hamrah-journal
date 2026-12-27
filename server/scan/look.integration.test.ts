import fs from 'node:fs'
import path from 'node:path'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { formatDoc } from '../../shared/scan/format-doc.ts'
import type { LastSnapshot } from '../live/last-positions.ts'
import { addDayContext } from '../repository/day-contexts.ts'
import { setScanSwitch } from '../repository/scan-accounts.ts'
import { barsStub, barsUpTo, brokerOf, DAY, LOGIN, makeExportRoot, NOW_MS, quoteOf, quoteStub, seedScanAccount, snapshotOf, stateIn, turnOn, watching } from '../test-support/scan-look.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createScanListener } from './listener.ts'

/**
 * **One look, end to end** (SCAN-1 commit 4, D-1194; the plan's §8): a temporary journal and export folder, stub
 * MetaTrader reads that record their order, and the guard's status handed in as `mount.ts` hands it. Quote A, the bars,
 * quote B; the bars file before the state file; once a minute; the bracket; D-878's settling; a refused rename; not
 * connected; and nothing at all while off, in the simulator, with the guard off — or before the login's clock was read.
 *
 * Red-proofed against this file alone: the bracket not asked; NO_CLOCK writing a file.
 */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

let temp: TempDb
let exportRoot: ReturnType<typeof makeExportRoot>
let account: Account
/** The real rename, taken before any spy: a second rig in one test must not wrap the first one's. */
const RENAME = fs.promises.rename.bind(fs.promises)
const STATE = 'state_53270668_XAUUSD.json'
const BARS = 'bars_53270668_XAUUSD.csv'

beforeEach(() => {
  temp = makeTempDb()
  exportRoot = makeExportRoot()
  account = seedScanAccount(temp.db)
  turnOn(temp.db, account.id, exportRoot.folder)
})
afterEach(() => {
  vi.restoreAllMocks()
  temp.cleanup()
  exportRoot.cleanup()
})

/** The listener over stub reads, and one guard tick at a time: the status, the guard's /live read, the look awaited. */
function rig({ sim = false }: { sim?: boolean } = {}) {
  const order: string[] = []
  const quotes = quoteStub(order)
  const bars = barsStub(order)
  const reported: unknown[] = []
  const clock = { nowMs: NOW_MS }
  const listener = createScanListener({
    db: temp.db, exportRoot: exportRoot.root, journalRoots: [temp.dataRoot], quotes, bars, calendar: { of: () => null }, sim,
    language: () => 'fa', clock: () => clock.nowMs, report: (cause) => reported.push(cause), log: () => undefined,
  })
  vi.spyOn(fs.promises, 'rename').mockImplementation(async (from, to) => {
    order.push(path.basename(String(to)))
    await RENAME(from, to)
  })
  const tick = async (atMs: number, status: GuardStatus = watching(account, new Date(atMs - 2_000).toISOString()), live: LastSnapshot | null = snapshotOf(LOGIN, atMs - 2_000)): Promise<void> => {
    clock.nowMs = atMs
    bars.answer = bars.answer === null ? null : barsUpTo(brokerOf(atMs))
    listener.afterGuard(new Date(atMs), { status, live })
    await listener.idle()
  }
  return { order, quotes, bars, reported, tick }
}

describe('a look', () => {
  it('reads quote A, the bars, quote B — then writes the bars, the state, and FORMAT.md beside them', async () => {
    addDayContext(temp.db, { id: crypto.randomUUID(), account_id: account.id, day: DAY, context: 'DOWN', set_at: '2026-12-09T09:31:00.000Z', note: '', source: 'OWNER', symbol: 'XAUUSD' })
    const { order, reported, tick } = rig()
    await tick(NOW_MS)
    expect(reported).toEqual([])
    expect(order).toEqual(['quote', 'bars', 'quote', BARS, STATE, 'FORMAT.md'])
    const state = stateIn(exportRoot.folder)
    expect(state).toMatchObject({
      status: 'LIVE', status_reason: null, written_at: '2026-12-09T13:42:05+03:30', written_at_broker: '2026-12-09 12:12:05',
      clock: { broker_offset_minutes: 120, local_offset_minutes: 210, broker_day: DAY, market_closed_day: false },
      quote: { bid: '3681.42', ask: '3681.52', spread_points: 10, tick_at_broker: '2026-12-09 12:12:04' },
      forming_bar: { time_broker: '2026-12-09 12:12:00' },
      bars: { file: BARS, from_broker: '2026-12-08 00:00:00', last_closed_broker: '2026-12-09 12:11:00', state: 'SETTLING', unread_reason: null, write_refused: false },
      day_calls: { proposal: null, calls: [{ context: 'DOWN', set_at: '2026-12-09T13:01:00+03:30', source: 'OWNER' }] },
    })
    expect((state?.plans as { side: string }[]).map((plan) => plan.side)).toEqual(['SHORT'])
    expect((state?.positions as { ticket: string; trade_ref: string | null }[])).toMatchObject([{ ticket: 'POSITION:1234567890', trade_ref: null }])
    const csv = fs.readFileSync(path.join(exportRoot.folder, BARS), 'utf8').split('\n')
    expect(csv[0]).toBe('time,open,high,low,close')
    expect(csv.length - 2).toBe((state?.bars as { rows: number }).rows) // header and the trailing newline
    expect(fs.readFileSync(path.join(exportRoot.folder, 'FORMAT.md'))).toEqual(Buffer.from(formatDoc(), 'utf8'))
  })

  // SIZE-CEIL-1 (D-1258). Red-proofs, against this file alone: another symbol's ceiling; a count of losses said while a close has no card.
  it('carries the guard’s ceiling for its own symbol alone — and no count of losses while a close of the day has no card', async () => {
    const gold = { symbol: 'XAUUSD', state: 'SIZED', money_minor: 3_000, bp: 50, limit: 'FRAME', no_plan: null, unknown: null, week_r_hundredths: null } as const
    const other = { ...gold, symbol: 'SPX500', money_minor: 6_000, bp: 100 } as const
    const ceilings = { day_losses: [{ symbol: 'SPX500', direction: 'LONG', closed_broker: '2026-12-09T10:00:00', net_minor: -900, trades: 1 }], closes_without_card: 0, day_stop_at: null, symbols: [other, gold] } as const
    // As fresh as the look: a status a minute old is refused before any ceiling is read.
    const status = (atMs: number, over: object): GuardStatus => ({ ...watching(account, new Date(atMs - 2_000).toISOString()), ...over })
    const { reported, tick } = rig()
    const said = (): unknown => (stateIn(exportRoot.folder)?.risk as { size_ceiling: unknown } | undefined)?.size_ceiling
    await tick(NOW_MS, status(NOW_MS, { ceilings }))
    expect(said()).toEqual({ state: 'SIZED', money: '30.00', pct: '0.50', limit: 'FRAME', no_plan: null, unknown: null, week_r: null, day_losses: 1 })
    await tick(NOW_MS + 65_000, status(NOW_MS + 65_000, { ceilings: { ...ceilings, closes_without_card: 1 } }))
    expect(said()).toMatchObject({ day_losses: null })
    await tick(NOW_MS + 130_000, status(NOW_MS + 130_000, { ceilings: { ...ceilings, symbols: [other] } }))
    expect(said()).toBeNull()
    await tick(NOW_MS + 195_000)
    expect(said()).toBeNull()
    expect(reported).toEqual([])
  })

  it('is one a minute: a second tick in the same minute reads nothing', async () => {
    const { quotes, bars, tick } = rig()
    await tick(NOW_MS)
    await tick(NOW_MS + 20_000)
    expect(quotes.asked).toHaveLength(2)
    expect(bars.asked).toHaveLength(1)
  })

  it('reads and writes nothing while off, in the simulator’s journal, or with the guard off', async () => {
    setScanSwitch(temp.db, account.id, { on: false })
    const off = rig()
    await off.tick(NOW_MS)
    turnOn(temp.db, account.id, exportRoot.folder)
    const sim = rig({ sim: true })
    await sim.tick(NOW_MS)
    const guardOff = rig()
    await guardOff.tick(NOW_MS, { state: 'off' })
    expect([...off.order, ...sim.order, ...guardOff.order]).toEqual([])
    expect(fs.existsSync(exportRoot.folder)).toBe(false)
  })

  it('writes no file for a login whose broker offset was never read — not while watching, not for its clock', async () => {
    temp.db.prepare('DELETE FROM broker_clock_offsets WHERE account_id = ?').run(account.id)
    const { order, tick } = rig()
    await tick(NOW_MS)
    await tick(NOW_MS + 60_000, { state: 'clock' })
    expect(order).toEqual([])
    expect(fs.existsSync(exportRoot.folder)).toBe(false)
  })

  it('accepts no bars whose quotes A and B are not one login’s, nor at another scale — UNREAD, nothing merged, no quote', async () => {
    const { quotes, tick } = rig()
    quotes.answers = [quoteOf(), quoteOf(LOGIN + 1), quoteOf()]
    await tick(NOW_MS)
    expect(stateIn(exportRoot.folder)).toMatchObject({ status: 'LIVE', quote: null, bars: { rows: 0, state: 'UNREAD', unread_reason: 'OTHER_LOGIN', read_at: null } })
    expect(fs.existsSync(path.join(exportRoot.folder, BARS))).toBe(false)
    quotes.answers = [quoteOf(LOGIN, { price_scale: 1000 })]
    await tick(NOW_MS + 60_000)
    expect(stateIn(exportRoot.folder)).toMatchObject({ quote: null, bars: { rows: 0, state: 'UNREAD', unread_reason: 'SCALE' } })
  })

  it('settles by a second full read 60 to 119 s later; a failed read forgets the first', async () => {
    const { bars, tick } = rig()
    await tick(NOW_MS)
    await tick(NOW_MS + 65_000)
    expect(stateIn(exportRoot.folder)).toMatchObject({ bars: { state: 'WHOLE' } })

    const again = rig()
    await again.tick(NOW_MS + 600_000) // after a gap: read whole, SETTLING
    again.bars.answer = null
    await again.tick(NOW_MS + 660_000)
    expect(stateIn(exportRoot.folder)).toMatchObject({ bars: { state: 'UNREAD', unread_reason: 'NO_ANSWER' } })
    again.bars.answer = barsUpTo(0)
    await again.tick(NOW_MS + 720_000)
    expect(stateIn(exportRoot.folder)).toMatchObject({ bars: { state: 'SETTLING' } })
    expect(bars.asked.length).toBeGreaterThan(0)
  })

  it('names the bars on disk when their rename is refused, and says so', async () => {
    const { tick } = rig()
    await tick(NOW_MS)
    const before = stateIn(exportRoot.folder)?.bars as { rows: number; last_closed_broker: string }
    const csv = fs.readFileSync(path.join(exportRoot.folder, BARS), 'utf8')
    vi.mocked(fs.promises.rename).mockImplementation(async (from, to) => {
      if (path.basename(String(to)) === BARS) throw Object.assign(new Error('held by Excel'), { code: 'EPERM' })
      await RENAME(from, to)
    })
    await tick(NOW_MS + 65_000)
    expect(stateIn(exportRoot.folder)).toMatchObject({ bars: { rows: before.rows, last_closed_broker: before.last_closed_broker, write_refused: true } })
    expect(fs.readFileSync(path.join(exportRoot.folder, BARS), 'utf8')).toBe(csv)
  })

  it('while MetaTrader is away: NOT_CONNECTED for the last watched login — the journal’s parts, null for MetaTrader’s', async () => {
    const { quotes, tick } = rig()
    await tick(NOW_MS)
    const live = stateIn(exportRoot.folder)
    await tick(NOW_MS + 60_000, { state: 'absent', reason: 'connector' }, null)
    expect(quotes.asked).toHaveLength(2)
    expect(stateIn(exportRoot.folder)).toMatchObject({
      status: 'NOT_CONNECTED', status_reason: 'NO_CONNECTOR', account: null, risk: null, positions: null, quote: null, forming_bar: null,
      connection: { state: 'ABSENT', last_read_at: '2026-12-09T13:42:03+03:30' }, plans: live?.plans, bars: { rows: (live?.bars as { rows: number }).rows },
    })
  })

  it('is never LIVE on a status older than ten seconds, or on a /live read of another login', async () => {
    const { quotes, tick } = rig()
    await tick(NOW_MS, watching(account, new Date(NOW_MS - 30_000).toISOString()))
    expect(stateIn(exportRoot.folder)).toMatchObject({ status: 'NOT_CONNECTED', status_reason: 'UNREADABLE', connection: { state: 'WATCHING', last_read_at: null }, account: null })
    expect(quotes.asked).toHaveLength(0)
    await tick(NOW_MS + 60_000)
    expect(stateIn(exportRoot.folder)?.status).toBe('LIVE')
    await tick(NOW_MS + 120_000, undefined, snapshotOf(LOGIN + 1, NOW_MS + 118_000))
    expect(stateIn(exportRoot.folder)).toMatchObject({ status: 'NOT_CONNECTED', status_reason: 'UNREADABLE', connection: { state: 'WATCHING' }, account: null })
    expect(quotes.asked).toHaveLength(2)
  })

  it('writes FORMAT.md again when it is missing or its bytes differ', async () => {
    const { tick } = rig()
    await tick(NOW_MS)
    fs.writeFileSync(path.join(exportRoot.folder, 'FORMAT.md'), 'his own note')
    await tick(NOW_MS + 65_000)
    expect(fs.readFileSync(path.join(exportRoot.folder, 'FORMAT.md'), 'utf8')).toBe(formatDoc())
  })
})
