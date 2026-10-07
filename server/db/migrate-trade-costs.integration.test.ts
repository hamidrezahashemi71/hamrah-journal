import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'

const MIGRATION = '0012_trade_costs_and_broker_time.sql'

/**
 * **Migration 0012's guarantees, held at the table** (day 21B) — the cost columns and the broker's own
 * clock, each refused on a kind that may not carry it, and the stamp refused if it claims a zone.
 *
 * Raw SQL throughout: the subject is the **database**. A rule that lives only in Zod is a property of
 * whoever calls it (D-087), and `restoreNewestBackup` inserts rows directly — so the CHECK is the
 * guarantee and `CardSchema` is the better message.
 *
 * Every constraint here is **named**, which is the whole reason `refusedBy` can assert *which* rule
 * fired: SQLite reports an unnamed CHECK by quoting its entire expression, and a bare `/CHECK/` matcher
 * passes for the wrong reason (0008's lesson, 0011's practice).
 */

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

/** The constraint that refused a write, by name — never a bare /CHECK/, which any rule satisfies. */
const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)

function insert(values: Record<string, unknown>): void {
  const accountId = createAccount(temp.db, makeAccount()).id
  const row: Record<string, unknown> = { ...makeTradeCard(accountId), ...values }
  const columns = Object.keys(row)
  temp.db
    .prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`)
    .run(row)
}

function insertOfKind(kind: string, values: Record<string, unknown>): void {
  const accountId = createAccount(temp.db, makeAccount()).id
  const row: Record<string, unknown> = { ...makeCard(accountId, { kind: kind as 'TRADE' }), ...values }
  const columns = Object.keys(row)
  temp.db
    .prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`)
    .run(row)
}

describe('what the broker charged', () => {
  it('takes his own two figures, signed, on a #trade', () => {
    // DEAL:341997839 — 0.01 lot XAUUSD, commission −0.07, no swap.
    expect(() => { insert({ commission_minor: -7, swap_minor: 0 }) }).not.toThrow()
    // The 0.15-lot deal, whose −1.13 is what disproves the per-lot rule (D-278).
    expect(() => { insert({ commission_minor: -113, swap_minor: 0 }) }).not.toThrow()
    // A swap he paid overnight, which none of his own deals carries yet.
    expect(() => { insert({ commission_minor: -75, swap_minor: -34 }) }).not.toThrow()
  })

  it('takes zero, which is a real answer and not an absence', () => {
    expect(() => { insert({ commission_minor: 0, swap_minor: 0 }) }).not.toThrow()
  })

  it('takes a positive figure, because a rebate is money too', () => {
    expect(() => { insert({ commission_minor: 12 }) }).not.toThrow()
  })

  it.each(['commission_minor', 'swap_minor'])('refuses %s on a kind that may not carry it', (column) => {
    for (const kind of ['ANALYSIS', 'NOTE', 'PLAN']) {
      expect(() => { insertOfKind(kind, { [column]: -7 }) }).toThrow(
        refusedBy(column === 'commission_minor' ? 'commission_only_on_a_trade' : 'swap_only_on_a_trade'),
      )
    }
  })

  /**
   * **A `#result` is refused today, and that is the binding ruling rather than an oversight**
   * (`scope-warden`, twice). The `#result` fill is day 23, and nothing yet writes, reads or tests one of
   * these columns on a RESULT row — so permitting it now would be the "column nothing reads" problem of
   * `PHASE2_MT5_FILL_SPEC.md` §17 moved onto a CHECK clause.
   *
   * **The cost is recorded where day 23 will find it:** SQLite cannot ALTER a CHECK, so widening this
   * means rebuilding `cards` — a rebuild already scheduled, already gated on this very session, and which
   * `PHASE5_BEFORE_MT5_SPEC.md` §8 already says "carries every CHECK change foreseeable at that time".
   * This test is the foreseeing. If it turns red on day 23 because a `#result` legitimately carries a
   * commission, the answer is the rebuild, not a looser CHECK here.
   */
  it('refuses a #result today — day 23 widens this in the rebuild, not by loosening it', () => {
    /**
     * **`timeframe: null` is load-bearing, and `data-integrity-reviewer` is why it is written out.**
     *
     * `makeCard` defaults to `M15`, and 0001's older CHECK says only an `ANALYSIS` or a `TRADE` may carry a
     * timeframe — so a RESULT row built from the fixture is refused by **two** constraints at once. The
     * review's mutation run found it: with `commission_only_on_a_trade` removed this case still went red,
     * because the timeframe CHECK caught the row instead.
     *
     * It was not a false pass — `refusedBy` asserts the constraint's NAME, which is the whole reason these
     * CHECKs are named (0008's lesson). But a test refused for two reasons proves its own only as long as
     * nobody ever loosens that matcher to a bare `/CHECK/`, and that is too thin a thread. With the
     * timeframe nulled, the commission CHECK is the only thing left that can refuse this row.
     */
    expect(() => {
      insertOfKind('RESULT', { commission_minor: -7, profit_minor: 526, loss_minor: 0, timeframe: null })
    }).toThrow(refusedBy('commission_only_on_a_trade'))
  })
})

describe('what the broker’s clock said', () => {
  it('takes the stamp his History tab shows', () => {
    expect(() => { insert({ mt5_broker_time: '2026-10-06T11:35:33' }) }).not.toThrow()
  })

  /**
   * **The one wrong value that would look right.** `+03:00` on the end would claim the journal knows a
   * zone — and the whole of D-275 is that the zone is measured or absent. The derived instant lives in
   * `occurred_at`, in his offset; this column is a reading, not an instant.
   */
  it.each([
    '2026-10-06T11:35:33+03:00',
    '2026-10-06T11:35:33Z',
    '2026-10-06T11:35:33.000',
    '2026-10-06T11:35',
    '2026-10-06 11:35:33',
    '2026-10-06',
    '1791286533',
    '',
  ])('refuses %o, which is not a bare broker clock', (stamp) => {
    expect(() => { insert({ mt5_broker_time: stamp }) }).toThrow(refusedBy('broker_time_has_no_offset'))
  })

  it('refuses a broker stamp on a kind that may not carry one', () => {
    expect(() => { insertOfKind('PLAN', { mt5_broker_time: '2026-10-06T11:35:33' }) }).toThrow(
      refusedBy('broker_time_only_on_a_trade'),
    )
  })

  /**
   * **The stamp and the instant are independent, and the table lets them disagree** — which is the
   * date banner's rule at the level of the schema. A deal the broker stamps late on its own 6th is the
   * 7th for him, and he may still file it under the 5th if that is the tab he is on. Nothing in the DDL
   * ties any of the three together, and nothing should.
   */
  it('lets the stamp, the instant and the day all disagree', () => {
    expect(() => {
      insert({
        mt5_broker_time: '2026-10-06T23:50:00',
        occurred_at: '2026-10-07T00:20:00+03:30',
        day: '2026-10-05',
      })
    }).not.toThrow()
  })
})

/**
 * **A journal that already exists gets three nulls and nothing else.** The same claim 0008's and 0007's
 * tests make, because it is the one that matters on his real data: no backfill, no `UPDATE`, no rebuild.
 */
describe('0012 on a journal that already exists', () => {
  const BEFORE_0012 = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql') && !file.startsWith('0012'))
    .sort()

  let journal: Db
  let scratch: string

  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(temp.dataRoot, 'before-0012-'))
    for (const file of BEFORE_0012) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0011.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE_0012)
  })

  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  it('keeps every card, each with no costs and no broker stamp', () => {
    const account = makeAccount()
    const card = makeCard(account.id)
    const withoutTheNewColumns = (row: Record<string, unknown>): Record<string, unknown> =>
      Object.fromEntries(
        Object.entries(row).filter(([column]) => !['commission_minor', 'swap_minor', 'mt5_broker_time'].includes(column)),
      )

    for (const [table, row] of [['accounts', account], ['cards', card]] as [string, Record<string, unknown>][]) {
      const values = withoutTheNewColumns(row)
      const columns = Object.keys(values)
      journal
        .prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`)
        .run(values)
    }

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(
      journal.prepare('SELECT commission_minor, swap_minor, mt5_broker_time FROM cards WHERE id = ?').get(card.id),
    ).toEqual({ commission_minor: null, swap_minor: null, mt5_broker_time: null })
  })

  it('adds three columns and rebuilds nothing', () => {
    const rootPage = () =>
      (journal.prepare("SELECT rootpage FROM sqlite_master WHERE type = 'table' AND name = 'cards'").get() as {
        rootpage: number
      }).rootpage
    const indexes = () =>
      journal.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards' ORDER BY name").all()

    const pageBefore = rootPage()
    const indexesBefore = indexes()

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    /**
     * **The page the table lives on is the proof.** `ADD COLUMN` only rewrites the stored schema text, so
     * `rootpage` is unchanged; a `DROP TABLE` and `CREATE` — 0002's shape, and the cascade hazard
     * `ARCHITECTURE.md` §3 is a banner about — gives the table a new one. Asserting the DDL string instead
     * would be asserting how SQLite formats it.
     */
    expect(rootPage()).toBe(pageBefore)
    expect(indexes()).toEqual(indexesBefore)
    expect(journal.pragma('foreign_key_check')).toEqual([])

    const columns = journal.pragma('table_info(cards)') as { name: string }[]
    for (const column of ['commission_minor', 'swap_minor', 'mt5_broker_time']) {
      expect(columns.map((entry) => entry.name)).toContain(column)
    }
  })
})
