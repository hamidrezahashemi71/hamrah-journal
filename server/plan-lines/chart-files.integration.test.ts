import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ChartLevelRow } from '../../shared/schemas/chart-level.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { createAccount, deleteAccount, setAccountArchived } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { putBackChartLevel } from '../repository/chart-levels.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { INSTANT, makeAccount, makeCardOfKind, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createPlanLinesFiles, type PlanLinesFiles } from './files.ts'
import { createPlanLinesPass } from './pass.ts'

/**
 * **The journal's other two files, and the plans file's two level lines** (CHART-1, D-1128; the plan's §2.2–2.3) — a real
 * journal, real files in a temp folder. His levels: the account's day and his kept ones, in his order, a removed one out,
 * across the broker day's turn; a row the file cannot carry left out and said, the rest drawn. His settings: one file per
 * bound login. Each kind of file emptied by its own envelope when no account asks for it. C and I by the one definition
 * of "may be in MetaTrader" — a filled plan's I too, which `listOpenPlans` would drop. A paused or stopped day changes none
 * of it (PAUSE-1: a display, never a gate). And `writeAccount` — session 2's routes write at once, never waiting a tick.
 * Nothing writes a level yet: rows are put in as a restore would.
 */
const ALPARI = 53_238_766
const DAY = '2026-11-11'
/** 10:00 on the broker's clock (UTC+2). */
const NOW = new Date('2026-11-11T08:00:00Z')
const AT = '2026-11-11T07:00:00.000Z'
const EOL = '\r\n'

let temp: TempDb
let folder: string
let alpari: string
let reported: string[]

const bound = (name: string, login: number, clock = true): string => {
  const id = createAccount(temp.db, makeAccount({ name, mt5_account_number: login })).id
  if (clock) recordOffset(temp.db, { account_id: id, login, broker_day: DAY, offset_minutes: 120, measured_at: INSTANT })
  return id
}
const level = (extra: Partial<ChartLevelRow> = {}): ChartLevelRow => {
  const row: ChartLevelRow = {
    id: randomUUID(), account_id: alpari, symbol: 'XAUUSD', day: DAY, price_scaled: 364_050, upper_scaled: null, price_scale: 100, label: 'سقف',
    kind: null, kept: 0, source_card_id: null, position: 0, created_at: AT, updated_at: AT, removed_at: null, ...extra,
  }
  putBackChartLevel(temp.db, row)
  return row
}
const text = (name: string): string | null => (fs.existsSync(path.join(folder, name)) ? fs.readFileSync(path.join(folder, name), 'utf8') : null)
const levelsFile = (login: number, symbol: string, rows: readonly string[], day = DAY): string =>
  [`#hamrah-levels v1,${String(login)},${symbol},${day}`, 'level_id,kind,price,upper,label', ...rows, `#end,${String(rows.length)}`, ''].join(EOL)
const settingsFile = (login: number, rows: readonly string[]): string => ['#hamrah-indicator v1,' + String(login), 'key,value', ...rows, `#end,${String(rows.length)}`, ''].join(EOL)
const plansRows = (login: number, symbol: string): string[] =>
  (text(`plans_${String(login)}_${symbol}.csv`) ?? '').split(EOL).filter((line) => /^[0-9a-f-]{36},/.test(line))

const passOver = (files: PlanLinesFiles | null = createPlanLinesFiles(folder), overrides: Record<string, string> = {}, sim = false) =>
  createPlanLinesPass({ db: temp.db, files, sim, overrides: () => overrides, report: (line) => { reported.push(line) } })

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-chart-files-'))
  alpari = bound('Alpari 25K', ALPARI)
  reported = []
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

describe('his levels file', () => {
  it('holds the day’s levels and his kept ones, in his order \u2014 a removed one, another symbol’s and another account’s never', () => {
    const fene = bound('FeneFX', 96_440)
    const zone = level({ position: 1, price_scaled: 362_500, upper_scaled: 362_890, kind: 'ZONE', label: 'ناحیه، فروش, با کاما' })
    const first = level({ position: 0, kind: 'RESISTANCE' })
    const kept = level({ position: 2, day: '2026-11-09', kept: 1, kind: 'SUPPORT', price_scaled: 360_750, label: 'کف' })
    level({ position: 3, day: '2026-11-10', price_scaled: 359_000, label: 'دیروز، ماندگار نشده' })
    level({ position: 4, removed_at: '2026-11-11T07:30:00.000Z', label: 'برداشته' })
    level({ symbol: 'US30', price_scale: 10, price_scaled: 445_125, label: 'RN' })
    level({ account_id: fene, label: 'FeneFX' })
    passOver().tick(NOW)
    expect(text('levels_53238766_XAUUSD.csv')).toBe(levelsFile(ALPARI, 'XAUUSD', [
      `${first.id},R,3640.50,,سقف`, `${zone.id},Z,3625.00,3628.90,ناحیه، فروش, با کاما`, `${kept.id},S,3607.50,,کف`,
    ]))
    expect(text('levels_53238766_US30.csv')).toContain(',-,44512.5,,RN\r\n#end,1\r\n')
    expect(text('levels_96440_XAUUSD.csv')).toContain(',-,3640.50,,FeneFX\r\n#end,1\r\n')
  })

  it('turns with the broker day: an unkept level leaves the chart, a kept one is written again under the new day', () => {
    const today = level({ label: 'امروز' })
    const kept = level({ position: 1, kept: 1, label: 'ماندگار' })
    const pass = passOver()
    pass.tick(NOW)
    expect(text('levels_53238766_XAUUSD.csv')).toBe(levelsFile(ALPARI, 'XAUUSD', [`${today.id},-,3640.50,,امروز`, `${kept.id},-,3640.50,,ماندگار`]))
    pass.tick(new Date('2026-11-11T22:00:00Z')) // 00:00 on the broker's clock
    expect(text('levels_53238766_XAUUSD.csv')).toBe(levelsFile(ALPARI, 'XAUUSD', [`${kept.id},-,3640.50,,ماندگار`], '2026-11-12'))
  })

  it('leaves out a level written at a scale its instrument no longer has, says so once, and draws the rest', () => {
    const fine = level({ label: 'درست' })
    const off = level({ position: 1, price_scale: 1000, price_scaled: 3_640_500, label: 'مقیاس دیگر' })
    const pass = passOver()
    pass.tick(NOW)
    pass.tick(NOW)
    expect(text('levels_53238766_XAUUSD.csv')).toBe(levelsFile(ALPARI, 'XAUUSD', [`${fine.id},-,3640.50,,درست`]))
    expect(reported.filter((line) => line.includes(`level ${off.id} (scale)`))).toHaveLength(1)
  })
})

describe('his settings file', () => {
  it('is one per bound login, his overrides sorted \u2014 a clockless login’s too, which names no day', () => {
    bound('New', 777_002, false)
    passOver(undefined, { level_text: 'price', day_hl: '1' }).tick(NOW)
    expect(text('settings_53238766.csv')).toBe(settingsFile(ALPARI, ['day_hl,1', 'level_text,price']))
    expect(text('settings_777002.csv')).toBe(settingsFile(777_002, ['day_hl,1', 'level_text,price']))
    expect(text('plans_777002_XAUUSD.csv')).toBeNull()
    expect(text('levels_777002_XAUUSD.csv')).toBeNull()
  })

  it('says nothing set as a file with no row \u2014 until the store of session 2, always so', () => {
    passOver().tick(NOW)
    expect(text('settings_53238766.csv')).toBe(settingsFile(ALPARI, []))
  })
})

describe('the journal writes its three names and nothing else (the plan’s never-cut guard)', () => {
  it('refuses any other name before a byte is written \u2014 the indicator’s own files, a status file, a path, a stray name', () => {
    const files = createPlanLinesFiles(folder)
    for (const name of ['53238766_XAUUSD_20261111.csv', 'status_53238766_XAUUSD_M5.txt', '../levels_53238766_XAUUSD.csv', 'notes.csv', 'plans_53238766_XAUUSD.csv.tmp']) {
      expect(() => { files.write(name, new Uint8Array([35])) }, name).toThrow(/not one of the journal's files/)
    }
    expect(fs.readdirSync(folder)).toEqual([])
  })
})

describe('a file no account asks for any more', () => {
  it('is emptied by its own kind’s envelope \u2014 the plans, the levels and the settings of an account archived or deleted', () => {
    const fene = bound('FeneFX', 96_440)
    level()
    level({ account_id: fene })
    passOver(undefined, { day_hl: '1' }).tick(NOW)
    setAccountArchived(temp.db, alpari, INSTANT)
    deleteAccount(temp.db, temp.mediaRoot, fene)
    passOver(undefined, { day_hl: '1' }).tick(NOW)
    for (const login of [ALPARI, 96_440]) {
      expect(text(`levels_${String(login)}_XAUUSD.csv`)).toBe(levelsFile(login, 'XAUUSD', []))
      expect(text(`settings_${String(login)}.csv`)).toBe(settingsFile(login, []))
      expect(text(`plans_${String(login)}_XAUUSD.csv`)).toBe([`#hamrah-plans v1,${String(login)},XAUUSD,${DAY}`, 'plan_id,label,side,kind,price,source', '#end,0', ''].join(EOL))
    }
  })

  it('is left alone when its bytes are not its kind’s \u2014 a stray file under the journal’s name is not overwritten', () => {
    fs.writeFileSync(path.join(folder, 'levels_999999_XAUUSD.csv'), '#hamrah-plans v1,999999,XAUUSD,2026-11-11\r\n', 'utf8')
    passOver().tick(NOW)
    expect(text('levels_999999_XAUUSD.csv')).toBe('#hamrah-plans v1,999999,XAUUSD,2026-11-11\r\n')
  })
})

describe('the plans file’s two level lines (C and I)', () => {
  let ids = 0
  const plan = (over: Partial<Card> = {}): Card => createCard(temp.db, makeCardOfKind(alpari, CARD_KINDS.PLAN, {
    day: DAY, occurred_at: `${DAY}T10:42:00+03:30`, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 410_705, stop_price_scaled: 410_000,
    target_price_scaled: 412_010, invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 409_820, volume_lots_hundredths: 10, ...over,
  }), BY_OWNER)
  const lines = (planId: string, cancel: 0 | 1, invalidation: 0 | 1): void => {
    // Nothing writes them before the send dialog's checkbox (CHART-1's commit 11): put in as that send would leave them.
    temp.db.prepare(`INSERT INTO plan_chart_lines (card_id, show_entry, show_stop, show_target, set_at, show_cancel, show_invalidation)
      VALUES (?, 1, 1, 1, ?, ?, ?) ON CONFLICT (card_id) DO UPDATE SET show_cancel = excluded.show_cancel, show_invalidation = excluded.show_invalidation`).run(planId, AT, cancel, invalidation)
  }
  const order = (planId: string, status: ExecutorOrder['status'], created: string, extra: Partial<ExecutorOrder> = {}): ExecutorOrder => insertExecutorOrder(temp.db, {
    id: `o${String((ids += 1)).padStart(7, '0')}`, account_id: alpari, plan_card_id: planId, login: ALPARI, status, refusal: null, retcode: null, risk_minor: 5_000,
    expires_broker: '2026-11-11T22:00:00', order_ticket: status === 'SENT' ? null : 'ORDER:385816903', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null,
    cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: '4103.50', cancel_when: 'GE', expiry_kind: null,
    ended_broker: null, ended_cause: null, expires_at: '2026-11-11T20:00:00.000Z', replaces: null, last_ack_n: 0, created_at: created, updated_at: created, ...extra,
  })
  const kinds = (): string[] => plansRows(ALPARI, 'XAUUSD').map((row) => row.split(',')[3] ?? '')

  it('draws C at a live order’s condition and I with it \u2014 on a plan that is not on the chart, its three lines no matter', () => {
    const one = plan()
    lines(one.id, 1, 1)
    order(one.id, 'PLACED', '2026-11-11T07:10:00.000Z')
    passOver().tick(NOW)
    expect(plansRows(ALPARI, 'XAUUSD')).toEqual([`${one.id},LONG 10:42,LONG,C,4103.50,field`, `${one.id},LONG 10:42,LONG,I,4098.20,field`])
  })

  it('takes C away when the order fills, and keeps I while the trade from the plan is open \u2014 a filled plan is still drawn here', () => {
    const one = plan()
    lines(one.id, 1, 1)
    const placed = order(one.id, 'PLACED', '2026-11-11T07:10:00.000Z')
    const pass = passOver()
    pass.tick(NOW)
    temp.db.prepare("UPDATE executor_orders SET status = 'FILLED', position_ticket = 'POSITION:385816904' WHERE id = ?").run(placed.id)
    const trade = createCard(temp.db, makeTradeCard(alpari, { day: DAY, occurred_at: `${DAY}T11:25:00+03:30`, from_plan_card_id: one.id, mt5_ticket: 'DEAL:400000001', mt5_position_ticket: 'POSITION:385816904' }), BY_OWNER)
    pass.tick(NOW)
    expect(kinds()).toEqual(['I'])
    createCard(temp.db, makeCardOfKind(alpari, CARD_KINDS.RESULT, { day: DAY, occurred_at: `${DAY}T12:05:00+03:30`, settles_card_id: trade.id, closed_volume_lots_hundredths: null }), BY_OWNER)
    pass.tick(NOW)
    expect(kinds()).toEqual([])
  })

  it('draws nothing for a SENT order past its window, a refused or doubtful one, an ended one, or a plan in the bin', () => {
    const stale = plan({ occurred_at: `${DAY}T09:00:00+03:30` })
    const refused = plan({ occurred_at: `${DAY}T09:10:00+03:30` })
    const ended = plan({ occurred_at: `${DAY}T09:20:00+03:30` })
    const binned = plan({ occurred_at: `${DAY}T09:30:00+03:30` })
    for (const one of [stale, refused, ended, binned]) lines(one.id, 1, 1)
    order(stale.id, 'SENT', '2026-11-10T07:00:00.000Z', { expires_at: '2026-11-10T20:00:00.000Z', expires_broker: '2026-11-10T22:00:00' })
    order(refused.id, 'REFUSED', '2026-11-11T07:00:00.000Z', { order_ticket: null, refusal: 'SEND_FAILED', retcode: 10_031 })
    order(ended.id, 'EXPIRED', '2026-11-11T06:00:00.000Z', { ended_broker: '2026-11-11T09:00:00' })
    order(binned.id, 'PLACED', '2026-11-11T07:10:00.000Z')
    deleteCard(temp.db, binned.id, `${DAY}T10:30:00+03:30`)
    passOver().tick(NOW)
    expect(kinds()).toEqual([])
  })

  it('never draws an order sent under a login the account was bound to before (D-1103), nor I for a trade in the bin', () => {
    const rebound = plan()
    lines(rebound.id, 1, 1)
    order(rebound.id, 'PLACED', '2026-11-11T07:10:00.000Z', { login: 96_440 })
    const binned = plan({ occurred_at: `${DAY}T09:00:00+03:30` })
    lines(binned.id, 0, 1)
    const trade = createCard(temp.db, makeTradeCard(alpari, { day: DAY, occurred_at: `${DAY}T11:25:00+03:30`, from_plan_card_id: binned.id, mt5_ticket: 'DEAL:400000002', mt5_position_ticket: 'POSITION:385816905' }), BY_OWNER)
    const pass = passOver()
    pass.tick(NOW)
    expect(kinds()).toEqual(['I'])
    deleteCard(temp.db, trade.id, `${DAY}T11:30:00+03:30`)
    pass.tick(NOW)
    expect(kinds()).toEqual([])
  })

  it('follows the newer of a replace pair, and falls back to the old order when the replacement is refused', () => {
    const one = plan()
    lines(one.id, 1, 0)
    const old = order(one.id, 'PLACED', '2026-11-11T07:00:00.000Z', { cancel_price: '4103.50' })
    const next = order(one.id, 'SENT', '2026-11-11T07:55:00.000Z', { cancel_price: '4104.00', replaces: old.id })
    const pass = passOver()
    pass.tick(NOW)
    expect(plansRows(ALPARI, 'XAUUSD')).toEqual([`${one.id},LONG 10:42,LONG,C,4104.00,field`])
    temp.db.prepare("UPDATE executor_orders SET status = 'REFUSED', refusal = 'TOO_CLOSE' WHERE id = ?").run(next.id)
    pass.tick(NOW)
    expect(plansRows(ALPARI, 'XAUUSD')).toEqual([`${one.id},LONG 10:42,LONG,C,4103.50,field`])
  })
})

describe('one file’s trouble is that file’s alone (data-integrity-reviewer’s finding 1 on the diff)', () => {
  // A row the table holds but the schema refuses: 36 characters, no uuid — a damaged journal, never one his writes make.
  const damaged = (): void => {
    temp.db.prepare(`INSERT INTO chart_levels (id, account_id, symbol, day, price_scaled, upper_scaled, price_scale, label, kind, kept, source_card_id, position, created_at, updated_at, removed_at)
      VALUES ('zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz', ?, 'XAUUSD', ?, 364050, NULL, 100, 'x', NULL, 0, NULL, 0, ?, ?, NULL)`).run(alpari, DAY, AT, AT)
  }

  it('a level that will not read keeps its own file as it was, says so once, and every other file is written', () => {
    const fene = bound('FeneFX', 96_440)
    const before = level({ label: 'پیش' })
    const pass = passOver()
    pass.tick(NOW)
    damaged()
    level({ account_id: fene, label: 'FeneFX' })
    pass.tick(NOW)
    pass.tick(NOW)
    expect(text('levels_53238766_XAUUSD.csv')).toBe(levelsFile(ALPARI, 'XAUUSD', [`${before.id},-,3640.50,,پیش`]))
    expect(reported.filter((line) => line.includes('levels_53238766_XAUUSD.csv not written'))).toHaveLength(1)
    expect(text('levels_96440_XAUUSD.csv')).toContain(',-,3640.50,,FeneFX\r\n#end,1\r\n')
    expect(text('plans_53238766_XAUUSD.csv')).not.toBeNull()
    expect(pass.writeAccount(alpari, NOW)).toBe('pending')
  })

  it('an account whose files cannot be named is said once, none of its files is emptied, and the others are written', () => {
    const fene = bound('FeneFX', 96_440)
    level()
    const pass = passOver()
    pass.tick(NOW)
    const before = text('levels_53238766_XAUUSD.csv')
    // An instrument the table holds and the schema refuses (no such symbol shape): the account's files cannot be named.
    temp.db.prepare(`INSERT INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
      VALUES (?, 'xau.usd', 100, 10000, 1, 1, 'SEEDED', ?, ?)`).run(alpari, AT, AT)
    level({ account_id: fene, label: 'FeneFX' })
    pass.tick(NOW)
    pass.tick(NOW)
    expect(text('levels_53238766_XAUUSD.csv')).toBe(before)
    expect(reported.filter((line) => line.includes('Alpari 25K: its files could not be read'))).toHaveLength(1)
    expect(text('levels_96440_XAUUSD.csv')).toContain(',-,3640.50,,FeneFX\r\n#end,1\r\n')
    expect(passOver().writeAccount(alpari, NOW)).toBe('pending')
  })
})

describe('a paused or stopped day (PAUSE-1)', () => {
  it('changes none of the files \u2014 they are a display, never a gate', () => {
    level()
    const pass = passOver(undefined, { day_hl: '1' })
    pass.tick(NOW)
    const before = fs.readdirSync(folder).sort().map((name) => [name, text(name)])
    temp.db.prepare(`INSERT INTO day_pauses (id, account_id, broker_day, paused_at, span, ends_at) VALUES (?, ?, ?, '2026-11-11T07:30:00.000Z', 'UNTIL_RESUMED', '2026-11-11T22:00:00.000Z')`).run(randomUUID(), alpari, DAY)
    pass.tick(NOW)
    expect(fs.readdirSync(folder).sort().map((name) => [name, text(name)])).toEqual(before)
    temp.db.prepare(`INSERT INTO day_ends (id, account_id, broker_day, ended_at, ended_by, end_note) VALUES (?, ?, ?, '2026-11-11T07:45:00.000Z', 'MANUAL', NULL)`).run(randomUUID(), alpari, DAY)
    pass.tick(NOW)
    expect(fs.readdirSync(folder).sort().map((name) => [name, text(name)])).toEqual(before)
  })
})

describe('writeAccount \u2014 a write that cannot wait for the tick', () => {
  it('writes the account’s files at once and says written; a quiet second call writes nothing and says written', () => {
    const one = level()
    const pass = passOver()
    expect(pass.writeAccount(alpari, NOW)).toBe('written')
    expect(text('levels_53238766_XAUUSD.csv')).toBe(levelsFile(ALPARI, 'XAUUSD', [`${one.id},-,3640.50,,سقف`]))
    expect(pass.writeAccount(alpari, NOW)).toBe('written')
  })

  it('says pending when a write is refused \u2014 the next tick puts it right', () => {
    const one = level()
    const inner = createPlanLinesFiles(folder)
    let refusals = 1
    const files: PlanLinesFiles = {
      ...inner,
      write: (name, bytes) => {
        if (name.startsWith('levels_') && refusals > 0) {
          refusals -= 1
          throw Object.assign(new Error(`EPERM: operation not permitted, rename '${name}.tmp'`), { code: 'EPERM' })
        }
        inner.write(name, bytes)
      },
    }
    const pass = passOver(files)
    expect(pass.writeAccount(alpari, NOW)).toBe('pending')
    pass.tick(NOW)
    expect(text('levels_53238766_XAUUSD.csv')).toBe(levelsFile(ALPARI, 'XAUUSD', [`${one.id},-,3640.50,,سقف`]))
  })

  it('says none where this journal writes no file: not his journal, the simulator, an unbound, archived or clockless account', () => {
    const loose = createAccount(temp.db, makeAccount({ name: 'Paper' })).id
    const clockless = bound('New', 777_002, false)
    expect(passOver(null).writeAccount(alpari, NOW)).toBe('none')
    expect(passOver(undefined, {}, true).writeAccount(alpari, NOW)).toBe('none')
    expect(passOver().writeAccount(loose, NOW)).toBe('none')
    expect(passOver().writeAccount(clockless, NOW)).toBe('none')
    setAccountArchived(temp.db, alpari, INSTANT)
    expect(passOver().writeAccount(alpari, NOW)).toBe('none')
    expect(fs.readdirSync(folder)).toEqual([])
  })
})
