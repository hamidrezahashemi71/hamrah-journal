import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import { AI_DEFAULTS, DEFAULT_GUARD_SETTINGS, IDENTITY_DEFAULTS, PLAN_BUILD_DEFAULTS } from '../../shared/schemas/guard-settings.ts'
import type { ProfitLockDay, PyramidLegRow } from '../../shared/schemas/pyramid-facts.ts'
import { VOICE_DEFAULTS } from '../../shared/schemas/voice-settings.ts'
import { createAccount, deleteAccount } from '../repository/accounts.ts'
import type { AlertPush } from '../../shared/schemas/alert-push.ts'
import { listAllAlerts, recordAlert } from '../repository/alert-events.ts'
import { listAllPushes, markLineSent, markLineUnsent, openPush, queuePushes } from '../repository/alert-pushes.ts'
import { getGuardSettings, getVoices, listAllGuardSettings, saveGuardSettings, saveVoice } from '../repository/guard-settings.ts'
import { listAllLegs, listAllLockDays, recordLeg, seeLockDay } from '../repository/pyramid-facts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **The live guard's thresholds and its fired alerts survive a backup and a restore** (migration 0018, 5L-A; the
 * warden's rule: coverage ships with its writer). A restore replaces every account, and both tables cascade with
 * them — left out of `journal.json`, one restore would quietly put his thresholds back to the defaults and erase the
 * record of every alert, which is what the compliance statistics will read.
 *
 * **And the two voices** (0084, DESK-NOTIFY-1, D-1097): both away from their defaults in this journal (the signals' notice
 * on, the fill's sound off), so a backup or a restore that dropped one shows. Red-proofed against this file alone:
 * `upsert`'s insert list without the voices (data-integrity-reviewer's MAJOR on the design) — a restore landed 0 / 1.
 */

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const NOW = new Date('2026-10-27T10:00:00+03:30')
/** His three voices, all away from their defaults (0084, 0090): the signals' notice on, the fill's sound off, the end's off. */
const VOICES = { signal_notice: 1, fill_sound: 0, order_end_sound: 0 } as const
const AT = '2026-10-12T12:16:38+03:30'
const MINE = {
  no_stop_seconds: 45, revenge_minutes: null, max_trades_per_day: 4, allowed_from_minute: 540, allowed_to_minute: 1_260, drawdown_max_bp: 250,
  budget_bp: 150, lock_trigger_bp: 250, lock_level_bp: 125, rollover_minute: 1_435, max_adds: 1, auto_record: 0 as const,
  ctx_with_bp: 9_000, ctx_range_bp: 6_000, ctx_against_bp: 4_000, news_weight_bp: 7_000,
  // PROP-1 (0040): both limits set and the equity basis — none of them the default, so a restore that dropped one shows.
  prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 150, prop_basis: 'equity_now' as const,
  // PROP-2 (0042): every ceiling and the tracker set, none of them the default.
  prop_daily_dd_max_bp: 500, prop_daily_dd_basis: 'balance_sod' as const, prop_total_dd_max_bp: 1_200, prop_total_dd_mode: 'trailing' as const,
  prop_phase: '2' as const, prop_target_bp: 1_000, prop_min_trading_days: 5,
  // SURVIVE-1 (0046): R32 set, a safety of 2.0, a second chance and a list of one — none of them the default.
  strategy_max_dd_r_hundredths: 1_100, survival_safety_hundredths: 200, prop_chance_again: 1 as const, allowed_setups: ['SP2L'],
  // GREEN-2 (0041): one mood that ends the day and the balance hidden — neither the default either.
  end_moods: ['GREEDY' as const], balance_intraday: 0 as const,
  // GREEN-3 (0043): his own FIRST_TOUCH words and a shorter urge window — neither the default.
  first_touch_warning: 'تاچ اول — زیر 0.5R', missed_urge_minutes: 30,
  // SIZE-CEIL-1 (0097): another least, one loss, never grouped, a kill at 3 R — none of them the default.
  plan_min_bp: 15, day_stop_losses: 1, day_stop_group_seconds: 0, week_kill_r_hundredths: 300,
  // EXEC-1 (0044), UX-11 item 14 (0077): the executor's switch on and the lapse minutes at 90 — neither the default.
  executor_enabled: 1 as const, plan_lapse_minutes: 90,
  // AI-1A (0048): another model, a smaller budget and the gates off — none of them the default.
  ai_model: 'claude-opus-5-5', ai_daily_budget_tokens: 20_000, ai_time_gates: 0 as const,
  // PLAN-3 (0051): every stop buffer and K away from its default.
  stop_atr_sp2l_hundredths: 80, stop_atr_blsh_hundredths: 120, stop_atr_trend_hundredths: 150, entry_far_atr_hundredths: 75,
  // SMB7-C (0062): his identity sentence written and the challenge on — neither the default.
  identity_text: 'من معامله‌گری هستم که فقط PLAY-1 را از کارت آماده اجرا می‌کند', setup_challenge_from: '2026-11-10',
}

const alertOf = (accountId: string, id: string, overrides: Partial<AlertEvent> = {}): AlertEvent => ({
  id, account_id: accountId, rule: 'R4', level: 2, subject: '385816903', step: 0, broker_day: '2026-10-12',
  broker_time: '2026-10-12T11:46:38', day: '2026-10-12', occurred_at: AT,
  measured: { symbol: 'XAUUSD', risk_minor: 19_050, limit_minor: 10_000 }, ...overrides,
})

const LINE = '0c4d6b1e-9a3d-4f61-8e2a-5b7f0c1e7f20'
const PUSH: AlertPush = { alert_id: '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20', state: 'sent', line_id: LINE, error_code: null, updated_at: AT }

function journal() {
  const account = createAccount(temp.db, makeAccount())
  const untouched = createAccount(temp.db, makeAccount())
  saveGuardSettings(temp.db, account.id, MINE, AT)
  saveVoice(temp.db, account.id, 'signal_notice', true, AT)
  saveVoice(temp.db, account.id, 'fill_sound', false, AT)
  saveVoice(temp.db, account.id, 'order_end_sound', false, AT)
  const alerts = [
    alertOf(account.id, '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20'),
    alertOf(account.id, '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', { rule: 'R1', subject: '', step: 50, level: 1, measured: { day_pnl_minor: -10_000 } }),
  ]
  for (const alert of alerts) recordAlert(temp.db, alert)
  // The level-2 alert went to his phone (0019); the level-1 one has no push at all.
  openPush(temp.db, { ...PUSH, state: 'pending', line_id: null })
  queuePushes(temp.db, [PUSH.alert_id], LINE, AT)
  markLineSent(temp.db, LINE, AT)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, untouched, alerts, backUp, restore }
}

describe('the live guard across a restore', () => {
  it('is carried by a backup: the saved thresholds and every alert with its figures', () => {
    const { account, alerts } = journal()
    const backup = exportJournal(temp.db, NOW)
    // `stale_plans`, retired (D-1030), rides in the row at the table's DEFAULT — no form writes it any more.
    expect(backup.account_guard_settings).toEqual([{ account_id: account.id, ...MINE, stale_plans: 'ASK', ...VOICES, updated_at: AT }])
    expect(backup.alert_events).toEqual(alerts)
    expect(backup.alert_pushes).toEqual([PUSH])
  })

  /** Whether an alert reached his phone is a record too: a restore that lost it would show every old alert as never queued. */
  it('brings each push back as the backup held it, not as it stood when the restore ran', () => {
    const { account, backUp, restore } = journal()
    const name = backUp()
    const later = alertOf(account.id, '9d2e3f40-5b6c-4d7e-8f90-a1b2c3d4e5f6', { step: 7 })
    recordAlert(temp.db, later)
    openPush(temp.db, { alert_id: later.id, state: 'pending', line_id: null, error_code: null, updated_at: AT })
    queuePushes(temp.db, [later.id], '1d5e7c2f-9a3d-4f61-8e2a-5b7f0c1e7f20', AT)
    markLineUnsent(temp.db, '1d5e7c2f-9a3d-4f61-8e2a-5b7f0c1e7f20', 4518, AT)

    restore(name)

    expect(listAllPushes(temp.db)).toEqual([PUSH])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('comes back exactly: what changed after the backup is gone, what was in it is there', () => {
    const { account, untouched, alerts, backUp, restore } = journal()
    const name = backUp()
    saveGuardSettings(temp.db, account.id, { ...MINE, no_stop_seconds: 5 }, AT)
    saveVoice(temp.db, account.id, 'fill_sound', true, AT)
    saveVoice(temp.db, account.id, 'signal_notice', false, AT)
    saveVoice(temp.db, account.id, 'order_end_sound', true, AT)
    saveGuardSettings(temp.db, untouched.id, MINE, AT)
    saveVoice(temp.db, untouched.id, 'signal_notice', true, AT)
    recordAlert(temp.db, alertOf(account.id, '9d2e3f40-5b6c-4d7e-8f90-a1b2c3d4e5f6', { step: 7 }))

    restore(name)

    expect(getGuardSettings(temp.db, account.id)).toEqual(MINE)
    // The voices as the backup held them — not the table's DEFAULTs, not what was pressed since (0084).
    expect(getVoices(temp.db, account.id)).toEqual(VOICES)
    expect(getVoices(temp.db, untouched.id)).toEqual(VOICE_DEFAULTS)
    // It had no row when the backup was taken, so it is back on his current rules.
    expect(getGuardSettings(temp.db, untouched.id)).toEqual(DEFAULT_GUARD_SETTINGS)
    expect(listAllGuardSettings(temp.db)).toHaveLength(1)
    expect(listAllAlerts(temp.db)).toEqual(alerts)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('reads a backup written before 0018, which holds neither list', () => {
    journal()
    const { account_guard_settings, alert_events, alert_pushes, ...before0018 } = exportJournal(temp.db, NOW)
    expect(account_guard_settings).toHaveLength(1)
    expect(alert_events).toHaveLength(2)
    expect(alert_pushes).toHaveLength(1)
    expect(BackupSchema.safeParse(before0018).success).toBe(true)
    // And one written at 0018, before the pushes existed: its alerts come back with no push, as they were.
    expect(BackupSchema.safeParse({ ...before0018, account_guard_settings, alert_events }).success).toBe(true)
  })

  it('restores a settings row from before 0048 with «گفت‌وگو»’s defaults, as the migration would have left it', () => {
    const { account, restore } = journal()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as { account_guard_settings: Record<string, unknown>[] }
    const rows = backup.account_guard_settings.map(({ ai_model, ai_daily_budget_tokens, ai_time_gates, ...row }) => {
      expect([ai_model, ai_daily_budget_tokens, ai_time_gates]).toEqual(['claude-opus-5-5', 20_000, 0])
      return row
    })
    fs.writeFileSync(file, JSON.stringify({ ...backup, account_guard_settings: rows }))

    restore(stored.name)

    expect(getGuardSettings(temp.db, account.id)).toEqual({ ...MINE, ...AI_DEFAULTS })
  })

  it('restores a settings row from before 0097 with the ceiling’s four defaults, and three switched off exactly as they were', () => {
    const { account, restore } = journal()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as { account_guard_settings: Record<string, unknown>[] }
    const rows = backup.account_guard_settings.map(({ plan_min_bp, day_stop_losses, day_stop_group_seconds, week_kill_r_hundredths, ...row }) => {
      expect([plan_min_bp, day_stop_losses, day_stop_group_seconds, week_kill_r_hundredths]).toEqual([15, 1, 0, 300])
      return row
    })
    fs.writeFileSync(file, JSON.stringify({ ...backup, account_guard_settings: rows }))
    restore(stored.name)
    expect(getGuardSettings(temp.db, account.id)).toEqual({ ...MINE, plan_min_bp: 10, day_stop_losses: 2, day_stop_group_seconds: 60, week_kill_r_hundredths: 400 })

    // A null is his "off", never an absence: the row's defaults must not fill it.
    const off = { plan_min_bp: null, day_stop_losses: null, day_stop_group_seconds: 0, week_kill_r_hundredths: null }
    fs.writeFileSync(file, JSON.stringify({ ...backup, account_guard_settings: rows.map((row) => ({ ...row, ...off })) }))
    restore(stored.name)
    expect(getGuardSettings(temp.db, account.id)).toEqual({ ...MINE, ...off })
  })

  it('restores a settings row from before 0084 with the voices’ defaults — the fill’s sound on, the notice off', () => {
    const { account, restore } = journal()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as { account_guard_settings: Record<string, unknown>[] }
    const rows = backup.account_guard_settings.map(({ signal_notice, fill_sound, order_end_sound, ...row }) => {
      expect([signal_notice, fill_sound, order_end_sound]).toEqual([1, 0, 0])
      return row
    })
    fs.writeFileSync(file, JSON.stringify({ ...backup, account_guard_settings: rows }))

    restore(stored.name)

    expect(getGuardSettings(temp.db, account.id)).toEqual(MINE)
    expect(getVoices(temp.db, account.id)).toEqual(VOICE_DEFAULTS)
  })

  // data-integrity-reviewer's m-c on ORDER-END-1 part 2 (D-1138): a backup taken between 0084 and 0090 keeps his two voices and
  // reads the third at its default — on.
  it('restores a settings row from before 0090 with his two voices kept and the order’s end at its default — on', () => {
    const { account, restore } = journal()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as { account_guard_settings: Record<string, unknown>[] }
    const rows = backup.account_guard_settings.map(({ order_end_sound, ...row }) => {
      expect(order_end_sound).toBe(0)
      return row
    })
    fs.writeFileSync(file, JSON.stringify({ ...backup, account_guard_settings: rows }))

    restore(stored.name)

    expect(getVoices(temp.db, account.id)).toEqual({ signal_notice: 1, fill_sound: 0, order_end_sound: 1 })
  })

  it('restores a settings row from before 0051 with «قواعد پلن»’s defaults, as the migration would have left it', () => {
    const { account, restore } = journal()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as { account_guard_settings: Record<string, unknown>[] }
    const rows = backup.account_guard_settings.map(({ stop_atr_sp2l_hundredths, stop_atr_blsh_hundredths, stop_atr_trend_hundredths, entry_far_atr_hundredths, ...row }) => {
      expect([stop_atr_sp2l_hundredths, stop_atr_blsh_hundredths, stop_atr_trend_hundredths, entry_far_atr_hundredths]).toEqual([80, 120, 150, 75])
      return row
    })
    fs.writeFileSync(file, JSON.stringify({ ...backup, account_guard_settings: rows }))

    restore(stored.name)

    expect(getGuardSettings(temp.db, account.id)).toEqual({ ...MINE, ...PLAN_BUILD_DEFAULTS })
  })

  // UX-11 item 14 (0077, D-1030; data-integrity-reviewer's note 2 on 0077): a backup from before it — or from between
  // 0077 and the lapse rule — has no `plan_lapse_minutes`, and restores with the migration's 60.
  it('restores a settings row from before 0077 with the lapse minutes the migration gives, 60', () => {
    const { account, restore } = journal()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as { account_guard_settings: Record<string, unknown>[] }
    const rows = backup.account_guard_settings.map(({ plan_lapse_minutes, ...row }) => {
      expect(plan_lapse_minutes).toBe(90)
      return row
    })
    fs.writeFileSync(file, JSON.stringify({ ...backup, account_guard_settings: rows }))

    restore(stored.name)

    expect(getGuardSettings(temp.db, account.id)).toEqual({ ...MINE, plan_lapse_minutes: 60 })
  })

  // `stale_plans`, retired (D-1030): nothing reads it, but what the table held comes back as the backup held it.
  // Red-proof, this file alone: `RETIRED_COLUMNS` left out of the backup's row (`STORED`) — red.
  it('carries the retired `stale_plans` through a backup and back, as it was', () => {
    const { account, backUp, restore } = journal()
    const stale = (): unknown => temp.db.prepare('SELECT stale_plans FROM account_guard_settings WHERE account_id = ?').pluck().get(account.id)
    temp.db.prepare("UPDATE account_guard_settings SET stale_plans = 'AUTO_MISSED' WHERE account_id = ?").run(account.id)
    const name = backUp()
    temp.db.prepare("UPDATE account_guard_settings SET stale_plans = 'ASK' WHERE account_id = ?").run(account.id)

    restore(name)

    expect(stale()).toBe('AUTO_MISSED')
    expect(getGuardSettings(temp.db, account.id)).toEqual(MINE)
  })

  it('restores a settings row from before 0062 with no identity and the challenge off, as the migration would have left it', () => {
    const { account, restore } = journal()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as { account_guard_settings: Record<string, unknown>[] }
    const rows = backup.account_guard_settings.map(({ identity_text, setup_challenge_from, ...row }) => {
      expect([identity_text, setup_challenge_from]).toEqual([MINE.identity_text, '2026-11-10'])
      return row
    })
    fs.writeFileSync(file, JSON.stringify({ ...backup, account_guard_settings: rows }))

    restore(stored.name)

    expect(getGuardSettings(temp.db, account.id)).toEqual({ ...MINE, ...IDENTITY_DEFAULTS })
  })
})

/**
 * **What the guard kept of pyramids and lock days** (0021, 5L-B2; `scope-warden`: coverage ships with the writer).
 * Both tables cascade with the account, and neither can be rebuilt: the room a leg was sized in and the peak of a
 * locked day exist nowhere else once the stops have moved.
 */
describe('pyramid legs and profit-lock days across a restore', () => {
  const legOf = (accountId: string, overrides: Partial<PyramidLegRow> = {}): PyramidLegRow => ({
    account_id: accountId, position_id: 386_788_801, broker_day: '2026-10-12', pyramid_id: 'DEAL:342040905', leg_index: 1,
    room_before_minor: 200_000, allowed_risk_minor: 100_000, risk_minor: 100_000, broker_time: '2026-10-12T11:46:38', occurred_at: AT,
    survive_state: 'at_risk', ...overrides, // SURVIVE-1 (0046): not the default, so a restore that dropped it shows
  })
  const lockOf = (accountId: string): ProfitLockDay => ({
    account_id: accountId, broker_day: '2026-10-12', trigger_day_pnl_minor: 200_500, peak_day_pnl_minor: 260_000,
    peak_broker_time: '2026-10-12T13:10:00', last_day_pnl_minor: 240_000, last_broker_time: '2026-10-12T13:20:00',
  })

  function withFacts() {
    const made = journal()
    const legs = [legOf(made.account.id), legOf(made.account.id, { position_id: 386_788_950, leg_index: 2, allowed_risk_minor: null, risk_minor: 49_600, survive_state: null })]
    for (const leg of legs) recordLeg(temp.db, leg)
    seeLockDay(temp.db, { account_id: made.account.id, broker_day: '2026-10-12', trigger_day_pnl_minor: 200_500, day_pnl_minor: 200_500, broker_time: '2026-10-12T13:00:00' })
    seeLockDay(temp.db, { account_id: made.account.id, broker_day: '2026-10-12', trigger_day_pnl_minor: 200_500, day_pnl_minor: 260_000, broker_time: '2026-10-12T13:10:00' })
    seeLockDay(temp.db, { account_id: made.account.id, broker_day: '2026-10-12', trigger_day_pnl_minor: 999, day_pnl_minor: 240_000, broker_time: '2026-10-12T13:20:00' })
    return { ...made, legs, lock: lockOf(made.account.id) }
  }

  it('a lock day keeps its trigger, raises its peak only on a new high, and always holds the last figure', () => {
    const { lock } = withFacts()
    expect(listAllLockDays(temp.db)).toEqual([lock])
  })

  it('a leg is written once: the same position seen again changes nothing', () => {
    const { account, legs } = withFacts()
    expect(recordLeg(temp.db, legOf(account.id, { room_before_minor: 1, allowed_risk_minor: 1 }))).toBe(false)
    expect(listAllLegs(temp.db)).toEqual(legs)
  })

  it('are carried by a backup and come back exactly; what was written after it is gone', () => {
    const { account, legs, lock, backUp, restore } = withFacts()
    expect(exportJournal(temp.db, NOW)).toMatchObject({ pyramid_legs: legs, profit_lock_days: [lock] })
    const name = backUp()
    recordLeg(temp.db, legOf(account.id, { position_id: 386_789_000, leg_index: 3 }))
    seeLockDay(temp.db, { account_id: account.id, broker_day: '2026-10-13', trigger_day_pnl_minor: 5, day_pnl_minor: 5, broker_time: '2026-10-13T09:00:00' })

    restore(name)

    expect(listAllLegs(temp.db)).toEqual(legs)
    expect(listAllLockDays(temp.db)).toEqual([lock])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('a leg from a backup before 0046 restores with its state not recorded — never as «بله»', () => {
    const { legs, backUp, restore } = withFacts()
    const name = backUp()
    const file = path.join(temp.backupsRoot, name, 'journal.json')
    const journal = JSON.parse(fs.readFileSync(file, 'utf8')) as { pyramid_legs: Record<string, unknown>[] }
    for (const leg of journal.pyramid_legs) delete leg.survive_state
    fs.writeFileSync(file, JSON.stringify(journal))

    restore(name)

    expect(listAllLegs(temp.db)).toEqual(legs.map((leg) => ({ ...leg, survive_state: null })))
  })

  it('go with their account when it is deleted', () => {
    const { account } = withFacts()
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(listAllLegs(temp.db)).toEqual([])
    expect(listAllLockDays(temp.db)).toEqual([])
  })

  it('a backup from before 0021 holds neither list and still reads; a damaged one is refused by name', () => {
    const { account, legs, lock } = withFacts()
    const { pyramid_legs, profit_lock_days, ...before0021 } = exportJournal(temp.db, NOW)
    expect([pyramid_legs?.length, profit_lock_days?.length]).toEqual([2, 1])
    expect(BackupSchema.safeParse(before0021).success).toBe(true)

    const issuesOf = (backup: unknown): string[] => {
      const parsed = BackupSchema.safeParse(backup)
      return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)
    }
    const [first] = legs
    expect(issuesOf({ ...before0021, pyramid_legs: [...legs, first], profit_lock_days: [lock, lock] })).toEqual([
      'the pyramid leg of position 386788801 is in this backup twice — this backup is damaged',
      'the profit-lock day 2026-10-12 is in this backup twice — this backup is damaged',
    ])
    const stray = '9d2e3f40-5b6c-4d7e-8f90-a1b2c3d4e5f6'
    expect(issuesOf({ ...before0021, pyramid_legs: [legOf(stray)], profit_lock_days: [lockOf(stray)] })).toEqual([
      `the pyramid leg of position 386788801 belongs to account ${stray}, which is not in this backup`,
      `the profit-lock day 2026-10-12 belongs to account ${stray}, which is not in this backup`,
    ])
    expect(BackupSchema.safeParse({ ...before0021, pyramid_legs: [legOf(account.id, { risk_minor: 190.5 })] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...before0021, profit_lock_days: [{ ...lock, peak_day_pnl_minor: 1 }] }).success).toBe(false)
  })
})

describe('a damaged backup is refused before anything is touched', () => {
  const issuesOf = (backup: unknown): string[] => {
    const parsed = BackupSchema.safeParse(backup)
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)
  }

  it('names an alert whose account is not in the file, and settings likewise', () => {
    const { account } = journal()
    const backup = exportJournal(temp.db, NOW)
    const orphaned = { ...backup, accounts: backup.accounts.filter((one) => one.id !== account.id) }
    // Since 0027 (INSTR-1) a backup carries each account's definitions, and they are orphaned with it: the two the
    // fixture database gives the account are named too, after the rows this test is about.
    expect(issuesOf(orphaned)).toEqual([
      `a guard settings row belongs to account ${account.id}, which is not in this backup`,
      `alert 5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20 belongs to account ${account.id}, which is not in this backup`,
      `alert 7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f belongs to account ${account.id}, which is not in this backup`,
      'instrument US30 belongs to an account that is not in this backup',
      'instrument XAUUSD belongs to an account that is not in this backup',
    ])
  })

  it('names an alert that is in the file twice — by its id, and by what it fired for', () => {
    const { account, alerts } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [first] = alerts
    if (first === undefined) throw new Error('fixture')
    expect(issuesOf({ ...backup, alert_events: [...alerts, first] })).toEqual([
      `alert ${first.id} is in this backup twice — this backup is damaged`,
      `the alert ${account.id}/2026-10-12/R4/385816903/0 is in this backup twice — this backup is damaged`,
    ])
    const settings = backup.account_guard_settings ?? []
    expect(issuesOf({ ...backup, account_guard_settings: [...settings, ...settings] })).toEqual([
      `the guard settings of account ${account.id} is in this backup twice — this backup is damaged`,
    ])
  })

  it('names a push that is in the file twice, one whose alert is not, and refuses one whose state lacks its facts', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    expect(issuesOf({ ...backup, alert_pushes: [PUSH, PUSH] })).toEqual([`the push of alert ${PUSH.alert_id} is in this backup twice — this backup is damaged`])
    const stray = { ...PUSH, alert_id: '9d2e3f40-5b6c-4d7e-8f90-a1b2c3d4e5f6' }
    expect(issuesOf({ ...backup, alert_pushes: [stray] })).toEqual([`a push belongs to alert ${stray.alert_id}, which is not in this backup`])
    expect(BackupSchema.safeParse({ ...backup, alert_pushes: [{ ...PUSH, state: 'queued', line_id: null }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, alert_pushes: [{ ...PUSH, state: 'unsent' }] }).success).toBe(false)
    // The table holds a line id in lower case only; refused here, as a sentence, not inside the restore as a CHECK.
    expect(BackupSchema.safeParse({ ...backup, alert_pushes: [{ ...PUSH, line_id: LINE.toUpperCase() }] }).success).toBe(false)
  })

  it('refuses a figure that is not a whole number', () => {
    const { alerts } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [first] = alerts
    expect(BackupSchema.safeParse({ ...backup, alert_events: [{ ...first, measured: { risk_minor: 190.5 } }] }).success).toBe(false)
  })
})
