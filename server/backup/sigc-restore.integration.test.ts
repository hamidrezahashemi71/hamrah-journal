import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { SignalSchema } from '../../shared/schemas/signal.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { countClockRead, listAllDayWatches, noteDetectorMinute, noteRead } from '../repository/day-watch.ts'
import { addEdgeHealth, listAllEdgeHealth } from '../repository/edge-health.ts'
import { addReconciliation, listAllReconciliations } from '../repository/signal-reconciliations.ts'
import { addShadowOutcome, listAllShadowOutcomes } from '../repository/signal-shadow-outcomes.ts'
import { addSignal } from '../repository/signals.ts'
import { INSTANT, makeAccount, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0056 across a backup and a restore** (SIG-C, D-886 … D-889): a week's run and a taken signal's reconciliation come
 * back exactly — a run reads 60 days of MetaTrader's history that will not be there for ever; a file from before 0056
 * restores with neither; a damaged file is refused before anything is touched. And 0063's shadow outcome (SIG-C-SHADOW,
 * D-951) with them: back exactly, absent from an older file, refused twice or without its signal. And 0064's days watched
 * (WATCH-1, D-955): back exactly, none from an older file, refused twice for one day or for an account the file lacks.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-07T02:00:00+03:30')
const MINUTE = Date.UTC(2026, 9, 9, 10, 51) / 1000

function journal() {
  const accountId = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  const signal = SignalSchema.parse({
    id: crypto.randomUUID(), account_id: accountId, symbol: 'XAUUSD', signal_time: MINUTE, broker_day: '2026-10-09', side: 'LONG',
    e1_scaled: 439_412, sl_scaled: 438_941, tp_scaled: 440_354, atr_scaled: 300, price_scale: 100, broker_offset_minutes: 180,
    context_in_force: 'UP', news_blocked: 0, status: 'SHADOW', detected_at: INSTANT,
  })
  addSignal(temp.db, signal)
  const trade = createCard(temp.db, makeTradeCard(accountId), 'as-recorded')
  addEdgeHealth(temp.db, {
    id: crypto.randomUUID(), account_id: accountId, symbol: 'XAUUSD', period_from: '2026-08-05', period_to: '2026-10-30', days: 60, trend_days: 11,
    trades: 1, sum_r_hundredths: 220, net_minor: 22_044, start_balance_minor: 1_000_000, max_dd_bp: 0, max_dd_minor: 0,
    by_hour: [{ hour: 10, trades: 1, sum_r_hundredths: 220, net_minor: 22_044 }], price_scale: 100, computed_at: INSTANT,
  })
  addReconciliation(temp.db, {
    signal_id: signal.id, account_id: accountId, trade_card_id: trade.id, price_scale: 100, bt_outcome: 'STOP',
    bt_fill_time: MINUTE + 180, bt_fill_scaled: 439_412, bt_exit_time: MINUTE + 600, bt_exit_scaled: 438_941,
    real_fill_time: MINUTE + 190, real_fill_scaled: 439_430, real_exit_time: MINUTE + 610, real_exit_scaled: 438_930,
    volume_lots_hundredths: 2, real_r_hundredths: -106, bt_r_hundredths: -100, gap_r_hundredths: -6, real_net_minor: -1_013, bt_net_minor: -961, gap_minor: -52, reconciled_at: INSTANT,
  })
  addShadowOutcome(temp.db, {
    signal_id: signal.id, account_id: accountId, price_scale: 100, day_rule: 'TAKEN', bt_outcome: 'STOP', bt_fill_time: MINUTE + 180, bt_fill_scaled: 439_412,
    bt_exit_time: MINUTE + 600, bt_exit_scaled: 438_941, bt_leg2_time: null, lots_hundredths: 21, lots2_hundredths: 0, bt_net_minor: -10_464,
    bt_r_hundredths: -105, start_balance_minor: 1_000_000, computed_at: INSTANT,
  })
  // WATCH-1: a day read and detected, a clock-only day.
  noteRead(temp.db, { account_id: accountId, time: MINUTE - 3600 })
  noteDetectorMinute(temp.db, { account_id: accountId, time: MINUTE })
  countClockRead(temp.db, accountId, '2026-10-09')
  countClockRead(temp.db, accountId, '2026-10-10')
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name, 'WORK')
  return { backUp, restore }
}

const rewrite = (directory: string, change: (file: Record<string, unknown>) => Record<string, unknown>): void => {
  const file = path.join(directory, 'journal.json')
  fs.writeFileSync(file, JSON.stringify(change(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)))
}

describe('0056 across a restore', () => {
  it('comes back exactly', () => {
    const { backUp, restore } = journal()
    const lists = () => ({ runs: listAllEdgeHealth(temp.db), reconciliations: listAllReconciliations(temp.db), outcomes: listAllShadowOutcomes(temp.db), watched: listAllDayWatches(temp.db) })
    const before = lists()
    expect([before.runs.length, before.reconciliations.length, before.outcomes.length, before.watched.length]).toEqual([1, 1, 1, 2])
    const { name } = backUp()
    restore(name)
    expect(lists()).toEqual(before)
  })

  it('restores a file from before 0056 with neither list', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    rewrite(stored.directory, (file) => Object.fromEntries(Object.entries(file).filter(([key]) => !['edge_health', 'signal_reconciliations', 'signal_shadow_outcomes', 'day_watch'].includes(key))))
    restore(stored.name)
    expect([listAllEdgeHealth(temp.db), listAllReconciliations(temp.db), listAllShadowOutcomes(temp.db), listAllDayWatches(temp.db)]).toEqual([[], [], [], []])
  })

  it('refuses, before touching anything, a reconciliation of a signal or a trade the file does not hold, and a week twice', () => {
    const { backUp } = journal()
    const stored = backUp()
    const file = JSON.parse(fs.readFileSync(path.join(stored.directory, 'journal.json'), 'utf8')) as Record<string, unknown>
    expect(BackupSchema.safeParse(file).success).toBe(true)
    expect(BackupSchema.safeParse({ ...file, signals: [] }).success).toBe(false)
    const rows = file.signal_reconciliations as Record<string, unknown>[]
    expect(BackupSchema.safeParse({ ...file, signal_reconciliations: rows.map((row) => ({ ...row, trade_card_id: crypto.randomUUID() })) }).success).toBe(false)
    const runs = file.edge_health as Record<string, unknown>[]
    expect(BackupSchema.safeParse({ ...file, edge_health: [...runs, ...runs.map((run) => ({ ...run, id: crypto.randomUUID() }))] }).success).toBe(false)
    const outcomes = file.signal_shadow_outcomes as Record<string, unknown>[]
    expect(BackupSchema.safeParse({ ...file, signal_shadow_outcomes: [...outcomes, ...outcomes] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, signal_shadow_outcomes: outcomes.map((row) => ({ ...row, signal_id: crypto.randomUUID() })) }).success).toBe(false)
    const watched = file.day_watch as Record<string, unknown>[]
    expect(BackupSchema.safeParse({ ...file, day_watch: [...watched, ...watched.slice(0, 1)] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, day_watch: watched.map((row) => ({ ...row, account_id: crypto.randomUUID() })) }).success).toBe(false)
  })
})
