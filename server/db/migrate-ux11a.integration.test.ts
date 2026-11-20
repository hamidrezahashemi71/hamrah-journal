import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { insertCardBefore0079 } from '../test-support/cards-before-0079.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0077 on a journal that already exists** (UX-11A1, D-1028): `plan_closures` rebuilt so a plan may end as
 * EXPIRED «منقضی شد» or LAPSED «بسته شد», every row copied as it was and every other rule 0015's; and
 * `account_guard_settings.plan_lapse_minutes`, 60 on every existing account. Raw SQL for every CHECK, because a
 * restore inserts rows directly.
 *
 * Red-proofs, each against this file alone: `closure_source_is_known` left at 0015's two ("takes EXPIRED and LAPSED");
 * the INSERT … SELECT taken out of 0077 ("keeps every closure"); `plan_lapse_minutes_is_a_span` taken out.
 */
const MIGRATION = '0077_ux11a.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const AT = '2026-11-19T09:24:00+03:30'

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let plans: string[]

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0077-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0076.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_196_379 })).id
  plans = ['Buy the PDL retest.', 'Sell the PDH sweep.', 'Fade the spike.', 'Buy the 4100 level.'].map((body) =>
    insertCardBefore0079(journal, makeCard(accountId, { kind: 'PLAN', body })).id)
  journal.prepare('INSERT INTO account_guard_settings (account_id, updated_at) VALUES (?, ?)').run(accountId, INSTANT)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}
const closures = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM plan_closures ORDER BY id').all() as Record<string, unknown>[]
const close = (id: string, cardId: string, source: string, broker: { ticket: string; state: string; time: string } | null = null): void => {
  journal.prepare(
    `INSERT INTO plan_closures (id, card_id, source, order_ticket, order_state, broker_time, closed_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, cardId, source, broker?.ticket ?? null, broker?.state ?? null, broker?.time ?? null, AT, AT)
}
const BROKER = { ticket: 'ORDER:356967003', state: 'EXPIRED', time: '2026-11-19T09:24:00' }

describe('0077 on a journal that already exists', () => {
  it('is the one after 0076', () => {
    expect(BEFORE.at(-1)).toBe('0076_houg1.sql')
  })

  it('keeps every closure exactly — the broker’s and his — and gives every settings row 60 minutes', () => {
    close('closure-broker', plans[0] ?? '', 'BROKER', BROKER)
    close('closure-mine', plans[1] ?? '', 'WITHDRAWN')
    const before = closures()
    const settings = journal.prepare('SELECT * FROM account_guard_settings').all() as Record<string, unknown>[]
    expect(before).toHaveLength(2)

    apply()

    expect(closures()).toEqual(before)
    expect(journal.prepare('SELECT * FROM account_guard_settings').all()).toEqual(settings.map((row) => ({ ...row, plan_lapse_minutes: 60 })))
    expect(journal.pragma('foreign_key_check')).toEqual([])
    // The rebuilt table is the one name every reader uses, and the build table is gone.
    const tables = journal.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'plan_closures%'").all()
    expect(tables).toEqual([{ name: 'plan_closures' }])
  })

  // Every other rule 0015's, word for word — the table SQLite keeps, comments and its name's quoting aside (reviewer's minor 2).
  it('is 0015’s table but for the one widened CHECK', () => {
    const ddl = (): string => (journal.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'plan_closures'").get() as { sql: string }).sql
    const normal = (sql: string): string => sql.replace(/--[^\n]*/g, '').replace(/"?plan_closures(?:_new)?"?/, 'plan_closures').replace(/\s+/g, ' ').trim()
    const before = normal(ddl())
    expect(before).toContain("source IN ('BROKER','WITHDRAWN')")
    apply()
    expect(normal(ddl())).toBe(before.replace("source IN ('BROKER','WITHDRAWN')", "source IN ('BROKER','WITHDRAWN','EXPIRED','LAPSED')"))
  })

  it('takes EXPIRED and LAPSED with no broker evidence, and nothing else new', () => {
    apply()
    expect(() => { close('closure-expired', plans[0] ?? '', 'EXPIRED') }).not.toThrow()
    expect(() => { close('closure-lapsed', plans[1] ?? '', 'LAPSED') }).not.toThrow()
    expect(() => { close('closure-other', plans[2] ?? '', 'CLOSED') }).toThrow(refusedBy('closure_source_is_known'))
    // Evidence is the broker's alone, as 0015 held it for WITHDRAWN.
    expect(() => { close('closure-evidence-1', plans[2] ?? '', 'EXPIRED', BROKER) }).toThrow(refusedBy('order_ticket_iff_broker'))
    expect(() => { close('closure-evidence-2', plans[2] ?? '', 'LAPSED', BROKER) }).toThrow(refusedBy('order_ticket_iff_broker'))
    expect(() => { close('closure-broker', plans[2] ?? '', 'BROKER', BROKER) }).not.toThrow()
    expect(() => { close('closure-bare-broker', plans[3] ?? '', 'BROKER') }).toThrow(refusedBy('order_ticket_iff_broker'))
  })

  it('still holds one ending per plan, an instant for each moment, and goes with its plan', () => {
    apply()
    close('closure-1', plans[0] ?? '', 'EXPIRED')
    expect(() => { close('closure-2', plans[0] ?? '', 'LAPSED') }).toThrow(/UNIQUE constraint failed: plan_closures.card_id/)
    expect(() => {
      journal.prepare("INSERT INTO plan_closures (id, card_id, source, closed_at, created_at) VALUES ('closure-3', ?, 'LAPSED', '2026-11-19 09:24', ?)").run(plans[1], AT)
    }).toThrow(refusedBy('closed_at_is_an_instant'))
    expect(() => { close('closure-4', 'no-such-card', 'LAPSED') }).toThrow(/FOREIGN KEY constraint failed/)
    journal.prepare('DELETE FROM cards WHERE id = ?').run(plans[0])
    expect(closures()).toEqual([])
  })

  it('takes a whole number of minutes from 15 to 720, and nothing else', () => {
    apply()
    const set = (value: unknown): void => { journal.prepare('UPDATE account_guard_settings SET plan_lapse_minutes = ? WHERE account_id = ?').run(value, accountId) }
    for (const value of [15, 60, 720]) expect(() => { set(value) }, String(value)).not.toThrow()
    for (const value of [14, 721, 0, -60, 60.5, 'sixty']) expect(() => { set(value) }, String(value)).toThrow(refusedBy('plan_lapse_minutes_is_a_span'))
    expect(() => { set(null) }).toThrow(/NOT NULL constraint failed: account_guard_settings.plan_lapse_minutes/)
  })
})
