import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { accountBefore0016, cardBefore0017, makeAccount, makeCard, makeCardOfKind, makeImage, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { withoutColumns } from '../test-support/instrument-row.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

const MIGRATION = '0015_balance_closures_clock.sql'

/**
 * **Migration 0015 held at the table** (day 23B-3, D-346): the `cards` rebuild that admits the BALANCE kind, and
 * the three new tables.
 *
 * The first half runs on a journal **at 0014** with the shapes his real one has — a plan, a trade recorded from it
 * with its broker's costs, stamp and ticket, a result settling that trade, a card he deleted, and screenshots — then
 * applies 0015 alone and asserts every row came through as itself. No session migrates `data/`: he does, with the
 * commands this session hands over (rule 19). This is the claim that matters there.
 *
 * The second half asserts each new rule **by name**, raw SQL throughout: the CHECK is the guarantee, and a restore
 * inserts rows directly (D-087).
 */

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)

function insertInto(db: Db, table: string, row: Record<string, unknown>): void {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`).run(row)
}

/** A card as a journal at 0014 holds it: `amount_minor` is 0015's, and the fixtures carry it since 23B-4; 0017's six too. */
const at0014 = (card: object): Record<string, unknown> =>
  Object.fromEntries(Object.entries(cardBefore0017(card)).filter(([column]) => column !== 'amount_minor'))

const count = (db: Db, table: string): number => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

const AT = '2026-10-08T12:00:00+03:30'

describe('0015 on a journal at 0014', () => {
  const BEFORE_0015 = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql') && file < MIGRATION)
    .sort()

  let journal: Db
  let scratch: string

  const account = makeAccount()
  const plan = makeCard(account.id, { kind: 'PLAN', timeframe: 'M15', mt5_ticket: 'ORDER:385781746' })
  const trade = makeTradeCard(account.id, {
    from_plan_card_id: plan.id,
    mt5_ticket: 'DEAL:342038203',
    commission_minor: -37,
    swap_minor: 0,
    mt5_broker_time: '2026-10-06T13:31:19',
  })
  const result = makeResultCard(account.id, {
    profit_minor: 0,
    loss_minor: 1306,
    mt5_ticket: 'DEAL:342039324',
    commission_minor: -37,
    swap_minor: 0,
    mt5_broker_time: '2026-10-06T13:33:43',
    settles_card_id: trade.id,
  })
  const deleted = makeCard(account.id, { kind: 'NOTE', timeframe: null, deleted_at: '2026-10-07T09:00:00+03:30' })
  const cards = [plan, trade, result, deleted]
  const images = [makeImage(trade.id), makeImage(trade.id, { sort_index: 1 }), makeImage(deleted.id)]

  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(temp.dataRoot, 'before-0015-'))
    for (const file of BEFORE_0015) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0014.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE_0015)

    insertInto(journal, 'accounts', accountBefore0016(account))
    for (const card of cards) insertInto(journal, 'cards', at0014(card))
    for (const image of images) insertInto(journal, 'card_images', { ...image })

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
  })

  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  it('copies every card across as itself — both links and the broker figures included — with the new column null', () => {
    for (const card of cards) {
      expect(journal.prepare('SELECT * FROM cards WHERE id = ?').get(card.id)).toEqual({ ...cardBefore0017(card), amount_minor: null })
    }
  })

  it('keeps every image row, each on the card it was on', () => {
    const rows = journal.prepare('SELECT * FROM card_images ORDER BY id').all()
    expect(rows).toEqual([...images].sort((a, b) => a.id.localeCompare(b.id)))
  })

  it('has every index back, the ticket index still partial and unique', () => {
    const indexes = journal
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards' AND sql IS NOT NULL ORDER BY name")
      .all() as { name: string }[]
    expect(indexes.map((index) => index.name)).toEqual([
      'idx_cards_account_day',
      'idx_cards_from_plan',
      'idx_cards_settles',
      'idx_cards_ticket',
    ])
    expect(() => {
      insertInto(journal, 'cards', at0014(makeTradeCard(account.id, { mt5_ticket: trade.mt5_ticket })))
    }).toThrow(/UNIQUE constraint failed/)
  })

  it('creates the three new tables empty', () => {
    expect(count(journal, 'plan_closures')).toBe(0)
    expect(count(journal, 'broker_clock_offsets')).toBe(0)
    expect(count(journal, 'instrument_confirmation_history')).toBe(0)
  })

  it('leaves the account cascade working — cards, images and clock measurements together', () => {
    insertInto(journal, 'broker_clock_offsets', {
      account_id: account.id, login: 53_196_379, broker_day: '2026-10-08', offset_minutes: 180, measured_at: AT,
    })
    insertInto(journal, 'plan_closures', {
      id: 'closure-1', card_id: plan.id, source: 'WITHDRAWN', closed_at: AT, created_at: AT,
    })
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(account.id)
    for (const table of ['cards', 'card_images', 'plan_closures', 'broker_clock_offsets']) expect(count(journal, table)).toBe(0)
  })
})

describe('what 0015 lets a #balance card carry, and what it refuses', () => {
  let accountId: string

  beforeEach(() => {
    const account = makeAccount()
    insertInto(temp.db, 'accounts', { ...account })
    accountId = account.id
  })

  /** A BALANCE row as the 23B-4 sync will write one: no body, no position, a signed amount, its ticket and stamp. */
  const balanceRow = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    ...makeCard(accountId, { kind: 'NOTE', timeframe: null }),
    kind: 'BALANCE',
    amount_minor: 50_000,
    mt5_ticket: 'DEAL:341932069',
    mt5_broker_time: '2026-10-06T09:08:11',
    ...overrides,
  })

  it('takes a deposit and a withdrawal, each with its ticket and broker stamp', () => {
    insertInto(temp.db, 'cards', balanceRow())
    insertInto(temp.db, 'cards', balanceRow({ id: 'withdrawal', amount_minor: -50_000, mt5_ticket: 'DEAL:341932070' }))
    expect(temp.db.prepare("SELECT amount_minor FROM cards WHERE kind = 'BALANCE' ORDER BY amount_minor").all()).toEqual([
      { amount_minor: -50_000 },
      { amount_minor: 50_000 },
    ])
  })

  it.each([null, 0])('refuses a #balance card whose amount is %s', (amount) => {
    expect(() => {
      insertInto(temp.db, 'cards', balanceRow({ amount_minor: amount }))
    }).toThrow(refusedBy('balance_has_an_amount'))
  })

  it.each(['ANALYSIS', 'PLAN', 'TRADE', 'NOTE'] as const)('refuses an amount on a %s', (kind) => {
    // Each row is otherwise legal for its kind (built off its own schema), so the amount rule is the only one left.
    const row = makeCardOfKind(accountId, CARD_KINDS[kind])
    expect(() => {
      insertInto(temp.db, 'cards', { ...row, amount_minor: 100 })
    }).toThrow(refusedBy('amount_only_on_a_balance'))
  })

  it('refuses an amount on a #result — a deposit is never a profit (D-340)', () => {
    expect(() => {
      insertInto(temp.db, 'cards', { ...makeResultCard(accountId), amount_minor: 100 })
    }).toThrow(refusedBy('amount_only_on_a_balance'))
  })

  it('refuses profit and loss on a #balance card', () => {
    expect(() => {
      insertInto(temp.db, 'cards', balanceRow({ profit_minor: 50_000, loss_minor: 0 }))
    }).toThrow(/CHECK constraint failed/)
  })

  it('still refuses a kind the journal does not know', () => {
    expect(() => {
      insertInto(temp.db, 'cards', balanceRow({ kind: 'DEPOSIT' }))
    }).toThrow(/CHECK constraint failed/)
  })
})

describe('what 0015 lets a plan closure carry, and what it refuses', () => {
  let planId: string

  beforeEach(() => {
    const account = makeAccount()
    insertInto(temp.db, 'accounts', { ...account })
    const plan = makeCard(account.id, { kind: 'PLAN', timeframe: null, mt5_ticket: 'ORDER:385819031' })
    insertInto(temp.db, 'cards', { ...plan })
    planId = plan.id
  })

  /** His 10-06 Buy Stop 0.20 @ 4195.97, placed 15:17:53 and cancelled 16:33:56 (spike 21D's CSV, D-316). */
  const byBroker = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: 'closure-1', card_id: planId, source: 'BROKER', order_ticket: 'ORDER:385819031', order_state: 'CANCELED',
    broker_time: '2026-10-06T16:33:56', closed_at: '2026-10-06T17:03:56+03:30', created_at: AT, ...overrides,
  })
  const withdrawn = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: 'closure-1', card_id: planId, source: 'WITHDRAWN', closed_at: AT, created_at: AT, ...overrides,
  })

  it('takes a closure by the broker, with its evidence, and one he withdrew, with none', () => {
    insertInto(temp.db, 'plan_closures', byBroker())
    temp.db.prepare('DELETE FROM plan_closures').run()
    insertInto(temp.db, 'plan_closures', withdrawn())
    expect(count(temp.db, 'plan_closures')).toBe(1)
  })

  it('refuses a second closure of one plan', () => {
    insertInto(temp.db, 'plan_closures', withdrawn())
    expect(() => {
      insertInto(temp.db, 'plan_closures', withdrawn({ id: 'closure-2' }))
    }).toThrow(/UNIQUE constraint failed: plan_closures.card_id/)
  })

  it.each([
    ['order_ticket', 'order_ticket_iff_broker'],
    ['order_state', 'order_state_iff_broker'],
    ['broker_time', 'broker_time_iff_broker'],
  ])('refuses a broker closure without its %s', (column, constraint) => {
    expect(() => {
      insertInto(temp.db, 'plan_closures', byBroker({ [column]: null }))
    }).toThrow(refusedBy(constraint))
  })

  it.each([
    ['order_ticket', 'ORDER:385819031', 'order_ticket_iff_broker'],
    ['order_state', 'CANCELED', 'order_state_iff_broker'],
    ['broker_time', '2026-10-06T16:33:56', 'broker_time_iff_broker'],
  ])('refuses broker evidence (%s) on a closure he withdrew himself', (column, value, constraint) => {
    expect(() => {
      insertInto(temp.db, 'plan_closures', withdrawn({ [column]: value }))
    }).toThrow(refusedBy(constraint))
  })

  it.each([
    ['order_state', 'FILLED', 'order_state_ended_unfilled'],
    ['order_ticket', 'DEAL:342038203', 'order_ticket_is_an_order'],
    ['broker_time', '2026-10-06T16:33:56+03:00', 'closure_broker_time_has_no_offset'],
    ['source', 'EXPIRED_BY_HAND', 'closure_source_is_known'],
    ['created_at', '2026-10-08 12:00', 'closure_created_at_is_an_instant'],
    ['closed_at', '2026-10-08 12:00', 'closed_at_is_an_instant'],
  ])('refuses %s = %s', (column, value, constraint) => {
    expect(() => {
      insertInto(temp.db, 'plan_closures', byBroker({ [column]: value }))
    }).toThrow(refusedBy(constraint))
  })

  it('refuses a closure of a card that does not exist', () => {
    expect(() => {
      insertInto(temp.db, 'plan_closures', withdrawn({ card_id: 'no-such-card' }))
    }).toThrow(/FOREIGN KEY constraint failed/)
  })

  /** A closure is part of its plan: a plan removed for good takes its closure; nothing is left pointing nowhere. */
  it('goes with its plan when the plan is removed for good', () => {
    insertInto(temp.db, 'plan_closures', byBroker())
    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(planId)
    expect(count(temp.db, 'plan_closures')).toBe(0)
  })
})

describe('what 0015 lets a clock measurement carry, and what it refuses', () => {
  let accountId: string

  beforeEach(() => {
    const account = makeAccount()
    insertInto(temp.db, 'accounts', { ...account })
    accountId = account.id
  })

  const measured = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    account_id: accountId, login: 53_196_379, broker_day: '2026-10-08', offset_minutes: 180, measured_at: AT, ...overrides,
  })

  it('takes two offsets on one broker day — the day a clock changes — and refuses the same one twice', () => {
    insertInto(temp.db, 'broker_clock_offsets', measured())
    insertInto(temp.db, 'broker_clock_offsets', measured({ offset_minutes: 120 }))
    expect(() => {
      insertInto(temp.db, 'broker_clock_offsets', measured())
    }).toThrow(/UNIQUE constraint failed/)
  })

  it.each([[190], [-855], [855]])('refuses an offset of %s minutes', (minutes) => {
    expect(() => {
      insertInto(temp.db, 'broker_clock_offsets', measured({ offset_minutes: minutes }))
    }).toThrow(refusedBy('offset_is_a_quarter_hour'))
  })

  it.each([
    ['broker_day', '2026-10-8', 'clock_broker_day_is_a_day'],
    ['measured_at', '2026-10-08 12:00', 'measured_at_is_an_instant'],
    ['noticed_at', 'yesterday', 'noticed_at_is_an_instant'],
    ['login', 0, 'clock_login_is_an_account'],
  ])('refuses %s = %s', (column, value, constraint) => {
    expect(() => {
      insertInto(temp.db, 'broker_clock_offsets', measured({ [column]: value }))
    }).toThrow(refusedBy(constraint))
  })
})

describe('what 0015 lets a replaced confirmation carry (D-307)', () => {
  /**
   * **Since 0027 a kept confirmation is about ONE ACCOUNT'S definition** (INSTR-1): the row names the account as well
   * as the symbol, and the reference is to both. The four rules 0015 named are unchanged, and are asserted here as
   * they were — on a history row of an account that defines XAUUSD (the fixture database gives a test's account one).
   */
  const owner = makeAccount({ name: 'the definition’s account' })
  beforeEach(() => {
    insertInto(temp.db, 'accounts', owner)
  })

  const kept = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: 'history-1', account_id: owner.id, symbol: 'XAUUSD', confirmed_login: 53_196_379, confirmed_at: '2026-10-07T10:00:00+03:30',
    replaced_at: AT, replaced_by_fill_ticket: 'POSITION:385735537', ...overrides,
  })

  it('keeps a MetaTrader confirmation a fill replaced', () => {
    insertInto(temp.db, 'instrument_confirmation_history', kept())
    expect(count(temp.db, 'instrument_confirmation_history')).toBe(1)
  })

  it('refuses a symbol the journal does not price', () => {
    expect(() => {
      insertInto(temp.db, 'instrument_confirmation_history', kept({ symbol: 'BTCUSD' }))
    }).toThrow(/FOREIGN KEY constraint failed/)
  })

  /** 0027: the same symbol on another account is another definition — and an account with none of its own has no history. */
  it('refuses a confirmation about an account that does not define the symbol', () => {
    const undefining = makeAccount({ name: 'defines nothing' })
    insertInto(temp.db, 'accounts', undefining)
    temp.db.prepare('DELETE FROM instruments WHERE account_id = ?').run(undefining.id)
    expect(() => {
      insertInto(temp.db, 'instrument_confirmation_history', kept({ account_id: undefining.id }))
    }).toThrow(/FOREIGN KEY constraint failed/)
  })

  it('refuses a confirmation that names no account', () => {
    expect(() => {
      insertInto(temp.db, 'instrument_confirmation_history', withoutColumns(kept(), 'account_id'))
    }).toThrow(/NOT NULL constraint failed: instrument_confirmation_history.account_id/)
  })

  it.each([
    ['confirmed_login', 0, 'history_login_is_an_account'],
    ['replaced_by_fill_ticket', 'ORDER:385735537', 'history_fill_ticket_is_a_filled_namespace'],
    ['confirmed_at', '2026-10-07 10:00', 'confirmed_at_is_an_instant'],
    ['replaced_at', 'today', 'replaced_at_is_an_instant'],
  ])('refuses %s = %s', (column, value, constraint) => {
    expect(() => {
      insertInto(temp.db, 'instrument_confirmation_history', kept({ [column]: value }))
    }).toThrow(refusedBy(constraint))
  })
})
