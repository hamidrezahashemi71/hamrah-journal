import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { PREP_HEADER, prepFileName } from '../../shared/prep/csv.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import { createAccount, setAccountArchived } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { getCard } from '../repository/cards.ts'
import { listAllPrepLevels, listAllPrepRuns } from '../repository/prep.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createPrepFiles, PREP_FOLDER_ENV, prepFolder } from './files.ts'
import { createPrepPass, STARTING_TICKS_MAX } from './pass.ts'

/**
 * **The indicator's folder, read by the loop's pass** (PREP-1, D-939, D-940) — real files in a temp folder, a real
 * journal. Red-proof, against this file alone: the today-only rule in `import.ts` loosened to "any day with a clock" —
 * "a file of an earlier broker day: facts only, no card" failed.
 */
const LOGIN = 53_238_766
const DAY = '2026-11-09'
const OFFSET = 120
/** 09:31 on the broker's clock (UTC+2) — a minute after the freeze. */
const NOW = new Date('2026-11-09T07:31:00Z')
const AT = `${DAY}T09:30:00`
const line = (kind: string, price = '', touches = '', label = ''): string => `${DAY},XAUUSD,${kind},${price},${touches},${label},${AT}`
const F1 = [
  line('CTX', '', '', 'RANGE;ratio=0.4257;move_atr=8.01;atr5=4.27;atr1=1.62;m5_bars=102'),
  line('PDH', '4107.05', '2'), line('PDL', '4025.89', '0'), line('OR-H', '4134.19', '2'), line('OR-L', '4053.82', '1'),
  line('RN', '4100.00', '', 'above'), line('RN', '4050.00', '', 'below'),
]
const fileOf = (body: readonly string[], end = body.length): string => [PREP_HEADER, ...body, `#end,${String(end)}`, ''].join('\r\n')

let temp: TempDb
let folder: string
let accountId: string
let reported: string[]
let status: GuardStatus
let sim: boolean

const write = (text: string, name = prepFileName(LOGIN, 'XAUUSD', DAY), mtime = 1_000): void => {
  const file = path.join(folder, name)
  fs.writeFileSync(file, text, 'latin1')
  fs.utimesSync(file, mtime, mtime)
}
let ids = 0
const pass = () => createPrepPass({
  db: temp.db, files: createPrepFiles(folder), calendar: undefined, status: () => status, now: () => NOW,
  newId: () => testId(`p${String((ids += 1))}`), sim, report: (text) => { reported.push(text) },
})
const runs = () => listAllPrepRuns(temp.db)
/** The guard, watching this account with a 200.00 budget. */
const watching = (): GuardStatus => ({
  state: 'watching', account_id: accountId, login: LOGIN, at: INSTANT, broker_day: DAY, unavailable: [], unpriced: [], scale_differs: [], no_recorder: [],
  budget: { budget_minor: 20_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 }, lock: null }, sizing: null, prop: null, prop_drawdown: null, trades: null,
  recorded_at: null, moves_at: null, day_pnl_minor: null, balance_at_day_start_minor: null, reader: 'never', calendar: 'none', price_unjudged: [],
  weights: { news_active: null, drawdown_active: true },
})
const ACCOUNT_LINE = 'حساب: بودجهٔ امروز 200.00 USD · تا سقف روزانه — · تا سقف کل — · نصف ریسک (3% از پیک): بله'

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-prep-'))
  accountId = createAccount(temp.db, makeAccount({ name: 'FeneFX demo', mt5_account_number: LOGIN })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: INSTANT })
  reported = []
  status = { state: 'off' }
  sim = false
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

describe('a whole file of today', () => {
  it('keeps the run and its levels as the file says them, and writes and links the card «پرپ خودکار 09:30»', () => {
    write(fileOf(F1))
    const watcher = pass()
    watcher.tick()
    const [run] = runs()
    expect(run).toMatchObject({
      account_id: accountId, broker_day: DAY, symbol: 'XAUUSD', label: 'RANGE', ratio_bp: 4257, move_atr_hundredths: 801,
      atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: AT, source: 'indicator',
    })
    expect(listAllPrepLevels(temp.db).map((level) => [level.kind, level.price_scaled, level.touches_48h])).toEqual([
      ['PDH', 410_705, 2], ['PDL', 402_589, 0], ['OR-H', 413_419, 2], ['OR-L', 405_382, 1], ['RN-ABOVE', 410_000, null], ['RN-BELOW', 405_000, null],
    ])
    const card = getCard(temp.db, run?.card_id ?? '')
    expect(card).toMatchObject({ kind: 'ANALYSIS', day: DAY, account_id: accountId, author: null, analysis_symbol: 'XAUUSD', timeframe: 'M5' })
    expect(card?.body.split('\n')[0]).toBe('پرپ خودکار 09:30 — XAUUSD · 2026-11-09')
    expect(card?.body).toContain('حساب: نامعلوم')
    expect(watcher.changedAt()).not.toBeNull()
    expect(reported).toEqual([])
  })

  it('writes the account line from the guard’s figures while it watches this account', () => {
    status = watching()
    write(fileOf(F1))
    pass().tick()
    expect(getCard(temp.db, runs()[0]?.card_id ?? '')?.body.split('\n').at(-1)).toBe(ACCOUNT_LINE)
  })
})

/**
 * **A file already there when the journal starts waits for the guard's first judgement** (UX-8 A5, D-979). The loop
 * runs its passes before the guard's tick, and its first tick comes five seconds after a start, so a file written at
 * 09:30 and found by a journal started later (his, on 2026-11-11, at 11:18 Tehran) was imported while the guard said
 * `starting` — and the card's account line, frozen at import, read «نامعلوم» all day though the header showed the
 * budget. Red-proof, this file alone: the pass's `starting` wait removed — the card was written on the first tick.
 */
describe('a start with the file already there', () => {
  it('waits while the guard is starting — nothing reported — and writes the account line once it watches', () => {
    status = { state: 'starting' }
    write(fileOf(F1))
    const watcher = pass()
    watcher.tick()
    expect(runs()).toEqual([])
    status = watching()
    watcher.tick()
    expect(getCard(temp.db, runs()[0]?.card_id ?? '')?.body.split('\n').at(-1)).toBe(ACCOUNT_LINE)
    expect(reported).toEqual([])
  })

  // data-integrity-reviewer m3: a guard whose first ticks all fail never leaves `starting` — the card still comes.
  it('waits a minute at most: after it, the card is written with the honest «نامعلوم»', () => {
    status = { state: 'starting' }
    write(fileOf(F1))
    const watcher = pass()
    for (let tick = 0; tick < STARTING_TICKS_MAX; tick += 1) watcher.tick()
    expect(runs()).toEqual([])
    watcher.tick()
    expect(getCard(temp.db, runs()[0]?.card_id ?? '')?.body).toContain('حساب: نامعلوم')
  })
})

describe('idempotent — the first file wins, frozen', () => {
  it('reads an unchanged file once, and a rewrite of the same bytes keeps one run and one card', () => {
    write(fileOf(F1))
    const watcher = pass()
    watcher.tick()
    watcher.tick()
    write(fileOf(F1), undefined, 2_000)
    watcher.tick()
    pass().tick()
    expect(runs()).toHaveLength(1)
    expect(temp.db.prepare("SELECT COUNT(*) AS n FROM cards WHERE kind = 'ANALYSIS'").get()).toEqual({ n: 1 })
    expect(reported).toEqual([])
  })

  it('keeps the first file when a later one says other figures — refused once, not every tick', () => {
    write(fileOf(F1))
    const watcher = pass()
    watcher.tick()
    write(fileOf(F1.map((one) => one.replace('4107.05', '4107.15'))), undefined, 2_000)
    watcher.tick()
    watcher.tick()
    expect(listAllPrepLevels(temp.db)[0]).toMatchObject({ kind: 'PDH', price_scaled: 410_705 })
    expect(reported).toEqual([`prep: ${prepFileName(LOGIN, 'XAUUSD', DAY)} not taken — DIFFERS: ${DAY} XAUUSD: the first file stands`])
  })

  it('waits for a file still being written, and takes it whole on a later tick', () => {
    write([PREP_HEADER, ...F1.slice(0, 3)].join('\r\n'))
    const watcher = pass()
    watcher.tick()
    expect(runs()).toEqual([])
    write(fileOf(F1), undefined, 2_000)
    watcher.tick()
    expect(runs()).toHaveLength(1)
    expect(reported).toEqual([])
  })
})

describe('what is not taken', () => {
  it('a file of an earlier broker day: facts only, no card — the day is over', () => {
    const earlier = F1.map((one) => one.replaceAll(DAY, '2026-11-06'))
    write(fileOf(earlier), prepFileName(LOGIN, 'XAUUSD', '2026-11-06'))
    pass().tick()
    expect(runs().map((run) => [run.broker_day, run.card_id])).toEqual([['2026-11-06', null]])
  })

  it('a login no account holds, an archived account’s, a symbol the account does not define, a malformed file — each reported', () => {
    write(fileOf(F1), prepFileName(LOGIN + 1, 'XAUUSD', DAY))
    write(fileOf(F1.map((one) => one.replace(',XAUUSD,', ',EURUSD,'))), prepFileName(LOGIN, 'EURUSD', DAY))
    write(fileOf(F1.slice(1)), prepFileName(LOGIN, 'XAUUSD', DAY))
    pass().tick()
    expect(runs()).toEqual([])
    expect(reported.map((text) => text.split(' — ')[1]?.split(':')[0]).sort()).toEqual(['KINDS', 'NO_ACCOUNT', 'NO_INSTRUMENT'])

    setAccountArchived(temp.db, accountId, INSTANT)
    write(fileOf(F1), undefined, 3_000)
    pass().tick()
    expect(runs()).toEqual([])
  })

  it('waits — never imports card-less — while the broker clock was never measured, and takes the file once it is', () => {
    temp.db.prepare('DELETE FROM broker_clock_offsets').run()
    write(fileOf(F1))
    const watcher = pass()
    watcher.tick()
    watcher.tick()
    expect(runs()).toEqual([])
    expect(reported).toEqual([`prep: ${prepFileName(LOGIN, 'XAUUSD', DAY)} waits — NO_CLOCK: the broker clock of FeneFX demo was never measured`])
    recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: INSTANT })
    watcher.tick()
    expect(runs().map((run) => run.card_id === null)).toEqual([false])
  })

  it('takes a file whose login is bound after it arrived, with no change to the file — reported once meanwhile', () => {
    const other = LOGIN + 1
    write(fileOf(F1), prepFileName(other, 'XAUUSD', DAY))
    const watcher = pass()
    watcher.tick()
    watcher.tick()
    expect([runs(), reported.length]).toEqual([[], 1])
    const bound = createAccount(temp.db, makeAccount({ name: 'Alpari demo', mt5_account_number: other })).id
    recordOffset(temp.db, { account_id: bound, login: other, broker_day: DAY, offset_minutes: OFFSET, measured_at: INSTANT })
    watcher.tick()
    expect(runs().map((run) => run.account_id)).toEqual([bound])
  })

  it('reports a read that throws once, and tries it again on the next tick', () => {
    write(fileOf(F1))
    let fails = 2
    const files = createPrepFiles(folder)
    const flaky = { list: () => files.list(), read: (name: string) => { if ((fails -= 1) >= 0) throw new Error('EBUSY'); return files.read(name) } }
    const watcher = createPrepPass({ db: temp.db, files: flaky, calendar: undefined, status: () => status, now: () => NOW, newId: () => testId(`p${String((ids += 1))}`), sim, report: (text) => { reported.push(text) } })
    watcher.tick()
    watcher.tick()
    expect([runs(), reported]).toEqual([[], [`prep: ${prepFileName(LOGIN, 'XAUUSD', DAY)} could not be read — EBUSY`]])
    watcher.tick()
    expect(runs()).toHaveLength(1)
  })

  it('a figure quoted finer than the instrument is refused whole', () => {
    write(fileOf(F1.map((one) => one.replace('4107.05', '4107.055'))))
    pass().tick()
    expect(runs()).toEqual([])
    expect(reported).toEqual([`prep: ${prepFileName(LOGIN, 'XAUUSD', DAY)} not taken — PRECISION: 4107.055`])
  })

  it('nothing at all in the simulator', () => {
    sim = true
    write(fileOf(F1))
    pass().tick()
    expect(runs()).toEqual([])
  })

  it('no folder is an empty folder; files other than .csv are not read', () => {
    fs.writeFileSync(path.join(folder, 'selftest-result.txt'), 'x')
    fs.mkdirSync(path.join(folder, 'selftest'))
    expect(createPrepFiles(folder).list()).toEqual([])
    expect(createPrepFiles(path.join(folder, 'none')).list()).toEqual([])
    expect(createPrepFiles(null).list()).toEqual([])
  })

  it('the journal’s own plans file, and its .tmp, are passed by: never read, never reported (PLAN-LINES-1, D-960)', () => {
    write('#hamrah-plans v1,53238766,XAUUSD,2026-11-09\r\nplan_id,label,side,kind,price,source\r\n#end,0\r\n', 'plans_53238766_XAUUSD.csv')
    write('half', 'plans_53238766_XAUUSD.csv.tmp')
    expect(createPrepFiles(folder).list()).toEqual([])
    pass().tick()
    expect(reported).toEqual([])
    expect(runs()).toEqual([])
  })
})

describe('the folder', () => {
  it('is the recorder’s folder’s prep\\ by default, and the override when one is set', () => {
    const appData = 'C:\\Users\\him\\AppData\\Roaming'
    expect(prepFolder({ APPDATA: appData })).toBe(path.join(appData, 'MetaQuotes', 'Terminal', 'Common', 'Files', 'HamrahJournal', 'prep'))
    expect(prepFolder({ APPDATA: appData, [PREP_FOLDER_ENV]: 'data-e2e/s1/mt5-prep' })).toBe(path.resolve('data-e2e/s1/mt5-prep'))
    expect(prepFolder({})).toBeNull()
  })
})
