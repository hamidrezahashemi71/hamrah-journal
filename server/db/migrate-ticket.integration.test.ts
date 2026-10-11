import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { CARD_COLUMNS_SINCE_0017, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'

/**
 * **Migration 0008's two guarantees, held at the table** (day 18) — the ticket's shape, and the rule
 * that one MetaTrader object reaches at most one live card of each kind (D-233, D-235, D-229).
 *
 * Raw SQL throughout: the subject is the **database**. `PROMPT_DAY18.md` §1 asks for exactly this —
 * *"two `#plan` rows with one ticket must be refused by the database, not by a check in the
 * repository"* — because a rule that lives in one function is a property of whoever calls it (D-087),
 * and `restoreNewestBackup` calls `createCard` directly, as does every future fill.
 *
 * Several of these cases describe rows the Zod layer would refuse today — a `#trade` carrying a ticket,
 * for instance, since `#trade` will not declare `mt5_ticket` until the deal fill. That is deliberate:
 * the index has to be right for the schema this project is heading towards, and the day the column
 * reaches `#trade` must not be the day anyone discovers the index refuses the plan/trade pair.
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

function insertCard(values: Record<string, unknown> = {}): string {
  const row: Record<string, unknown> = { ...makeCard(accountId), ...values }
  const columns = Object.keys(row)
  temp.db
    .prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`)
    .run(row)
  return row.id as string
}

/**
 * Refused by the ticket's own CHECK and by no other. A bare `/CHECK/` also matches 0002's timeframe
 * rule and its stop-side rule, either of which a fixture can break by accident — so a test that proved
 * nothing would stay green (`data-integrity-reviewer`, day 15). The constraint is named in 0008 so this
 * matcher can be one token instead of five lines of expression.
 */
const REFUSED_BY_TICKET_SHAPE = /CHECK constraint failed: mt5_ticket_is_namespaced/

/**
 * The double-fill guard, named by its columns so a different UNIQUE failure cannot be mistaken for it.
 *
 * SQLite reports a unique-index violation by listing the indexed **columns**, not the index's name —
 * checked here rather than assumed, because the first cut of this file asserted
 * `index 'idx_cards_ticket'` and was told otherwise. The three columns are what this index is.
 */
const REFUSED_BY_TICKET_INDEX = /UNIQUE constraint failed: cards\.account_id, cards\.kind, cards\.mt5_ticket/

describe("the ticket's shape, as the table enforces it", () => {
  it('takes the three namespaces, and only with a real number behind them', () => {
    for (const ticket of ['ORDER:1', 'ORDER:375371967', 'POSITION:379336023', 'DEAL:375371967']) {
      expect(() => insertCard({ mt5_ticket: ticket })).not.toThrow()
    }
  })

  it('takes null — which is every card written before day 18', () => {
    expect(() => insertCard({ mt5_ticket: null })).not.toThrow()
  })

  /**
   * Each of these is a real way the value could go wrong, not a fuzz list.
   *
   * The bare number is the one that matters most: in MT5 a position's identifier is normally the ticket
   * of the order that opened it, so a number with no namespace means different things on different
   * cards — one column with two meanings, which D-233 refuses.
   */
  it.each([
    ['a bare number, which is the collision D-233 removed', '379336023'],
    ['a prefix that merely starts like one', 'ORDERS:123'],
    ['an unknown namespace', 'TRADE:123'],
    ['a lower-case namespace', 'order:123'],
    ['a leading zero', 'ORDER:0123'],
    ['zero itself', 'ORDER:0'],
    ['no number at all', 'ORDER:'],
    ['a non-digit in the tail', 'ORDER:12A3'],
    ['a second colon', 'POSITION:1:2'],
    ['a space', 'ORDER: 123'],
    ['the empty string', ''],
  ])('refuses %s', (_case, ticket) => {
    expect(() => insertCard({ mt5_ticket: ticket })).toThrow(REFUSED_BY_TICKET_SHAPE)
  })

  /** `mt5_ticket` is write-once in the repository; the table does not take the repository's word for it. */
  it('refuses a bad ticket written by a later UPDATE, not only by an INSERT', () => {
    const id = insertCard({ mt5_ticket: 'ORDER:375371967' })
    expect(() => temp.db.prepare('UPDATE cards SET mt5_ticket = ? WHERE id = ?').run('375371967', id)).toThrow(
      REFUSED_BY_TICKET_SHAPE,
    )
  })
})

describe('one MetaTrader object, at most one live card of each kind', () => {
  it('refuses a second live #plan on one ticket — the double fill', () => {
    insertCard({ kind: 'PLAN', mt5_ticket: 'POSITION:379336023' })
    expect(() => insertCard({ kind: 'PLAN', mt5_ticket: 'POSITION:379336023' })).toThrow(REFUSED_BY_TICKET_INDEX)
  })

  /**
   * **D-235's whole point, and the reason `kind` is in the index.** A `#plan` and the `#trade` recorded
   * from it describe one position and may both hold its ticket: they are two records of one thing, not
   * two counts of it. An index over `(account_id, mt5_ticket)` would look simpler and would refuse
   * exactly the pairing this project was built to record.
   */
  it('allows a #plan and a #trade to hold the same POSITION ticket', () => {
    insertCard({ kind: 'PLAN', mt5_ticket: 'POSITION:379336023' })
    expect(() => insertCard({ kind: 'TRADE', mt5_ticket: 'POSITION:379336023' })).not.toThrow()
  })

  /** Two brokers can issue the same number. `account_id` is in the index for this and nothing else. */
  it('allows two accounts to hold the same ticket', () => {
    const other = createAccount(temp.db, makeAccount({ name: 'Live' })).id
    insertCard({ kind: 'PLAN', mt5_ticket: 'ORDER:375371967' })
    expect(() =>
      insertCard({ account_id: other, kind: 'PLAN', mt5_ticket: 'ORDER:375371967' }),
    ).not.toThrow()
  })

  /**
   * **D-229.** A deleted card is not in the journal, so its ticket is free. Without the `deleted_at`
   * term, deleting a card by mistake would mean the order it came from could never be recorded again —
   * and the refusal would point at a card he cannot see.
   */
  it('frees a ticket when its card is deleted, and takes it back when that card is restored', () => {
    const first = insertCard({ kind: 'PLAN', mt5_ticket: 'ORDER:375371967' })
    temp.db.prepare('UPDATE cards SET deleted_at = ? WHERE id = ?').run('2026-09-18T10:00:00+03:30', first)

    expect(() => insertCard({ kind: 'PLAN', mt5_ticket: 'ORDER:375371967' })).not.toThrow()

    // And the mirror of it: with the ticket now on a live card, restoring the deleted one is refused
    // by the index. The application checks first so the refusal is a sentence (MT5 §7.1) — this is the
    // floor underneath that check, which is what makes the sentence a courtesy rather than the rule.
    expect(() =>
      temp.db.prepare('UPDATE cards SET deleted_at = NULL WHERE id = ?').run(first),
    ).toThrow(REFUSED_BY_TICKET_INDEX)
  })

  /** Hand-written cards are exempt, or the second one ever written would be refused. */
  it('allows any number of live cards with no ticket at all', () => {
    for (let i = 0; i < 3; i += 1) expect(() => insertCard({ kind: 'PLAN', mt5_ticket: null })).not.toThrow()
  })
})

/**
 * **0008 meeting a journal that already has cards in it** — §7's rule for a migration, as 0005's, 0007's
 * and 0006's tests apply it: stop at 0007, write cards the way 0007 left the table, then meet the real
 * directory. *A fixture that is convenient is a fixture that is empty*, and an empty table cannot
 * exercise `ADD COLUMN`'s promise that the CHECK is tested against every row already there.
 *
 * There is no "two colliding rows already in the journal" case, and that is not an omission: the column
 * and its unique index are created by the same migration, so no row can hold a ticket before the index
 * exists. Said here rather than left as a gap someone re-derives later.
 */
describe('0008 on a journal that already exists', () => {
  const TICKET_MIGRATION = '0008_broker_account_and_ticket.sql'

  const BEFORE_0008 = [
    '0001_init.sql',
    '0002_plan_and_instruments.sql',
    '0003_price_needs_its_instrument.sql',
    '0004_index_plan_link.sql',
    '0005_account_thresholds.sql',
    '0006_daily_loss_limit.sql',
    '0007_soft_delete.sql',
  ]

  let scratch: string
  let journal: Db

  /**
   * **Applies 0008 and stops.** `migrateDeliberately(journal, MIGRATIONS_DIR)` from the 0007 state would apply
   * every migration written after 0008 as well, so a test titled for 0008 would be asserting the state
   * produced by migrations that do not exist yet — true by luck until one of them lands, which is
   * exactly how `migrate-soft-delete` came to blame 0007 for 0008's index. Adding the file under test
   * to the same scratch directory the setup already builds keeps the subject the title's.
   */
  const applyOnly0008 = (): string[] => {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, TICKET_MIGRATION), path.join(scratch, TICKET_MIGRATION))
    return migrateDeliberately(journal, scratch)
  }

  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0008-'))
    for (const file of BEFORE_0008) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0007.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE_0008)
  })

  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  /** Raw inserts, naming only the columns the table had at 0007 — the repository's SELECT is ahead of it. */
  function insertAt0007(table: string, row: Record<string, unknown>): void {
    // 0012's three joined this list on day 21B, for the reason the fixture is typed as a `Card`.
    const columns = Object.keys(row).filter(
      (column) => !['mt5_ticket', 'mt5_account_number', 'commission_minor', 'swap_minor', 'mt5_broker_time', 'settles_card_id', 'amount_minor', 'archived_at', ...CARD_COLUMNS_SINCE_0017].includes(column),
    )
    journal
      .prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`)
      .run(Object.fromEntries(columns.map((column) => [column, row[column]])))
  }

  it('keeps every card and every account, each unbound and hand-written', () => {
    const account = makeAccount()
    insertAt0007('accounts', account)
    const card = makeCard(account.id)
    insertAt0007('cards', card)

    expect(applyOnly0008()).toEqual([TICKET_MIGRATION])

    expect(journal.prepare('SELECT mt5_ticket FROM cards WHERE id = ?').get(card.id)).toEqual({ mt5_ticket: null })
    expect(journal.prepare('SELECT mt5_account_number FROM accounts WHERE id = ?').get(account.id)).toEqual({
      mt5_account_number: null,
    })
  })

  it('adds two columns and one index, and rebuilds nothing', () => {
    const cardIndexes = () =>
      journal.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards' ORDER BY name").all()
    const before = cardIndexes()

    applyOnly0008()

    // The indexes 0002 and 0004 created are still there: `ADD COLUMN` does not drop them, and a rebuild
    // would have (0002's header, and `migrate-rebuild.integration.test.ts`).
    expect(cardIndexes()).toEqual([...before, { name: 'idx_cards_ticket' }].sort((a, b) =>
      (a as { name: string }).name.localeCompare((b as { name: string }).name),
    ))
  })
})
