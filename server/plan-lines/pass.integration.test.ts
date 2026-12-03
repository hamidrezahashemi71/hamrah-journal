import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { drawsNothing } from '../../shared/plan-lines/input.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { createAccount, deleteAccount, setAccountArchived } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { setChartLines, setShowOnChart } from '../repository/plan-chart.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import { markMissed } from '../repository/plan-missed.ts'
import { INSTANT, makeAccount, makeCardOfKind, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createPlanLinesFiles, type PlanLinesFiles } from './files.ts'
import { createPlanLinesPass } from './pass.ts'

/**
 * **His marked open plans, written for «Hamrah Prep» by the loop's pass** (PLAN-LINES-1, D-960) — a real journal, real
 * files in a temp folder. The test database gives every account XAUUSD and US30 (`defineForEveryNewAccount`), so a
 * bound account has two files. Red-proof, against this file alone: the mark's filter dropped from `plansFilesOf` —
 * "an unmarked open plan is not there" and the 0-plan file failed.
 */
const ALPARI = 53_238_766
const FENEFX = 96_440
const DAY = '2026-11-11'
/** 10:00 on the broker's clock (UTC+2). */
const NOW = new Date('2026-11-11T08:00:00Z')
const EOL = '\r\n'

let temp: TempDb
let folder: string
let alpari: string
let reported: string[]
let ids = 0

const fileOf = (login: number, symbol: string, rows: readonly string[], day = DAY): string =>
  [`#hamrah-plans v1,${String(login)},${symbol},${day}`, 'plan_id,label,side,kind,price,source', ...rows, `#end,${String(rows.length)}`, ''].join(EOL)
/** POSITION's prices (fixtures.ts): 4394.12 / 4389.41 / 4403.54 at XAUUSD's 2 digits. */
const full = (id: string, clock = '10:42'): string[] =>
  [`${id},LONG ${clock},LONG,E,4394.12,field`, `${id},LONG ${clock},LONG,S,4389.41,field`, `${id},LONG ${clock},LONG,T,4403.54,field`]
const read = (login: number, symbol: string): string => fs.readFileSync(path.join(folder, `plans_${String(login)}_${symbol}.csv`), 'latin1')
const names = (): string[] => fs.readdirSync(folder).sort()

const bound = (name: string, login: number, clock = true): string => {
  const id = createAccount(temp.db, makeAccount({ name, mt5_account_number: login })).id
  if (clock) recordOffset(temp.db, { account_id: id, login, broker_day: DAY, offset_minutes: 120, measured_at: INSTANT })
  return id
}
const plan = (accountId: string, over: Partial<Card> = {}, marked = true): Card => {
  const card = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, { id: testId(`plan${String((ids += 1))}`), day: DAY, occurred_at: `${DAY}T10:42:00+03:30`, ...over }), BY_OWNER)
  if (marked) expect(setShowOnChart(temp.db, card.id, true)).not.toBeNull()
  return card
}
/** The real files, with each write counted — and the first `failures` of them refused as MetaTrader's open handle would. */
const counted = (failures = 0, where = folder) => {
  const inner = createPlanLinesFiles(where)
  let writes = 0
  let refusals = failures
  const files: PlanLinesFiles = {
    ready: () => inner.ready(),
    list: () => inner.list(),
    read: (name) => inner.read(name),
    write: (name, text) => {
      if (refusals > 0) {
        refusals -= 1
        throw Object.assign(new Error(`EPERM: operation not permitted, rename '${name}.tmp'`), { code: 'EPERM' })
      }
      writes += 1
      inner.write(name, text)
    },
  }
  return { files, writes: () => writes }
}
const passOver = (files: PlanLinesFiles, sim = false) => createPlanLinesPass({ db: temp.db, files, sim, overrides: () => ({}), report: (line) => { reported.push(line) } })
/** Since CHART-1 (D-1128) an account's folder holds its levels and settings files beside its plans files. */
const ALPARI_FILES = ['levels_53238766_US30.csv', 'levels_53238766_XAUUSD.csv', 'plans_53238766_US30.csv', 'plans_53238766_XAUUSD.csv', 'settings_53238766.csv']

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-plan-lines-'))
  alpari = bound('Alpari 25K', ALPARI)
  reported = []
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

describe('the files for 0, 1 and 3 marked plans', () => {
  it('nothing marked: every instrument of the account gets the empty envelope with its day — and nothing else is left', () => {
    plan(alpari, {}, false)
    passOver(counted().files).tick(NOW)
    expect(names()).toEqual(ALPARI_FILES)
    expect(read(ALPARI, 'XAUUSD')).toBe(fileOf(ALPARI, 'XAUUSD', []))
    expect(read(ALPARI, 'US30')).toBe(fileOf(ALPARI, 'US30', []))
  })

  it('one marked plan: its three rows in its symbol’s file, the other symbol’s empty', () => {
    const one = plan(alpari)
    passOver(counted().files).tick(NOW)
    expect(read(ALPARI, 'XAUUSD')).toBe(fileOf(ALPARI, 'XAUUSD', full(one.id)))
    expect(read(ALPARI, 'US30')).toBe(fileOf(ALPARI, 'US30', []))
  })

  it('three marked plans in the day’s order, each with the rows it has; an unmarked open plan is not there', () => {
    const first = plan(alpari)
    const second = plan(alpari, { occurred_at: `${DAY}T11:05:00+03:30`, direction: 'SHORT', entry_price_scaled: 440_000, stop_price_scaled: null, target_price_scaled: null })
    const third = plan(alpari, { occurred_at: `${DAY}T11:20:00+03:30`, entry_price_scaled: null })
    plan(alpari, { occurred_at: `${DAY}T11:30:00+03:30` }, false)
    passOver(counted().files).tick(NOW)
    expect(read(ALPARI, 'XAUUSD')).toBe(fileOf(ALPARI, 'XAUUSD', [
      ...full(first.id),
      `${second.id},SHORT 11:05,SHORT,E,4400.00,field`,
      `${third.id},LONG 11:20,LONG,S,4389.41,field`, `${third.id},LONG 11:20,LONG,T,4403.54,field`,
    ]))
  })

  it('a line switched off in «پنل پلن‌ها» leaves the file on the next tick, the rest of the plan stays; back on, it returns (UX-11 item 3)', () => {
    const one = plan(alpari)
    const other = plan(alpari, { occurred_at: `${DAY}T11:05:00+03:30` })
    const { files, writes } = counted()
    const pass = passOver(files)
    expect(setChartLines(temp.db, one.id, { entry: true, stop: false, target: true }, drawsNothing, '2026-11-11T08:00:00.000Z')).not.toBeNull()
    expect(setChartLines(temp.db, other.id, { entry: false, stop: false, target: true }, drawsNothing, '2026-11-11T08:00:00.000Z')).not.toBeNull()
    pass.tick(NOW)
    const [e, , t] = full(one.id)
    expect(read(ALPARI, 'XAUUSD')).toBe(fileOf(ALPARI, 'XAUUSD', [e ?? '', t ?? '', full(other.id, '11:05')[2] ?? '']))
    const written = writes()
    expect(setChartLines(temp.db, one.id, { entry: true, stop: true, target: true }, drawsNothing, '2026-11-11T08:01:00.000Z')).not.toBeNull()
    pass.tick(NOW)
    expect(writes()).toBe(written + 1)
    expect(read(ALPARI, 'XAUUSD')).toBe(fileOf(ALPARI, 'XAUUSD', [...full(one.id), full(other.id, '11:05')[2] ?? '']))
  })
})

describe('what changes the file, and what does not', () => {
  it('a plan’s price changed: rewritten on the next tick; a quiet tick writes nothing', () => {
    const one = plan(alpari)
    const { files, writes } = counted()
    const pass = passOver(files)
    pass.tick(NOW)
    expect(writes()).toBe(5) // two plans files, two levels files, the settings file
    // Any writer of the plan — the form, a sync, the sweep — is a row changed; the pass reads the row.
    temp.db.prepare('UPDATE cards SET entry_price_scaled = 439_500 WHERE id = ?').run(one.id)
    pass.tick(NOW)
    expect(writes()).toBe(6)
    expect(read(ALPARI, 'XAUUSD')).toContain(`${one.id},LONG 10:42,LONG,E,4395.00,field`)
    pass.tick(NOW)
    expect(writes()).toBe(6)
  })

  it('withdrawn, «از دست رفت» and filled: each plan’s rows gone on the next tick', () => {
    const withdrawn = plan(alpari)
    const missed = plan(alpari, { occurred_at: `${DAY}T11:00:00+03:30` })
    const filled = plan(alpari, { occurred_at: `${DAY}T11:10:00+03:30` })
    const pass = passOver(counted().files)
    pass.tick(NOW)
    expect(read(ALPARI, 'XAUUSD').split(EOL)).toHaveLength(2 + 9 + 2)
    withdrawPlan(temp.db, withdrawn.id, { id: testId('closure'), at: `${DAY}T11:15:00+03:30` }, BY_OWNER)
    markMissed(temp.db, missed.id, { utc: `${DAY}T07:50:00.000Z`, withOffset: `${DAY}T11:20:00+03:30` }, BY_OWNER)
    createCard(temp.db, makeTradeCard(alpari, { day: DAY, occurred_at: `${DAY}T11:25:00+03:30`, from_plan_card_id: filled.id }), BY_OWNER)
    pass.tick(NOW)
    expect(read(ALPARI, 'XAUUSD')).toBe(fileOf(ALPARI, 'XAUUSD', []))
  })

  it('the broker day’s turn re-stamps the file; the plan is still drawn', () => {
    const one = plan(alpari)
    const pass = passOver(counted().files)
    pass.tick(NOW)
    pass.tick(new Date('2026-11-11T22:00:00Z')) // 00:00 on the broker's clock
    expect(read(ALPARI, 'XAUUSD')).toBe(fileOf(ALPARI, 'XAUUSD', full(one.id), '2026-11-12'))
  })

  it('a file cleared under it — the folder emptied by hand — is written again on the next tick', () => {
    const one = plan(alpari)
    const pass = passOver(counted().files)
    pass.tick(NOW)
    fs.rmSync(path.join(folder, 'plans_53238766_XAUUSD.csv'))
    pass.tick(NOW)
    expect(read(ALPARI, 'XAUUSD')).toBe(fileOf(ALPARI, 'XAUUSD', full(one.id)))
  })

  it('a restart rewrites nothing that is already right', () => {
    plan(alpari)
    passOver(counted().files).tick(NOW)
    const again = counted()
    passOver(again.files).tick(NOW)
    expect(again.writes()).toBe(0)
  })
})

describe('whose file, and when none', () => {
  it('two accounts on one symbol never share a file: each login’s holds its own plans alone', () => {
    const fenefx = bound('FeneFX', FENEFX)
    const mine = plan(alpari)
    const theirs = plan(fenefx, { occurred_at: `${DAY}T09:15:00+03:30` })
    passOver(counted().files).tick(NOW)
    expect(read(ALPARI, 'XAUUSD')).toBe(fileOf(ALPARI, 'XAUUSD', full(mine.id)))
    expect(read(FENEFX, 'XAUUSD')).toBe(fileOf(FENEFX, 'XAUUSD', full(theirs.id, '09:15')))
  })

  it('an unbound, an archived and a clockless account write nothing — the last said once; nor does the simulator', () => {
    const loose = createAccount(temp.db, makeAccount({ name: 'Paper' })).id
    const archived = bound('Old', 777_001)
    const clockless = bound('New', 777_002, false)
    for (const id of [loose, archived, clockless]) plan(id)
    setAccountArchived(temp.db, archived, INSTANT)
    const pass = passOver(counted().files)
    pass.tick(NOW)
    pass.tick(NOW)
    expect(names()).toEqual([...ALPARI_FILES, 'settings_777002.csv']) // a clockless login's settings file names no day
    expect(reported.filter((line) => line.includes('New: its broker clock was never measured'))).toHaveLength(1)
    fs.rmSync(folder, { recursive: true, force: true })
    fs.mkdirSync(folder)
    passOver(counted().files, true).tick(NOW)
    expect(names()).toEqual([])
  })

  it('an account archived — even across a restart — or deleted: its files emptied, their day kept, never left drawing', () => {
    const fenefx = bound('FeneFX', FENEFX)
    plan(alpari)
    plan(fenefx)
    passOver(counted().files).tick(NOW)
    setAccountArchived(temp.db, alpari, INSTANT)
    deleteAccount(temp.db, temp.mediaRoot, fenefx)
    passOver(counted().files).tick(NOW)
    expect(read(ALPARI, 'XAUUSD')).toBe(fileOf(ALPARI, 'XAUUSD', []))
    expect(read(FENEFX, 'XAUUSD')).toBe(fileOf(FENEFX, 'XAUUSD', []))
  })

  it('not his journal — no files to write to — is silent', () => {
    plan(alpari)
    createPlanLinesPass({ db: temp.db, files: null, sim: false, overrides: () => ({}), report: (line) => { reported.push(line) } }).tick(NOW)
    expect(names()).toEqual([])
    expect(reported).toEqual([])
  })

  it('no prep folder: nothing written, no folder made, said once', () => {
    plan(alpari)
    const missing = path.join(folder, 'prep')
    const pass = passOver(counted(0, missing).files)
    pass.tick(NOW)
    pass.tick(NOW)
    expect(fs.existsSync(missing)).toBe(false)
    expect(reported.filter((line) => line.includes('no prep folder'))).toHaveLength(1)
  })

  it('the indicator’s own files are never touched — their bytes and their time stay', () => {
    plan(alpari)
    const prep = path.join(folder, '53238766_XAUUSD_20261111.csv')
    fs.writeFileSync(prep, 'the indicator’s 09:30 file', 'utf8')
    fs.utimesSync(prep, 1_000, 1_000)
    passOver(counted().files).tick(NOW)
    expect(fs.readFileSync(prep, 'utf8')).toBe('the indicator’s 09:30 file')
    expect(fs.statSync(prep).mtimeMs).toBe(1_000_000)
    expect(names()).toEqual(['53238766_XAUUSD_20261111.csv', ...ALPARI_FILES])
  })

  it('a write MetaTrader refuses is said once and tried again on the next tick', () => {
    const one = plan(alpari)
    const { files } = counted(2)
    const pass = passOver(files)
    pass.tick(NOW)
    expect(reported.filter((line) => line.includes('not written — EPERM'))).toHaveLength(2)
    pass.tick(NOW)
    expect(read(ALPARI, 'XAUUSD')).toBe(fileOf(ALPARI, 'XAUUSD', full(one.id)))
  })
})
