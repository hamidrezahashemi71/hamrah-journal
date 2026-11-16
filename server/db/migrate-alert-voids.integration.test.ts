import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Measured } from '../../shared/schemas/alert-event.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAlertsNaming, listAlertsOfBrokerDay, listAlertsOfDay, listCountedAlertsOfBrokerDay, recordAlert } from '../repository/alert-events.ts'
import { firstPropBreach } from '../repository/challenge-days.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { ALERT_VOIDS_MIGRATION, countVoids, describeVoids, plannedVoids } from './alert-voids-0072.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0072 against a journal holding his 2026-11-16** (HOTFIX-BASIS-1, D-1008): the guard's rows of 53270668
 * measured on a day start of 4.92 are VOIDED — kept, every one, and counted by no reader — and nothing else is: not the
 * day's rows on the true start, not a rule of no money, not another basis, not another day, not another account.
 *
 * The printout and the migration must name the same rows: `plannedVoids` (TS — what `db:migrate` prints, and what a
 * restore voids again) against the `.sql`. Red-proofs, each against this file alone, on the `.sql`: the window's upper
 * bound dropped (the R9 after it was voided); `R9` left out of the sized rules (the one in it was kept); R27's own-basis
 * test dropped (the R27 on another basis was voided) — each turned a case red.
 */
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < ALERT_VOIDS_MIGRATION).sort()
const DAY = '2026-11-16'

let temp: TempDb
let scratch: string
let journal: Db
let his: string
let other: string

/** Alpari's November clock is UTC+2 and his UTC+3:30: his wall clock is the broker's plus 1:30 (every time here is before 22:30). */
const tehran = (at: string): string => {
  const [h = 0, m = 0, s = 0] = at.split(':').map(Number)
  const seconds = h * 3_600 + m * 60 + s + 90 * 60
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${two(Math.floor(seconds / 3_600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`
}

/** One of his rows as the guard wrote it, at broker time `hh:mm:ss`. */
const alert = (accountId: string, rule: string, level: 1 | 2 | 3, at: string, measured: Measured, extra: { subject?: string; step?: number; day?: string } = {}): string => {
  const id = testId('alert')
  const broker_day = extra.day ?? DAY
  recordAlert(journal, {
    id, account_id: accountId, rule, level, subject: extra.subject ?? '', step: extra.step ?? 0, broker_day,
    broker_time: `${broker_day}T${at}`, day: broker_day, occurred_at: `${broker_day}T${tehran(at)}+03:30`, measured,
  })
  return id
}
const R1_FALSE: Measured = { day_pnl_minor: -2_476, realized_minor: -2_476, floating_minor: 0, limit_minor: 15, balance_at_day_start_minor: 492, deals_until_unix: 1_794_846_650 }
const R30_FALSE: Measured = { state: 'breach', used_minor: 2_476, limit_bp: 500, limit_minor: 25, base_minor: 492, basis: 'balance_sod' }
const R30_TRUE: Measured = { state: 'ok', used_minor: 1_984, limit_bp: 500, limit_minor: 50_000, base_minor: 1_000_000, basis: 'balance_sod' }
const ids = (sql: string): string[] => (journal.prepare(sql).all() as { id: string }[]).map((row) => row.id).sort()

let voided: string[]
let kept: string[]

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0072-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0071.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)

  his = createAccount(journal, makeAccount({ name: 'FeneFx-Alpari-Demo', mt5_account_number: 53_270_668 })).id
  other = createAccount(journal, makeAccount({ name: 'another', mt5_account_number: 53_196_379 })).id
  voided = [
    alert(his, 'R1', 3, '16:34:22', R1_FALSE, { step: 100 }),
    alert(his, 'R30', 3, '16:34:22', R30_FALSE),
    alert(his, 'R9', 3, '16:34:27', { budget_minor: 10, used_minor: 2_476 }), // sized on the false start, names no start
    alert(his, 'R2', 3, '17:10:04', { symbol: 'XAUUSD', limit_at_unix: 1_794_846_650 }, { subject: 'POSITION:395400001' }),
    alert(his, 'R2', 3, '17:40:31', { symbol: 'XAUUSD', limit_at_unix: 1_794_846_650 }, { subject: 'POSITION:395400002' }),
    alert(his, 'R18', 1, '21:00:00', { net_minor: 1_492, alerts: 7, without_reason: 0 }), // counts them with the rest
  ]
  kept = [
    alert(his, 'R15', 2, '09:05:00', { balance_at_day_start_minor: 1_000_000, budget_minor: 20_000 }), // the true start, before
    alert(his, 'R30', 1, '16:58:45', R30_TRUE, { step: 1 }), // the read caught up: the window's end, true
    alert(his, 'R27', 2, '16:40:00', { state: 'warn', limit_minor: 50_000, basis_minor: 1_000_200 }), // in it, another basis
    alert(his, 'R21', 1, '16:45:00', { symbol: 'XAUUSD', reason: 'no-picture' }, { subject: 'POSITION:395300009' }), // in it, no money
    alert(his, 'R9', 2, '17:20:00', { budget_minor: 20_000, used_minor: 15_100 }, { step: 1 }), // after it, on the true start
    alert(his, 'R1', 3, '16:34:22', R1_FALSE, { step: 100, day: '2026-11-17' }), // another day
    alert(other, 'R1', 3, '16:34:22', R1_FALSE, { step: 100 }), // another account
    alert(other, 'R30', 3, '16:34:22', R30_FALSE),
    alert(other, 'R30', 1, '16:58:45', R30_TRUE, { step: 1 }),
  ]
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, ALERT_VOIDS_MIGRATION), path.join(scratch, ALERT_VOIDS_MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([ALERT_VOIDS_MIGRATION])
}

describe('0072 on his journal', () => {
  it('is the one after 0071', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(ALERT_VOIDS_MIGRATION) - 1]).toBe('0071_plays1c.sql')
  })

  it('voids exactly his rows on the false start, the R2s after the voided limit and the day’s summary — and deletes nothing', () => {
    apply()
    expect(ids('SELECT alert_id AS id FROM alert_voids')).toEqual([...voided].sort())
    expect(ids('SELECT id FROM alert_events')).toEqual([...voided, ...kept].sort())
    const r1 = journal.prepare('SELECT decision, reason, evidence FROM alert_voids WHERE alert_id = ?').get(voided[0]) as { decision: string; reason: string; evidence: string }
    expect(r1.decision).toBe('D-1008')
    expect(JSON.parse(r1.evidence)).toEqual({ false_base_minor: 492, true_base_minor: 1_000_000, from: `${DAY}T16:34:22`, to: `${DAY}T16:58:45`, why: 'sized-from-the-start' })
  })

  it('voids the very rows db:migrate prints — the TS predicate and the SQL are one rule, evidence and reason included', () => {
    const planned = plannedVoids(journal).voids
    apply()
    const written = journal.prepare('SELECT alert_id, decision, reason, evidence FROM alert_voids').all() as { alert_id: string; decision: string; reason: string; evidence: string }[]
    const byId = (rows: readonly { alert_id: string }[]) => [...rows].sort((a, b) => a.alert_id.localeCompare(b.alert_id))
    expect(byId(written.map((row) => ({ ...row, evidence: JSON.parse(row.evidence) as unknown })))).toEqual(byId(planned))
    expect(countVoids(journal)).toBe(planned.length)
  })

  it('says each row before it runs: rule, level, his time and the broker’s', () => {
    const said = describeVoids(journal)
    expect(said.count).toBe(6)
    expect(said.lines).toContain('  R1 level 3 at 2026-11-16T18:04:22+03:30 (broker 2026-11-16T16:34:22) — sized-from-the-start')
    expect(said.lines.at(-1)).toBe('in that window: 0 pyramid leg(s); profit-lock days that day: 0')
  })

  it('voids nothing without both anchors — no R30 measured on the true start after the false R1', () => {
    journal.prepare('DELETE FROM alert_events WHERE id = ?').run(kept[1])
    apply()
    expect(countVoids(journal)).toBe(0)
  })
})

describe('after 0072, a voided alert is counted nowhere and kept everywhere it must be', () => {
  beforeEach(apply)

  it('the challenge’s breach: none on his account, the other account’s still there', () => {
    expect(firstPropBreach(journal, his)).toBeNull()
    expect(firstPropBreach(journal, other)).toEqual({ rule: 'R30', broker_day: DAY })
  })

  it('the day strip, the review’s alerts and the mistake proposals leave it out; the guard’s own memory keeps it', () => {
    const counted = kept.slice(0, 5).sort()
    expect(listAlertsOfDay(journal, his, DAY).map((row) => row.id).sort()).toEqual(counted)
    expect(listCountedAlertsOfBrokerDay(journal, his, DAY).map((row) => row.id).sort()).toEqual(counted)
    expect(listAlertsOfBrokerDay(journal, his, DAY)).toHaveLength(11) // raw: its step numbers and its dedupe see every row
    expect(listAlertsNaming(journal, his, ['POSITION:395400001'])).toEqual([])
  })

  it('goes with its alert, and with the account (the schema’s CASCADE)', () => {
    journal.prepare('DELETE FROM alert_events WHERE id = ?').run(voided[3])
    expect(countVoids(journal)).toBe(5)
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(his)
    expect(countVoids(journal)).toBe(0)
  })

  it('refuses a void that names no alert (NOT NULL — a text primary key alone would let it through)', () => {
    expect(() => journal.prepare("INSERT INTO alert_voids (alert_id, decision, reason, evidence, voided_at) VALUES (NULL, 'D-1008', 'a test', '{}', '2026-11-17T09:00:00+03:30')").run())
      .toThrow(/NOT NULL/)
  })

  it.each([
    ['a decision that is not a D-number', { decision: 'ruling' }],
    ['an empty reason', { reason: '   ' }],
    ['evidence that is not an object', { evidence: '[492]' }],
    ['a moment with no offset', { voided_at: '2026-11-17T09:00:00' }],
  ])('refuses %s', (_what, change) => {
    const row = { alert_id: kept[3], decision: 'D-1008', reason: 'a test', evidence: '{}', voided_at: '2026-11-17T09:00:00+03:30', ...change }
    expect(() => journal.prepare('INSERT INTO alert_voids (alert_id, decision, reason, evidence, voided_at) VALUES (@alert_id, @decision, @reason, @evidence, @voided_at)').run(row)).toThrow(/CHECK/)
  })
})
