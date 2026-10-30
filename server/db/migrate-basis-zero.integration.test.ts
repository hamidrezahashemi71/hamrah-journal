import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Measured } from '../../shared/schemas/alert-event.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordAlert } from '../repository/alert-events.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { BASIS_ZERO_MIGRATION, basisZeroRows, writeBasisZeroAudit } from './basis-zero.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0050 against a journal holding his 2026-10-30** (TERM-1 item 00, D-830): the rows the guard measured on a
 * day-start balance of 0 on Alpari 53238766 are deleted with what hangs off them, and nothing else is — not the same
 * rules on a real basis, not his other rules of that day, not the day after, not another account, not a card.
 *
 * The audit copy and the migration must name the same rows: `basisZeroRows` (TS, what `db:migrate` writes beside the
 * image and what a restore leaves out) against the `.sql` (what is deleted). Red-proofs, each against this file alone:
 * the R30 clause dropped from the `.sql`; the `<= '2026-10-30'` bound dropped; `telegram_sends` not deleted (the
 * foreign-key check then refuses the migration) — each turned a case red.
 */
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < BASIS_ZERO_MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let his: string
let other: string

const alert = (accountId: string, rule: string, measured: Measured, broker_day = '2026-10-30', subject = ''): string => {
  const id = testId('alert')
  recordAlert(journal, {
    id, account_id: accountId, rule, level: 2, subject, step: 0, broker_day, broker_time: `${broker_day}T15:25:03`, day: broker_day,
    occurred_at: `${broker_day}T16:55:03+03:30`, measured,
  })
  return id
}
const leg = (accountId: string, position_id: number, room: number, allowed: number | null, broker_day = '2026-10-30'): void => {
  journal.prepare(`INSERT INTO pyramid_legs (account_id, position_id, broker_day, pyramid_id, leg_index, room_before_minor, allowed_risk_minor, risk_minor, broker_time, occurred_at, survive_state)
                   VALUES (?, ?, ?, ?, 1, ?, ?, 13984, ?, ?, 'yes')`).run(accountId, position_id, broker_day, `DEAL:${String(position_id)}`, room, allowed, `${broker_day}T15:25:03`, `${broker_day}T16:55:03+03:30`)
}
const ids = (table: string, column = 'alert_id'): string[] => (journal.prepare(`SELECT ${column} AS id FROM ${table} ORDER BY 1`).all() as { id: string }[]).map((row) => row.id)

let voided: string[]
let keptAlerts: string[]

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0050-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0049.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)

  his = createAccount(journal, makeAccount({ name: 'Alpari-25K-FeneFX-2step', mt5_account_number: 53_238_766 })).id
  other = createAccount(journal, makeAccount({ name: 'another', mt5_account_number: 53_196_379 })).id
  // His rows of 2026-10-30 as the journal holds them (trimmed): each on a basis of 0.
  voided = [
    alert(his, 'R4', { symbol: 'XAUUSD', risk_minor: 13_984, limit_minor: 0 }, '2026-10-30', 'POSITION:395366842'),
    alert(his, 'R9', { budget_minor: 0, used_minor: 14_134 }),
    alert(his, 'R11', { symbol: 'XAUUSD', allowed_risk_minor: 0, budget_minor: 0 }, '2026-10-30', 'POSITION:395366842'),
    alert(his, 'R15', { budget_minor: 0, balance_at_day_start_minor: 0, risk_per_trade_minor: 0 }),
    alert(his, 'R27', { state: 'breach', open_risk_minor: 14_119, limit_minor: 0, basis_minor: 0 }),
    alert(his, 'R28', { state: 'breach', floating_loss_minor: 1_102, limit_minor: 0, basis_minor: 0 }),
    alert(his, 'R30', { state: 'breach', used_minor: 1_117, limit_minor: 0, base_minor: 0 }),
    alert(his, 'R25', { symbol: 'XAUUSD', base_risk_minor: 0, weight_bp: 4_000 }, '2026-10-30', 'POSITION:395366842'),
    alert(his, 'R18', { net_minor: 120, alerts: 30, without_reason: 2 }), // counts the false rows with the rest
  ]
  keptAlerts = [
    alert(his, 'R22', { currency: 'USD', event: 'MNI Chicago Business Barometer', at_broker_unix: 1_793_375_100 }), // his, that day, no basis
    alert(his, 'R17', { symbol: 'XAUUSD', local_minute: 901, missing: 'reason' }, '2026-10-30', 'POSITION:395287194'),
    alert(his, 'R30', { state: 'ok', used_minor: 0, limit_minor: 125_000, base_minor: 2_500_000 }, '2026-10-30', 'real'), // a real basis
    alert(his, 'R1', { day_pnl_minor: -100, limit_minor: 0, balance_at_day_start_minor: 0 }), // not one of his seven
    alert(his, 'R15', { budget_minor: 0, balance_at_day_start_minor: 0 }, '2026-10-31'), // after the bound
    alert(his, 'R18', { net_minor: 0, alerts: 0, without_reason: 0 }, '2026-10-31'), // the next day's summary
    alert(his, 'R25', { symbol: 'XAUUSD', base_risk_minor: 25_000 }, '2026-10-30', 'POSITION:395366900'), // a real base
    alert(other, 'R30', { state: 'breach', used_minor: 50, limit_minor: 0, base_minor: 0 }), // another account
  ]
  const [r4, , , r15] = voided
  const [r22] = keptAlerts
  for (const id of [r4, r22]) {
    journal.prepare("INSERT INTO alert_pushes (alert_id, state, updated_at) VALUES (?, 'pending', ?)").run(id, INSTANT)
    journal.prepare("INSERT INTO telegram_sends (alert_id, state, attempts, updated_at) VALUES (?, 'sent', 1, ?)").run(id, INSTANT)
  }
  journal.prepare("INSERT INTO telegram_skips (alert_id, reason, skipped_at) VALUES (?, 'repeat', ?)").run(r15, INSTANT)
  leg(his, 395_366_842, 0, 0) // sized on 0
  leg(his, 395_366_900, 50_000, 25_000) // a real leg that day
  leg(other, 395_366_842, 0, 0) // another account's
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, BASIS_ZERO_MIGRATION), path.join(scratch, BASIS_ZERO_MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([BASIS_ZERO_MIGRATION])
}
const sorted = (list: readonly string[]): string[] => [...list].sort()

describe('0050 on his journal', () => {
  // «and the last» held until 0051 (PLAN-3) followed it; the order is what this migration's data fix depends on.
  it('is the one after 0049', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0049_ai1c.sql')
    expect(all[all.indexOf(BASIS_ZERO_MIGRATION) - 1]).toBe('0049_ai1c.sql')
  })

  it('deletes exactly his rows measured on 0 and the day’s summary, with their pushes, sends and skips, and the leg sized on 0', () => {
    apply()
    expect(ids('alert_events', 'id')).toEqual(sorted(keptAlerts))
    expect(ids('alert_pushes')).toEqual([keptAlerts[0]])
    expect(ids('telegram_sends')).toEqual([keptAlerts[0]])
    expect(ids('telegram_skips')).toEqual([])
    expect(journal.prepare('SELECT account_id, position_id FROM pyramid_legs ORDER BY account_id, position_id').all()).toEqual(
      sorted([`${his}|395366900`, `${other}|395366842`]).map((key) => { const [account_id, position_id] = key.split('|'); return { account_id, position_id: Number(position_id) } }),
    )
  })

  it('deletes the very rows the audit copy holds — the TS predicate and the SQL are one rule', () => {
    const before = basisZeroRows(journal)
    expect(sorted(before.alert_events.map((row) => (row as { id: string }).id))).toEqual(sorted(voided))
    expect(before.pyramid_legs).toHaveLength(1)
    apply()
    expect(basisZeroRows(journal)).toEqual({ alert_events: [], alert_pushes: [], telegram_sends: [], telegram_skips: [], pyramid_legs: [] })
  })

  it('writes the audit copy beside the image, whole, before anything is deleted', () => {
    const file = writeBasisZeroAudit(journal, scratch)
    expect(path.basename(file)).toBe('0050-deleted-rows.json')
    const audit = JSON.parse(fs.readFileSync(file, 'utf8')) as { migration: string; alert_events: { id: string; measured: string }[]; telegram_skips: unknown[]; pyramid_legs: unknown[] }
    expect(audit.migration).toBe(BASIS_ZERO_MIGRATION)
    expect(sorted(audit.alert_events.map((row) => row.id))).toEqual(sorted(voided))
    expect(audit.alert_events.find((row) => row.id === voided[6])?.measured).toContain('"base_minor":0')
    expect(audit.telegram_skips).toHaveLength(1)
    expect(audit.pyramid_legs).toHaveLength(1)
  })

  it('leaves a journal with no such account as it was', () => {
    journal.prepare('UPDATE accounts SET mt5_account_number = 53000001 WHERE id = ?').run(his)
    apply()
    expect(ids('alert_events', 'id')).toHaveLength(voided.length + keptAlerts.length)
  })
})
