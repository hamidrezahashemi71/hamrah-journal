import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { openDb, type Db } from '../db/connection.ts'
import { DAY, NEXT_DAY, seedAnalyticsJournal } from '../test-support/analytics-journal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { DERIVERS } from './datasets.ts'
import { exportAnalytics, type AnalyticsRequest } from './export.ts'

/**
 * **ANALYTICS-1 end to end** on a real journal file, opened read-only as the CLI opens it. Every expected cell is written
 * by hand from the fixture's own comment (`analytics-journal.ts`), never computed here.
 */
let temp: TempDb
let reader: Db
let roots: string[]
let seeded: ReturnType<typeof seedAnalyticsJournal>

beforeEach(() => {
  temp = makeTempDb()
  seeded = seedAnalyticsJournal(temp.db)
  reader = openDb(temp.dbFile, { readonly: true })
  roots = []
})
afterEach(() => {
  reader.close()
  temp.cleanup()
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true })
})

function exportTo(overrides: Partial<AnalyticsRequest> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-analytics-'))
  roots.push(root)
  return exportAnalytics({ db: reader, exportRoot: root, accountId: null, from: null, to: null, today: NEXT_DAY, tempName: 'test', ...overrides })
}

/** The fixture's cells hold no comma, quote or line break, so a split is the whole parse. */
function rowsOf(folder: string, view: string): Record<string, string>[] {
  const text = fs.readFileSync(path.join(folder, `${view}.csv`), 'utf8')
  const [header, ...lines] = text.split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  return lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
}

const pick = (row: Record<string, string> | undefined, names: readonly string[]) => Object.fromEntries(names.map((name) => [name, row?.[name]]))

describe('the analytics export', () => {
  it('writes the five views, the dictionary and the version line, and nothing else', () => {
    const { folder, mode } = exportTo()
    expect(mode).toBe('WORK')
    expect(path.basename(folder)).toBe(`analytics-all-${NEXT_DAY}`)
    expect(fs.readdirSync(folder).sort()).toEqual(['DATA_DICTIONARY.md', 'schema_version.txt', 'v_breakouts.csv', 'v_days.csv', 'v_plans_enriched.csv', 'v_signals.csv', 'v_trades_enriched.csv'])
    expect(fs.readFileSync(path.join(folder, 'schema_version.txt'), 'utf8')).toBe('schema_version=1\r\nmode=WORK\r\n')
  })

  it('exports the same journal to the same bytes, twice', () => {
    const first = exportTo().folder
    const second = exportTo().folder
    const files = fs.readdirSync(first).sort()
    expect(fs.readdirSync(second).sort()).toEqual(files)
    for (const file of files) expect(fs.readFileSync(path.join(second, file)), file).toEqual(fs.readFileSync(path.join(first, file)))
  })

  it('carries each trade with R beside its money, and leaves soft-deleted cards out', () => {
    const trades = rowsOf(exportTo().folder, 'v_trades_enriched')
    const { win, loss, noStop, bare } = seeded.trades
    expect(trades.map((row) => row.card_id)).toEqual([win.id, loss.id, noStop.id, bare.id])
    expect(pick(trades[0], ['mode', 'currency', 'journal_day', 'entry', 'stop', 'target', 'lots', 'state', 'risk_at_entry', 'net', 'r', 'from_plan_card_id', 'plan_age_min', 'entry_type', 'mistake_tags', 'entry_mood', 'context_in_force'])).toEqual({
      mode: 'WORK', currency: 'USD', journal_day: DAY, entry: '4394.12', stop: '4389.41', target: '4403.54', lots: '0.01', state: 'closed',
      risk_at_entry: '4.71', net: '9.42', r: '2.00', from_plan_card_id: seeded.plans.taken.id, plan_age_min: '30', entry_type: 'FIRST_TOUCH',
      mistake_tags: 'CHASED OVERSIZED', entry_mood: 'CALM', context_in_force: 'UP',
    })
    // One token per close: its one close carried no reason, which is a `-`, never a missing token (or an empty cell).
    expect(pick(trades[0], ['exit_reason', 'exit_why'])).toEqual({ exit_reason: '-', exit_why: '-' })
    expect(pick(trades[1], ['exit', 'lots', 'risk_at_entry', 'net', 'r', 'mfe_money', 'mfe_r', 'mae_money', 'mae_r', 'capture_pct', 'exit_why', 'entry_mood', 'context_in_force'])).toEqual({
      exit: '4391.77', lots: '0.10', risk_at_entry: '47.10', net: '-23.55', r: '-0.50', mfe_money: '94.20', mfe_r: '2.00', mae_money: '-41.20', mae_r: '-0.87',
      capture_pct: '-25.00', exit_why: 'FEAR', entry_mood: 'CALM', context_in_force: 'RANGE',
    })
  })

  it('leaves R empty — never 0 — for a trade with no stop and for one with no risk at all', () => {
    const trades = rowsOf(exportTo().folder, 'v_trades_enriched')
    const blank = { risk_at_entry: '', r: '', mfe_r: '', mae_r: '', capture_pct: '' }
    expect(pick(trades.find((row) => row.card_id === seeded.trades.noStop.id), ['stop', 'net', ...Object.keys(blank)])).toEqual({ stop: '', net: '5.00', ...blank })
    expect(pick(trades.find((row) => row.card_id === seeded.trades.bare.id), ['symbol', 'net', ...Object.keys(blank)])).toEqual({ symbol: '', net: '1.00', ...blank })
  })

  it('carries every plan, taken or not, each with its state', () => {
    const plans = rowsOf(exportTo().folder, 'v_plans_enriched')
    const { taken, alternative, open, missed, withdrawn } = seeded.plans
    expect(plans.map((row) => [row.card_id, row.state, row.trades_n, row.closure_source])).toEqual([
      [taken.id, 'filled', '1', ''], [alternative.id, 'not_taken', '0', ''], [open.id, 'open', '0', ''],
      [missed.id, 'missed', '0', ''], [withdrawn.id, 'closed', '0', 'WITHDRAWN'],
    ])
    expect(pick(plans[0], ['risk_at_entry', 'entry_type'])).toEqual({ risk_at_entry: '9.42', entry_type: 'FIRST_TOUCH' })
    expect(plans[3]?.missed_at).toBe('2026-10-12T08:00:00Z')
  })

  it('sums each day as the review does — Σ R and Σ net side by side, here of opposite sign (R5)', () => {
    const days = rowsOf(exportTo().folder, 'v_days')
    expect(days.map((row) => pick(row, ['journal_day', 'trades_n', 'closed_n', 'net', 'r_sum', 'r_n', 'mood_first', 'mood_last', 'day_end_by']))).toEqual([
      { journal_day: DAY, trades_n: '4', closed_n: '4', net: '-8.13', r_sum: '1.50', r_n: '2', mood_first: 'CALM', mood_last: 'ANGRY', day_end_by: 'TWO_TRADES' },
      { journal_day: NEXT_DAY, trades_n: '0', closed_n: '0', net: '', r_sum: '', r_n: '0', mood_first: '', mood_last: '', day_end_by: '' },
    ])
    const dictionary = fs.readFileSync(path.join(exportTo().folder, 'DATA_DICTIONARY.md'), 'utf8')
    expect(dictionary).toContain('`R = net / risk_at_entry`')
    expect(dictionary).toContain('it shrinks under the 3 %-drawdown halving')
    expect(dictionary).toContain('Σ R and Σ dollars can therefore differ in SIGN over the same rows')
  })

  it('writes v_breakouts as its header alone for a journal whose cards hold no snapshot (written before BRK-1)', () => {
    const text = fs.readFileSync(path.join(exportTo().folder, 'v_breakouts.csv'), 'utf8')
    expect(text.split('\r\n')).toEqual([expect.stringMatching(/^card_id,account_id,mode,journal_day,kind,brk_level,/), ''])
  })

  it('filters by account and by journal day', () => {
    const { folder, rows } = exportTo({ accountId: seeded.account.id, from: NEXT_DAY, to: NEXT_DAY })
    expect(path.basename(folder)).toBe(`analytics-FeneFX-${NEXT_DAY}`)
    expect(rows).toEqual({ v_trades_enriched: 0, v_plans_enriched: 0, v_days: 1, v_breakouts: 0, v_signals: 0 })
  })

  it('changes no byte of the journal, and leaves no view in it', () => {
    const hash = () => [temp.dbFile, `${temp.dbFile}-wal`].map((file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'))
    const before = hash()
    exportTo()
    expect(hash()).toEqual(before)
    expect(temp.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'view'").get()).toEqual({ n: 0 })
  })

  it('refuses to write when a view row has no derived row (red-proof of the cross-check)', () => {
    const dropOne = { ...DERIVERS, trades: (...args: Parameters<typeof DERIVERS.trades>) => {
      const rows = DERIVERS.trades(...args)
      rows.delete(seeded.trades.loss.id)
      return rows
    } }
    expect(() => exportTo({ derivers: dropOne })).toThrow(`trade ${seeded.trades.loss.id} is a row of its view but has no derived row`)
  })
})
