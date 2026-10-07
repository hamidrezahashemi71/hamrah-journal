import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { MIGRATIONS_DIR } from './migrate.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { createAccount } from '../repository/accounts.ts'
import { makeAccount, makeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **What SQLite's `ALTER TABLE … ADD COLUMN` does with a CHECK that reads another column** — held here
 * rather than believed (`PROMPT_DAY15.md` §1, `CLAIMS_AUDIT.md` finding #1).
 *
 * D-091, `PHASE2_PLAN_CARD_SPEC.md` §16 and 0002's header all said a kind-conditional CHECK cannot be
 * added by `ALTER`, and a full `cards` rebuild was spent on that. It is false on the SQLite that
 * better-sqlite3 ships here (3.53.4 when this was written). What is **documented**
 * (lang_altertable.html): a CHECK on an added column is tested against every existing row, and
 * `ADD COLUMN` fails if one fails. What is **observed, not documented**: that the CHECK may name
 * *another* column, and is then enforced on insert and update. The second half is why this file exists
 * — if a future SQLite stops allowing it, this goes red instead of a migration failing on his machine
 * and the server refusing to start (§7, "a condition checked once at the gate is not an invariant").
 *
 * Every case runs against the schema the real migrations build, with rows in it **before** the
 * `ALTER` — an empty table would test the pre-existing-row rule against nothing (§7's fifth instance).
 * Raw SQL throughout: the subject is the table, not the repository.
 */

let temp: TempDb
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount()).id
})

afterEach(() => {
  temp.cleanup()
})

function insertCard(values: Record<string, unknown>): string {
  const row: Record<string, unknown> = { ...makeCard(accountId), ...values }
  const columns = Object.keys(row)
  temp.db
    .prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`)
    .run(row)
  return row.id as string
}

function setColumn(id: string, column: string, value: unknown): void {
  temp.db.prepare(`UPDATE cards SET ${column} = ? WHERE id = ?`).run(value, id)
}

/**
 * Refused by the named CHECK and by no other. A bare `/CHECK/` also matches 0002's timeframe rule, which a
 * PLAN or TRADE with a timeframe breaks the moment its kind becomes NOTE — so a test that proved nothing
 * would stay green (`data-integrity-reviewer`, day 15). SQLite puts the failing expression in the message.
 */
function refusedBy(expression: string): RegExp {
  return new RegExp(`CHECK constraint failed: ${expression.replaceAll(/[()]/g, '\\$&')}`)
}

function columnsOfCards(): string[] {
  return (temp.db.pragma('table_info(cards)') as { name: string }[]).map((c) => c.name)
}

/** Named in each describe, so a red run says which SQLite answered. */
function sqliteVersion(): string {
  const probe = makeTempDb()
  try {
    return (probe.db.prepare('SELECT sqlite_version() AS v').get() as { v: string }).v
  } finally {
    probe.cleanup()
  }
}

const SQLITE = sqliteVersion()

describe(`ADD COLUMN with a CHECK naming another column, on SQLite ${SQLITE}`, () => {
  const ADD_PROBE = `ALTER TABLE cards ADD COLUMN probe_source TEXT
                       CHECK (probe_source IS NULL OR kind = 'PLAN')`

  it('is accepted on a table that already has rows, and the CHECK is kept in the stored DDL', () => {
    insertCard({ kind: 'NOTE', timeframe: null })

    temp.db.exec(ADD_PROBE)

    const ddl = (temp.db.prepare(`SELECT sql FROM sqlite_schema WHERE name = 'cards'`).get() as { sql: string }).sql
    expect(ddl).toMatch(/probe_source TEXT\s+CHECK \(probe_source IS NULL OR kind = 'PLAN'\)/)
  })

  const PROBE_RULE = refusedBy("probe_source IS NULL OR kind = 'PLAN'")

  it('refuses an INSERT that breaks it, and accepts one that does not', () => {
    temp.db.exec(ADD_PROBE)

    expect(() => insertCard({ kind: 'NOTE', timeframe: null, probe_source: 'X' })).toThrow(PROBE_RULE)
    expect(() => insertCard({ kind: 'PLAN', probe_source: 'X' })).not.toThrow()
  })

  it('refuses an UPDATE of a row that existed before the column did', () => {
    const note = insertCard({ kind: 'NOTE', timeframe: null })
    temp.db.exec(ADD_PROBE)

    expect(() => setColumn(note, 'probe_source', 'X')).toThrow(PROBE_RULE)
  })

  // `timeframe: null`, so the kind change breaks the probe's rule and nothing else.
  it('refuses an UPDATE of the OTHER column that would break it', () => {
    temp.db.exec(ADD_PROBE)
    const plan = insertCard({ kind: 'PLAN', timeframe: null, probe_source: 'X' })

    expect(() => setColumn(plan, 'kind', 'NOTE')).toThrow(PROBE_RULE)
  })

  it('tests existing rows at ADD time, and fails the ADD when one breaks it (documented)', () => {
    insertCard({ kind: 'NOTE', timeframe: null })

    expect(() => temp.db.exec(`ALTER TABLE cards ADD COLUMN probe_source TEXT DEFAULT 'X'
                                 CHECK (probe_source IS NULL OR kind = 'PLAN')`)).toThrow(/CHECK/)
    expect(columnsOfCards()).not.toContain('probe_source')
  })

  /**
   * The failure as it would arrive on his machine: a migration file, through the real runner. It rolls
   * back and records nothing — so the server's startup migrate throws, and the journal is unchanged.
   */
  it('rolls back through migrate() when an existing row breaks it, recording nothing', () => {
    insertCard({ kind: 'NOTE', timeframe: null })
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-add-check-'))
    try {
      fs.cpSync(MIGRATIONS_DIR, scratch, { recursive: true })
      fs.writeFileSync(
        path.join(scratch, '9999_probe.sql'),
        `ALTER TABLE cards ADD COLUMN probe_source TEXT DEFAULT 'X' CHECK (probe_source IS NULL OR kind = 'PLAN');`,
      )

      expect(() => migrateDeliberately(temp.db, scratch)).toThrow(/CHECK/)
      expect(columnsOfCards()).not.toContain('probe_source')
      expect(temp.db.prepare(`SELECT 1 FROM schema_migrations WHERE version = '9999_probe.sql'`).get()).toBeUndefined()
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true })
    }
  })
})

/**
 * **The CHECK the MetaTrader phase's `plan_source` already has** (0002, carried by 0003), which Amendment 1
 * tried to add a second time. `PHASE5_BEFORE_MT5_SPEC.md` §1's table rests on these rows. The expression
 * spans two lines in the DDL, and SQLite quotes it as written, hence `\s+`.
 */
describe('the existing plan_source CHECK', () => {
  const PLAN_SOURCE_RULE = /CHECK constraint failed: plan_source IS NULL\s+OR \(kind = 'PLAN' AND plan_source IN/

  it.each(['NOTE', 'ANALYSIS'])('refuses a plan_source on a %s', (kind) => {
    expect(() => insertCard({ kind, timeframe: null, plan_source: 'PENDING_ORDER' })).toThrow(PLAN_SOURCE_RULE)
  })

  it('refuses setting one on an existing NOTE', () => {
    const note = insertCard({ kind: 'NOTE', timeframe: null })

    expect(() => setColumn(note, 'plan_source', 'PENDING_ORDER')).toThrow(PLAN_SOURCE_RULE)
  })

  it('refuses turning a sourced PLAN into another kind', () => {
    const plan = insertCard({ kind: 'PLAN', timeframe: null, plan_source: 'OPEN_POSITION' })

    expect(() => setColumn(plan, 'kind', 'NOTE')).toThrow(PLAN_SOURCE_RULE)
  })

  it('is the column Amendment 1 tried to add — a second ADD is a duplicate', () => {
    expect(() => temp.db.exec(`ALTER TABLE cards ADD COLUMN plan_source TEXT
                                 CHECK (plan_source IS NULL OR kind = 'PLAN')`)).toThrow(/duplicate column name: plan_source/)
  })
})

/**
 * `PHASE5_BEFORE_MT5_SPEC.md` §8 lists `risk_amount_minor` and its CHECK as a reason for the deferred
 * `cards` rebuild. These are the two shapes the documents name — `DECISIONS_after_11d.md` §2's column,
 * and D-134's `(risk_input_mode IS NULL) = (risk_pct_bp IS NULL)` — asked of `ADD COLUMN`. They record
 * what SQLite does; which shape to build is not decided here.
 */
describe(`risk_amount_minor by ADD COLUMN (D-134), on SQLite ${SQLITE}`, () => {
  it('takes the column with a kind-conditional CHECK, enforced on insert and on the kind', () => {
    // Words only and no timeframe, so turning it into a NOTE breaks the new rule and no older one.
    const trade = insertCard({ kind: 'TRADE', timeframe: null })
    insertCard({ kind: 'NOTE', timeframe: null })

    const rule = "risk_amount_minor IS NULL OR (kind IN ('TRADE','PLAN') AND risk_amount_minor >= 0)"
    temp.db.exec(`ALTER TABLE cards ADD COLUMN risk_amount_minor INTEGER CHECK (${rule})`)

    expect(() => insertCard({ kind: 'NOTE', timeframe: null, risk_amount_minor: 10_000 })).toThrow(refusedBy(rule))
    expect(() => insertCard({ kind: 'TRADE', ...POSITION, risk_amount_minor: -1 })).toThrow(refusedBy(rule))
    expect(() => insertCard({ kind: 'PLAN', ...POSITION, risk_amount_minor: 10_000 })).not.toThrow()
    setColumn(trade, 'risk_amount_minor', 10_000)
    expect(() => setColumn(trade, 'kind', 'NOTE')).toThrow(refusedBy(rule))
  })

  const D134_TIE = '(risk_input_mode IS NULL) = (risk_pct_bp IS NULL)'
  const ADD_WITH_D134_TIE = `ALTER TABLE cards ADD COLUMN risk_amount_minor INTEGER CHECK (${D134_TIE})`

  it("takes D-134's tie between two EXISTING columns, attached to the new one, and enforces it", () => {
    const trade = insertCard({ kind: 'TRADE', ...POSITION })

    temp.db.exec(ADD_WITH_D134_TIE)

    expect(() => insertCard({ kind: 'TRADE', ...POSITION, risk_pct_bp: null })).toThrow(refusedBy(D134_TIE))
    expect(() => setColumn(trade, 'risk_pct_bp', null)).toThrow(refusedBy(D134_TIE))
  })

  /**
   * D-134 records that a partial PATCH of `{ risk_pct_bp: null }` onto a PERCENT plan can write exactly
   * this row today. One of them in the journal and this `ADD COLUMN` fails — so does a rebuild's copy
   * under the same CHECK. Either way, the violations are counted first.
   */
  it('refuses the ADD when the journal already holds a mode with no risk', () => {
    insertCard({ kind: 'PLAN', ...POSITION, risk_pct_bp: null })

    expect(() => temp.db.exec(ADD_WITH_D134_TIE)).toThrow(/CHECK/)
    expect(columnsOfCards()).not.toContain('risk_amount_minor')
  })
})
