import fs from 'node:fs'
import path from 'node:path'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { LastSnapshot } from '../live/last-positions.ts'
import { deleteAccount, setAccountArchived } from '../repository/accounts.ts'
import { setScanSwitch } from '../repository/scan-accounts.ts'
import { barsStub, barsUpTo, brokerOf, LOGIN, makeExportRoot, NOW_MS, quoteOf, quoteStub, seedScanAccount, snapshotOf, stateIn, turnOn, watching } from '../test-support/scan-look.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createScanListener } from './listener.ts'

/**
 * **A file ends once, the header alone, and only when it should** (SCAN-1 commit 4, D-1194; the plan's §4.2, MAJOR 1):
 * `OTHER_LOGIN` when MetaTrader watches another login or no live account holds the login any more (archived, deleted);
 * `SWITCHED_OFF` when its account is off — his switch, a consent to another line or another folder, a restore without the
 * list — even when it was the ONLY account on, and after a restart. A look that loses its switch mid-way writes ENDED,
 * never LIVE. An ENDED file is never written again.
 *
 * Red-proofed against this file alone: the second `scanEnabledFor` (before the state's rename) dropped; an OFF account's
 * file not ended.
 */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

const OTHER = 61_000_042
const RENAME = fs.promises.rename.bind(fs.promises)
let temp: TempDb
let exportRoot: ReturnType<typeof makeExportRoot>
let account: Account
/** Every state file's status, read right after each of its renames — what a reader could have seen, in order. */
let seen: string[]

beforeEach(() => {
  temp = makeTempDb()
  exportRoot = makeExportRoot()
  account = seedScanAccount(temp.db)
  turnOn(temp.db, account.id, exportRoot.folder)
  seen = []
  vi.spyOn(fs.promises, 'rename').mockImplementation(async (from, to) => {
    await RENAME(from, to)
    const name = path.basename(String(to))
    if (name.startsWith('state_')) seen.push(`${name.split('_')[1] ?? ''}:${(JSON.parse(fs.readFileSync(String(to), 'utf8')) as { status: string }).status}`)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  temp.cleanup()
  exportRoot.cleanup()
})

function rig() {
  const quotes = quoteStub()
  const bars = barsStub()
  const reported: unknown[] = []
  const clock = { nowMs: NOW_MS }
  const listener = createScanListener({
    db: temp.db, exportRoot: exportRoot.root, journalRoots: [temp.dataRoot], quotes, bars, calendar: { of: () => null }, sim: false,
    language: () => 'fa', clock: () => clock.nowMs, report: (cause) => reported.push(cause), log: () => undefined,
  })
  const tick = async (atMs: number, status: GuardStatus = watching(account, new Date(atMs - 2_000).toISOString()), live: LastSnapshot | null = snapshotOf(LOGIN, atMs - 2_000)): Promise<void> => {
    clock.nowMs = atMs
    bars.answer = barsUpTo(brokerOf(atMs))
    listener.afterGuard(new Date(atMs), { status, live })
    await listener.idle()
  }
  return { quotes, bars, reported, tick }
}

const ended = (login: number = LOGIN): Record<string, unknown> | null => stateIn(exportRoot.folder, login)

describe('ENDED', () => {
  it('ends a login’s file once when MetaTrader watches another login — and writes the other one LIVE', async () => {
    const other = seedScanAccount(temp.db, { name: 'second' }, OTHER)
    turnOn(temp.db, other.id, exportRoot.folder)
    const { quotes, reported, tick } = rig()
    await tick(NOW_MS)
    quotes.answers = [quoteOf(OTHER)]
    await tick(NOW_MS + 60_000, watching(other, new Date(NOW_MS + 58_000).toISOString(), OTHER), snapshotOf(OTHER, NOW_MS + 58_000))
    await tick(NOW_MS + 120_000, watching(other, new Date(NOW_MS + 118_000).toISOString(), OTHER), snapshotOf(OTHER, NOW_MS + 118_000))
    expect(reported).toEqual([])
    expect(seen).toEqual(['53270668:LIVE', '61000042:LIVE', '53270668:ENDED', '61000042:LIVE'])
    expect(ended()).toEqual({
      format: 'hamrah-market-snapshot', schema: 3, mode: 'WORK', status: 'ENDED', status_reason: 'OTHER_LOGIN',
      written_at: '2026-12-09T13:43:05+03:30', written_at_broker: '2026-12-09 12:13:05', clock: null, connection: null,
      account: { login: LOGIN }, symbol: { name: 'XAUUSD' }, quote: null, forming_bar: null, bars: null, day: null, risk: null, plans: null,
      positions: null, trades_today: null, levels: null, signals: null, day_calls: null, news: null,
    })
  })

  it('ends it SWITCHED_OFF when he turns the only account off — then reads and writes nothing more', async () => {
    const { quotes, tick } = rig()
    await tick(NOW_MS)
    setScanSwitch(temp.db, account.id, { on: false })
    await tick(NOW_MS + 60_000)
    await tick(NOW_MS + 120_000)
    expect(seen).toEqual(['53270668:LIVE', '53270668:ENDED'])
    expect(ended()).toMatchObject({ status: 'ENDED', status_reason: 'SWITCHED_OFF', written_at_broker: '2026-12-09 12:13:05' })
    expect(quotes.asked).toHaveLength(2)
  })

  it.each([
    ['a consent to another line’s version', () => { turnOn(temp.db, account.id, exportRoot.folder, 2) }],
    ['a consent to another folder', () => { turnOn(temp.db, account.id, path.join(exportRoot.root, 'elsewhere')) }],
    ['a restore without the list', () => { temp.db.prepare('DELETE FROM scan_accounts').run() }],
  ])('ends it SWITCHED_OFF on %s', async (_label, change) => {
    const { tick } = rig()
    await tick(NOW_MS)
    change()
    await tick(NOW_MS + 60_000)
    expect(ended()).toMatchObject({ status: 'ENDED', status_reason: 'SWITCHED_OFF' })
  })

  it('ends it OTHER_LOGIN when the account is archived, and when it is deleted — then with no broker clock', async () => {
    const { tick } = rig()
    await tick(NOW_MS)
    setAccountArchived(temp.db, account.id, '2026-12-09T10:13:00.000Z')
    await tick(NOW_MS + 60_000, { state: 'starting' })
    expect(ended()).toMatchObject({ status: 'ENDED', status_reason: 'OTHER_LOGIN', written_at_broker: '2026-12-09 12:13:05' })

    const second = seedScanAccount(temp.db, { name: 'second' }, OTHER)
    turnOn(temp.db, second.id, exportRoot.folder)
    const { tick: tickOther, quotes } = rig()
    quotes.answers = [quoteOf(OTHER)]
    await tickOther(NOW_MS + 120_000, watching(second, new Date(NOW_MS + 118_000).toISOString(), OTHER), snapshotOf(OTHER, NOW_MS + 118_000))
    expect(deleteAccount(temp.db, temp.mediaRoot, second.id)).not.toBeNull()
    await tickOther(NOW_MS + 180_000, { state: 'starting' })
    expect(ended(OTHER)).toMatchObject({ status: 'ENDED', status_reason: 'OTHER_LOGIN', written_at_broker: null })
  })

  it('ends a file left by an earlier run when the account is off now — after a restart, with no account on', async () => {
    await rig().tick(NOW_MS)
    setScanSwitch(temp.db, account.id, { on: false })
    const restarted = rig()
    await restarted.tick(NOW_MS + 300_000, { state: 'starting' })
    expect(ended()).toMatchObject({ status: 'ENDED', status_reason: 'SWITCHED_OFF' })
    expect(restarted.quotes.asked).toEqual([])
    const again = rig()
    await again.tick(NOW_MS + 600_000, { state: 'starting' })
    expect(seen).toEqual(['53270668:LIVE', '53270668:ENDED']) // an ENDED file is never written again
  })

  it('ends a watched file OTHER_LOGIN when MetaTrader shows a login the journal is bound to nothing by', async () => {
    const { tick } = rig()
    await tick(NOW_MS)
    await tick(NOW_MS + 60_000, { state: 'unbound', login: OTHER })
    expect(ended()).toMatchObject({ status: 'ENDED', status_reason: 'OTHER_LOGIN' })
  })

  describe('never held up', () => {
    const STATE = 'state_53270668_XAUUSD.json'
    const NOBODY = 70_000_003
    /** A LIVE file of a login, copied from the account's own — what an earlier run would have left. */
    const plant = (login: number): string => {
      const name = `state_${String(login)}_XAUUSD.json`
      fs.copyFileSync(path.join(exportRoot.folder, STATE), path.join(exportRoot.folder, name))
      return name
    }

    it('by a file that cannot be ended, nor by one he removed — each is forgotten, the others end, nothing is made', async () => {
      const second = seedScanAccount(temp.db, { name: 'second' }, OTHER)
      turnOn(temp.db, second.id, exportRoot.folder)
      await rig().tick(NOW_MS)
      plant(OTHER)
      const gone = plant(NOBODY)
      const restarted = rig()
      await restarted.tick(NOW_MS + 300_000, { state: 'starting' }) // reads the three LIVE files, ends none: both accounts on
      setScanSwitch(temp.db, account.id, { on: false })
      setScanSwitch(temp.db, second.id, { on: false })
      fs.rmSync(path.join(exportRoot.folder, STATE))
      fs.mkdirSync(path.join(exportRoot.folder, STATE)) // no longer a plain file: it can never be ended
      fs.rmSync(path.join(exportRoot.folder, gone)) // he removed it
      await restarted.tick(NOW_MS + 360_000, { state: 'starting' })
      expect(restarted.reported).toEqual([])
      expect(ended(OTHER)).toMatchObject({ status: 'ENDED', status_reason: 'SWITCHED_OFF' })
      expect(fs.existsSync(path.join(exportRoot.folder, gone))).toBe(false)
      await restarted.tick(NOW_MS + 420_000, { state: 'starting' })
      expect(restarted.quotes.asked).toEqual([]) // nothing left to end, nothing on: the listener is quiet
    })

    it('by a look of its own that fails — the files that must end still end', async () => {
      await rig().tick(NOW_MS)
      const left = plant(NOBODY)
      fs.renameSync(path.join(exportRoot.folder, 'bars_53270668_XAUUSD.csv'), path.join(exportRoot.folder, 'bars.old'))
      fs.mkdirSync(path.join(exportRoot.folder, 'bars_53270668_XAUUSD.csv')) // the look's own bars name is refused
      const restarted = rig()
      await restarted.tick(NOW_MS + 300_000)
      expect(restarted.reported).toHaveLength(1)
      expect(stateIn(exportRoot.folder, NOBODY)).toMatchObject({ status: 'ENDED', status_reason: 'OTHER_LOGIN' })
      expect(left).toBe('state_70000003_XAUUSD.json')
    })

    it('by a folder refused at the run’s first look: once it is judged good, an earlier run’s files are found and ended', async () => {
      await rig().tick(NOW_MS)
      setScanSwitch(temp.db, account.id, { on: false })
      const real = path.join(exportRoot.root, 'real-scan')
      fs.renameSync(exportRoot.folder, real)
      fs.symlinkSync(real, exportRoot.folder, 'junction') // a link: refused
      const restarted = rig()
      await restarted.tick(NOW_MS + 300_000, { state: 'starting' })
      expect(stateIn(real)).toMatchObject({ status: 'LIVE' })
      fs.unlinkSync(exportRoot.folder)
      fs.renameSync(real, exportRoot.folder)
      await restarted.tick(NOW_MS + 360_000, { state: 'starting' })
      expect(ended()).toMatchObject({ status: 'ENDED', status_reason: 'SWITCHED_OFF' })
    })
  })

  it.each([
    ['during the bars read', 'bars'],
    ['between the bars’ rename and the state’s', 'rename'],
  ])('writes ENDED, never LIVE, when the switch is lost %s', async (_label, when) => {
    const { bars, tick } = rig()
    await tick(NOW_MS)
    const read = bars.readOhlcBars.bind(bars)
    if (when === 'bars') {
      bars.readOhlcBars = (...args) => { setScanSwitch(temp.db, account.id, { on: false }); return read(...args) }
    } else {
      vi.mocked(fs.promises.rename).mockImplementationOnce(async (from, to) => {
        await RENAME(from, to)
        setScanSwitch(temp.db, account.id, { on: false })
      })
    }
    await tick(NOW_MS + 65_000)
    expect(seen).toEqual(['53270668:LIVE', '53270668:ENDED'])
    expect(ended()).toMatchObject({ status: 'ENDED', status_reason: 'SWITCHED_OFF' })
  })
})
