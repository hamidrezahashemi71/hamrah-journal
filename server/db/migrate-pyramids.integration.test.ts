import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CardSchema } from '../../shared/schemas/card.ts'
import { DEFAULT_GUARD_SETTINGS, DEFAULT_GUARD_THRESHOLDS, GuardSettingsRowSchema, GuardSettingsSchema } from '../../shared/schemas/guard-settings.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { createCard, getCard, updateCard } from '../repository/cards.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { CARD_COLUMNS_SINCE_0017, cardBefore0023, INSTANT, makeAccount, makeCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0021 against a journal that already holds thresholds and trades** (5L-B2), and its guarantees held at the
 * table: raw SQL for every CHECK, each named, because a restore inserts rows directly (D-087).
 *
 * 0021 is three `ALTER TABLE … ADD COLUMN` and two `CREATE TABLE`. What must hold: every value a row already had is
 * still there, `cards` is not rebuilt, an existing thresholds row takes ruling B8's two adds, every existing card
 * keeps no pyramid, and both new tables start empty and go with their account.
 *
 * Red-proofs, each run against this file alone (seven): a DEFAULT in the migration that differs from
 * `DEFAULT_GUARD_SETTINGS`; the `typeof` test left out of `max_adds_in_range`; `leg_index_goes_with_its_pyramid` left
 * out; `pyramid_only_on_a_trade` left out; `lock_peak_is_not_below_the_trigger` left out; `max_adds` missing from the
 * repository's list; `pyramid_id` put on the write-once list — each turned a case below red.
 */
const MIGRATION = '0021_pyramids.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const insert = (db: Db, table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

describe('0021 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0021-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0020.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  it('is the one after 0020, and 0022 the one after it', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0020_risk_budget.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0022_auto_record.sql')
  })

  /** His journal at 0020: thresholds he saved, a trade the sync wrote, a note. Written as the journal at 0020 writes them. */
  it('keeps every threshold and every card, gives the row two adds and the cards no pyramid, and rebuilds nothing', () => {
    const account = createAccount(journal, makeAccount({ name: 'Alpari demo', mt5_account_number: 53_196_379 }))
    insert(journal, 'account_guard_settings', {
      account_id: account.id, no_stop_seconds: 45, revenge_minutes: null, max_trades_per_day: 4, allowed_from_minute: 540, allowed_to_minute: 1_260,
      drawdown_max_bp: 250, budget_bp: 150, lock_trigger_bp: 250, lock_level_bp: 125, rollover_minute: 1_435, updated_at: INSTANT,
    })
    const at0020 = (card: object): Record<string, unknown> =>
      Object.fromEntries(Object.entries(cardBefore0023(card)).filter(([column]) => column !== 'pyramid_id' && column !== 'leg_index'))
    const cards = [makeTradeCard(account.id, { mt5_ticket: 'DEAL:341997839' }), makeCard(account.id)]
    for (const card of cards) insert(journal, 'cards', at0020(card))
    const rootPage = (): unknown => journal.prepare("SELECT rootpage FROM sqlite_master WHERE type = 'table' AND name = 'cards'").get()
    const before = { accounts: listAccounts(journal), root: rootPage() }

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect({ accounts: listAccounts(journal), root: rootPage() }).toEqual(before)
    // Raw SQL: the repository now names 0022's column too, which a journal at 0021 does not have yet.
    expect(journal.prepare('SELECT * FROM account_guard_settings').all()).toEqual([{
      account_id: account.id, no_stop_seconds: 45, revenge_minutes: null, max_trades_per_day: 4, allowed_from_minute: 540, allowed_to_minute: 1_260,
      drawdown_max_bp: 250, budget_bp: 150, lock_trigger_bp: 250, lock_level_bp: 125, rollover_minute: 1_435, updated_at: INSTANT, max_adds: 2,
    }])
    // Raw SQL here too: the repository names 0023's columns, which a journal at 0021 does not have yet.
    for (const card of cards) {
      expect(journal.prepare('SELECT * FROM cards WHERE id = ?').get(card.id)).toEqual({ ...cardBefore0023(card), pyramid_id: null, leg_index: null })
    }
    expect(journal.prepare('SELECT COUNT(*) AS rows FROM pyramid_legs').get()).toEqual({ rows: 0 })
    expect(journal.prepare('SELECT COUNT(*) AS rows FROM profit_lock_days').get()).toEqual({ rows: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })

  /** One number, two places: what 0021 back-fills is what an account with no row is guarded by. */
  it('back-fills exactly the default the code holds', () => {
    const account = createAccount(journal, makeAccount())
    insert(journal, 'account_guard_settings', { account_id: account.id, updated_at: INSTANT })
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    migrateDeliberately(journal, scratch)
    expect(journal.prepare('SELECT max_adds FROM account_guard_settings WHERE account_id = ?').get(account.id)).toEqual({ max_adds: DEFAULT_GUARD_SETTINGS.max_adds })
    expect(DEFAULT_GUARD_SETTINGS.max_adds).toBe(2)
  })
})

describe('max_adds', () => {
  it('round-trips: a number, none at all (0), and null as off', () => {
    const account = createAccount(temp.db, makeAccount())
    for (const max_adds of [3, 0, null]) {
      const mine = { ...DEFAULT_GUARD_SETTINGS, max_adds }
      expect(saveGuardSettings(temp.db, account.id, mine, INSTANT)).toEqual(mine)
    }
  })

  it.each([[-1], [11], [1.5], ['two']])('is refused at the table as %o, by max_adds_in_range', (max_adds) => {
    const row = { account_id: createAccount(temp.db, makeAccount()).id, ...DEFAULT_GUARD_THRESHOLDS, updated_at: INSTANT, max_adds }
    expect(() => { insert(temp.db, 'account_guard_settings', row) }).toThrow(refusedBy('max_adds_in_range'))
  })

  it('is refused by the schema for the same values, defaults on a row from before 0021, and is never left out of a save', () => {
    const ok = (max_adds: unknown) => GuardSettingsSchema.safeParse({ ...DEFAULT_GUARD_SETTINGS, max_adds }).success
    expect([ok(-1), ok(11), ok(1.5), ok(0), ok(10), ok(null)]).toEqual([false, false, false, true, true, true])
    const before0021 = Object.fromEntries(Object.entries({ account_id: testId('account'), ...DEFAULT_GUARD_SETTINGS, updated_at: INSTANT }).filter(([key]) => key !== 'max_adds'))
    expect(GuardSettingsRowSchema.parse(before0021).max_adds).toBe(2)
    expect(GuardSettingsSchema.safeParse(before0021).success).toBe(false)
  })
})

describe('a #trade’s pyramid and leg', () => {
  const trade = (values: Record<string, unknown>): void => {
    insert(temp.db, 'cards', { ...makeTradeCard(createAccount(temp.db, makeAccount()).id), ...values })
  }

  it('takes a leg of a pyramid named by a DEAL: ticket, and a trade with neither', () => {
    expect(() => { trade({ pyramid_id: 'DEAL:342040905', leg_index: 2 }) }).not.toThrow()
    expect(() => { trade({ pyramid_id: null, leg_index: null }) }).not.toThrow()
  })

  it('refuses one without the other', () => {
    expect(() => { trade({ pyramid_id: 'DEAL:342040905', leg_index: null }) }).toThrow(refusedBy('leg_index_goes_with_its_pyramid'))
    expect(() => { trade({ pyramid_id: null, leg_index: 2 }) }).toThrow(refusedBy('leg_index_goes_with_its_pyramid'))
  })

  it.each(['POSITION:386788801', 'DEAL:', 'DEAL:0', 'DEAL:12a', '342040905', 'DEAL:12345678901234567890123'])('refuses %o as a pyramid', (pyramid_id) => {
    expect(() => { trade({ pyramid_id, leg_index: 1 }) }).toThrow(refusedBy('pyramid_id_is_a_deal_ticket'))
  })

  it.each([[0], [-1], [100], [1.5]])('refuses %o as a leg number', (leg_index) => {
    expect(() => { trade({ pyramid_id: 'DEAL:342040905', leg_index }) }).toThrow(refusedBy('leg_index_is_a_leg'))
  })

  it('refuses a pyramid on a kind that holds no trade', () => {
    const note = makeCard(createAccount(temp.db, makeAccount()).id, { kind: 'NOTE' })
    expect(() => { insert(temp.db, 'cards', { ...note, pyramid_id: 'DEAL:342040905', leg_index: 1 }) }).toThrow(refusedBy('pyramid_only_on_a_trade'))
  })

  it('is refused by the card schema for the same rows, as sentences', () => {
    const base = makeTradeCard(testId('account'))
    const ok = (values: object) => CardSchema.safeParse({ ...base, ...values }).success
    expect(ok({ pyramid_id: 'DEAL:342040905', leg_index: 2 })).toBe(true)
    expect(ok({ pyramid_id: 'DEAL:342040905', leg_index: null })).toBe(false)
    expect(ok({ pyramid_id: null, leg_index: 2 })).toBe(false)
    expect(ok({ pyramid_id: 'POSITION:1', leg_index: 1 })).toBe(false)
    expect(CardSchema.safeParse({ ...makeCard(testId('account'), { kind: 'NOTE' }), pyramid_id: 'DEAL:342040905', leg_index: 1 }).success).toBe(false)
  })

  /** His correction: unlike the ticket and the costs beside them, these two are in the UPDATE. */
  it('is his to correct after the sync wrote it: an update changes both, and can take the trade out of its pyramid', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:342040950', pyramid_id: 'DEAL:342040905', leg_index: 2 }), { by: 'owner' })
    updateCard(temp.db, card.id, { pyramid_id: 'DEAL:342040950', leg_index: 1 }, INSTANT, { by: 'owner' })
    expect(getCard(temp.db, card.id)).toMatchObject({ pyramid_id: 'DEAL:342040950', leg_index: 1, mt5_ticket: 'DEAL:342040950' })
    updateCard(temp.db, card.id, { pyramid_id: null, leg_index: null }, INSTANT, { by: 'owner' })
    expect(getCard(temp.db, card.id)).toMatchObject({ pyramid_id: null, leg_index: null })
  })

  it('is one of the columns cards has gained since 0017, for the tests that stand at an older journal', () => {
    expect(CARD_COLUMNS_SINCE_0017).toEqual(expect.arrayContaining(['pyramid_id', 'leg_index']))
  })
})

describe('pyramid_legs and profit_lock_days at the table', () => {
  const LEG = {
    position_id: 386_788_801, broker_day: '2026-10-12', pyramid_id: 'DEAL:342040905', leg_index: 1, room_before_minor: 200_000,
    allowed_risk_minor: 100_000, risk_minor: 100_000, broker_time: '2026-10-12T11:46:38', occurred_at: '2026-10-12T12:16:38+03:30',
  }
  const DAY = {
    broker_day: '2026-10-12', trigger_day_pnl_minor: 200_500, peak_day_pnl_minor: 260_000, peak_broker_time: '2026-10-12T13:10:00',
    last_day_pnl_minor: 240_000, last_broker_time: '2026-10-12T13:20:00',
  }
  const leg = (values: Record<string, unknown> = {}): void => {
    insert(temp.db, 'pyramid_legs', { account_id: createAccount(temp.db, makeAccount()).id, ...LEG, ...values })
  }
  const day = (values: Record<string, unknown> = {}): void => {
    insert(temp.db, 'profit_lock_days', { account_id: createAccount(temp.db, makeAccount()).id, ...DAY, ...values })
  }

  it('take a leg and a lock day as the guard writes them — a room below zero and an unknown allowed risk included', () => {
    expect(() => { leg() }).not.toThrow()
    expect(() => { leg({ room_before_minor: -5_000, allowed_risk_minor: null }) }).not.toThrow()
    expect(() => { day() }).not.toThrow()
    expect(() => { day({ trigger_day_pnl_minor: 260_000, last_day_pnl_minor: 260_000 }) }).not.toThrow()
  })

  it.each([
    ['leg_position_is_a_position_number', { position_id: 0 }],
    ['leg_broker_day_is_a_day', { broker_day: '12-10-2026' }],
    ['leg_pyramid_id_is_a_deal_ticket', { pyramid_id: 'POSITION:386788801' }],
    ['leg_row_index_is_a_leg', { leg_index: 0 }],
    ['leg_room_is_an_integer', { room_before_minor: 2_000.5 }],
    ['leg_allowed_risk_is_not_negative', { allowed_risk_minor: -1 }],
    ['leg_allowed_risk_is_not_negative', { allowed_risk_minor: 10.5 }],
    ['leg_risk_is_not_negative', { risk_minor: -1 }],
    ['leg_risk_is_not_negative', { risk_minor: 496.5 }],
    ['leg_broker_time_has_no_offset', { broker_time: '2026-10-12T11:46:38+03:00' }],
    ['leg_occurred_at_is_an_instant', { occurred_at: '2026-10-12T12:16:38' }],
  ])('refuses a leg by %s', (constraint, values) => {
    expect(() => { leg(values) }).toThrow(refusedBy(constraint))
  })

  it.each([
    ['lock_broker_day_is_a_day', { broker_day: 'today' }],
    ['lock_trigger_pnl_is_an_integer', { trigger_day_pnl_minor: 2_005.5 }],
    ['lock_peak_is_not_below_the_trigger', { peak_day_pnl_minor: 200_499, last_day_pnl_minor: 100 }],
    ['lock_peak_is_not_below_the_trigger', { peak_day_pnl_minor: 260_000.5 }],
    ['lock_last_is_not_above_the_peak', { last_day_pnl_minor: 260_001 }],
    ['lock_peak_time_has_no_offset', { peak_broker_time: '2026-10-12T13:10:00Z' }],
    ['lock_last_time_has_no_offset', { last_broker_time: '13:20' }],
  ])('refuses a lock day by %s', (constraint, values) => {
    expect(() => { day(values) }).toThrow(refusedBy(constraint))
  })

  it('hold one leg per position of an account, one lock day per broker day, and neither without its account', () => {
    const account = createAccount(temp.db, makeAccount())
    insert(temp.db, 'pyramid_legs', { account_id: account.id, ...LEG })
    insert(temp.db, 'profit_lock_days', { account_id: account.id, ...DAY })
    expect(() => { insert(temp.db, 'pyramid_legs', { account_id: account.id, ...LEG, leg_index: 2 }) }).toThrow(/UNIQUE constraint failed: pyramid_legs/)
    expect(() => { insert(temp.db, 'profit_lock_days', { account_id: account.id, ...DAY }) }).toThrow(/UNIQUE constraint failed: profit_lock_days/)
    expect(() => { insert(temp.db, 'pyramid_legs', { account_id: testId('ghost'), ...LEG }) }).toThrow(/FOREIGN KEY/)
    expect(() => { insert(temp.db, 'profit_lock_days', { account_id: testId('ghost'), ...DAY }) }).toThrow(/FOREIGN KEY/)

    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(temp.db.prepare('SELECT COUNT(*) AS rows FROM pyramid_legs').get()).toEqual({ rows: 0 })
    expect(temp.db.prepare('SELECT COUNT(*) AS rows FROM profit_lock_days').get()).toEqual({ rows: 0 })
  })
})
