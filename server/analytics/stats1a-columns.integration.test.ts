import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { getCardKind } from '../../shared/card-kinds/index.ts'
import { openDb, type Db } from '../db/connection.ts'
import { createCard } from '../repository/cards.ts'
import { getGuardSettings, saveGuardSettings } from '../repository/guard-settings.ts'
import { DAY, NEXT_DAY, seedAnalyticsJournal } from '../test-support/analytics-journal.ts'
import { makeCardOfKind, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportAnalytics } from './export.ts'

/**
 * **STATS-1A's columns, in the export** (D-894, D-895) — every expected cell by hand from `analytics-journal.ts`'s own
 * comment and rows: the win at 10:30 (+03:30, 07:00Z) from the FIRST_TOUCH plan; the loss at 09:00Z, the minute the
 * 08:00Z «از دست رفت» window closes (half-open); ANGRY set at 09:35Z, so the two later trades fill under Q1; «پایان روز»
 * at 13:00Z, after every fill. The day's P/L: +9.42 − 23.55 + 5.00 + 1.00 = −8.13 on an opening 10,000.00. Added here:
 * an open trade at 08:30Z, inside the urge window, and a 500.00 deposit on the next day — balance, never P/L (D-340).
 */
let temp: TempDb
let reader: Db
let root: string
let seeded: ReturnType<typeof seedAnalyticsJournal>
beforeEach(() => {
  temp = makeTempDb()
  seeded = seedAnalyticsJournal(temp.db)
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-stats1a-analytics-'))
})
afterEach(() => {
  reader.close()
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function rowsOf(view: string): Record<string, string>[] {
  reader = openDb(temp.dbFile, { readonly: true })
  const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId: null, from: null, to: null, today: NEXT_DAY, tempName: 'stats1a' })
  const [header, ...lines] = fs.readFileSync(path.join(folder, `${view}.csv`), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  return lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
}

const pick = (row: Record<string, string> | undefined, names: readonly string[]) => Object.fromEntries(names.map((name) => [name, row?.[name]]))

describe('the export’s STATS-1A columns', () => {
  it('says which sizing-panel rows stood at each fill, when each trade closed, and his adherence answer', () => {
    temp.db.prepare("UPDATE cards SET plan_adherence = 'PARTLY' WHERE id = ?").run(seeded.trades.win.id)
    const urge = createCard(temp.db, makeTradeCard(seeded.account.id, { day: DAY, occurred_at: `${DAY}T12:00:00+03:30` }), { by: 'owner' })
    const trades = rowsOf('v_trades_enriched')
    const of = (id: string) => pick(trades.find((row) => row.card_id === id), ['gates_at_fill', 'closed_at', 'closed_day', 'plan_adherence'])
    expect(of(seeded.trades.win.id)).toEqual({ gates_at_fill: 'FIRST_TOUCH', closed_at: `${DAY}T11:30:00+03:30`, closed_day: DAY, plan_adherence: 'PARTLY' })
    expect(of(seeded.trades.loss.id)).toEqual({ gates_at_fill: '', closed_at: `${DAY}T13:00:00+03:30`, closed_day: DAY, plan_adherence: '' })
    expect(of(seeded.trades.noStop.id)).toMatchObject({ gates_at_fill: 'Q1' })
    expect(of(seeded.trades.bare.id)).toMatchObject({ gates_at_fill: 'Q1', closed_day: DAY })
    expect(of(urge.id)).toEqual({ gates_at_fill: 'MISSED_URGE', closed_at: '', closed_day: '', plan_adherence: '' })
    // The four columns follow `actor`, which stays where SIM-4 put it (C6: no column moves); STATS-1B's come after them.
    const keys = Object.keys(trades[0] ?? {})
    expect(keys.slice(keys.indexOf('actor'), keys.indexOf('actor') + 5)).toEqual(['actor', 'plan_adherence', 'gates_at_fill', 'closed_at', 'closed_day'])
    expect(keys.indexOf('actor')).toBe(keys.indexOf('plan_invalidated_at') + 1)
  })

  it('gives each day its balance by the day cards are filed under, and the firm’s two limits as Settings stand', () => {
    saveGuardSettings(temp.db, seeded.account.id, { ...getGuardSettings(temp.db, seeded.account.id), prop_daily_dd_max_bp: 500, prop_total_dd_max_bp: 1200, prop_total_dd_mode: 'trailing' }, '2026-10-13T00:00:00Z')
    createCard(temp.db, makeCardOfKind(seeded.account.id, getCardKind('BALANCE'), { day: NEXT_DAY, occurred_at: `${NEXT_DAY}T10:00:00+03:30`, amount_minor: 50_000 }), { by: 'system' })
    const days = rowsOf('v_days')
    const names = ['initial_balance', 'balance_start', 'pnl_day', 'balance_end', 'r30_limit_bp', 'r30_basis', 'r31_limit_bp', 'r31_mode']
    expect(days.map((row) => pick(row, ['journal_day', ...names]))).toEqual([
      { journal_day: DAY, initial_balance: '10000.00', balance_start: '10000.00', pnl_day: '-8.13', balance_end: '9991.87', r30_limit_bp: '500', r30_basis: 'equity_sod', r31_limit_bp: '1200', r31_mode: 'trailing' },
      { journal_day: NEXT_DAY, initial_balance: '10000.00', balance_start: '9991.87', pnl_day: '0.00', balance_end: '10491.87', r30_limit_bp: '500', r30_basis: 'equity_sod', r31_limit_bp: '1200', r31_mode: 'trailing' },
    ])
  })

  it('leaves a limit that is off empty, never 0', () => {
    const [day] = rowsOf('v_days')
    expect(pick(day, ['r30_limit_bp', 'r31_limit_bp', 'r31_mode'])).toEqual({ r30_limit_bp: '', r31_limit_bp: '', r31_mode: 'static' })
  })
})
