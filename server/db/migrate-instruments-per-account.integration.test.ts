import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ConfirmationHistorySchema } from '../../shared/schemas/instrument-history.ts'
import { InstrumentSchema, type Instrument } from '../../shared/schemas/instrument.ts'
import { createApp } from '../http/app.ts'
import { createAccount } from '../repository/accounts.ts'
import { CardSchema } from '../../shared/schemas/card.ts'
import { rowOfCard } from '../repository/card-columns.ts'
import { createCard } from '../repository/cards.ts'
import { cardBefore0028 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard, makeImage, makeResultCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { NO_EVIDENCE, NO_FRAME, NO_READING, withoutColumns } from '../test-support/instrument-row.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0027 against a journal that already holds two brokers' worth of cards** (INSTR-1, D-481 …).
 *
 * 0027 gives every definition an owner. What must hold, and is held here on a journal built at 0026 and then migrated:
 *
 * - **Nothing a card says, and nothing it is priced by, moves.** Cards store no scale (D-003, D-088): each is read
 *   through its instrument at the moment it is shown. So "byte for byte" is two strings — every card's raw row, and
 *   the four figures that price it — captured before through the global row and after through `(account_id, symbol)`.
 * - **The carry-over rule, exactly**: every old row, with its evidence, to each account holding a card that names a
 *   symbol (a deleted card counts); nothing to an account that holds none.
 * - The rebuild of `cards` dropped no CHECK, no index and no foreign key, and every rule 0027 names refuses by name.
 *
 * No session migrates `data/` (rule 19): he does, with the commands the session hands over. This is that claim.
 *
 * Red-proofs, each run against this file alone with `apply0027` temporarily applying a MUTATED scratch copy of 0027
 * (the migration itself was never edited): the carry-over's `WHERE EXISTS` dropped, and its `c.symbol IS NOT NULL`
 * dropped (the notes-only account gained two rows); `i.value_per_unit_minor` copied as a literal 1000 (the pricing
 * string differed); `excursion_timeframe` copied as NULL (the raw-row string differed); `i.confirmed_login` copied as
 * NULL; `idx_cards_settles` not recreated; one CHECK deleted from `cards_new`; `ON DELETE CASCADE` left off
 * `history_is_about_a_definition`; the history id not prefixed; `max_lot_is_not_below_the_minimum` made `CHECK (1)`.
 */
const MIGRATION = '0027_instruments_per_account.sql'
const ALL = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
const BEFORE = ALL.filter((file) => file < MIGRATION)
const NOW = new Date('2026-10-12T12:00:00+03:30')

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const insert = (db: Db, table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
/** A query's whole answer as one string: equality on it is equality of every value, column name and column order. */
const dump = (db: Db, sql: string, ...params: unknown[]): string => JSON.stringify(db.prepare(sql).all(...params))

// ## The journal at 0026
//
// Two Alpari-shaped accounts with everything a card can carry, and five more that each hold one case of the rule.

const ALPARI_1 = makeAccount({ name: 'Alpari demo 1 (closed)', broker: 'Alpari', mt5_account_number: 53_080_421 })
const ALPARI_2 = makeAccount({ name: 'Alpari demo 2', broker: 'Alpari', mt5_account_number: 53_196_379 })
const NOTES_ONLY = makeAccount({ name: 'never priced a card' })
const US30_ONLY = makeAccount({ name: 'US30 only' })
const PLAN_AND_TRADE = makeAccount({ name: 'a plan and a trade' })
const DELETED_ONLY = makeAccount({ name: 'only a deleted trade' })
const EMPTY = makeAccount({ name: 'no card at all' })
const ACCOUNTS = [ALPARI_1, ALPARI_2, NOTES_ONLY, US30_ONLY, PLAN_AND_TRADE, DELETED_ONLY, EMPTY]
/** Who holds at least one card naming a symbol — written out, not computed: it is the rule under test. */
const CARRIED_TO = [ALPARI_1, ALPARI_2, US30_ONLY, PLAN_AND_TRADE, DELETED_ONLY]
const GIVEN_NOTHING = [NOTES_ONLY, EMPTY]

const DAY = '2026-10-06'
/** The source 0029 seeds as `Claude` — what a card that held the label `Claude` names once the journal is brought up to date. */
const CLAUDE = 'a15c0000-0000-4000-8000-000000000001'
const on = { day: DAY, occurred_at: '2026-10-06T12:05:33+03:30' }
const REVIEW = { setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 3: 'NO' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'] } as const
const US30_POSITION = { ...POSITION, symbol: 'US30', entry_price_scaled: 515_509, stop_price_scaled: 515_000, target_price_scaled: 516_412, volume_lots_hundredths: 1 }

/**
 * One Alpari-shaped account's cards: a plan, the trade recorded from it — long gold from 4146.74, with the stop a
 * recorder saw, what it started and closed with, how far it went, and how it was taken — the result that closed it at
 * its target one point better (4152.00 against 4151.99), a trade he deleted, and a note an AI wrote.
 */
function alpariCards(accountId: string, ticket: number) {
  const plan = makeCard(accountId, { ...on, kind: 'PLAN', timeframe: 'M15', ...POSITION, entry_price_scaled: 414_674, stop_price_scaled: 414_149, target_price_scaled: 415_199, mt5_ticket: `ORDER:${String(ticket)}`, plan_source: 'PENDING_ORDER' })
  const trade = makeTradeCard(accountId, {
    ...on, from_plan_card_id: plan.id, entry_price_scaled: 414_674, stop_price_scaled: 414_149, target_price_scaled: 415_199, volume_lots_hundredths: 1,
    mt5_ticket: `DEAL:${String(ticket + 1)}`, commission_minor: -7, swap_minor: 0, mt5_broker_time: '2026-10-06T11:35:33',
    stop_source: 'RECORDER', stop_set_broker_time: '2026-10-06T11:38:54', startup_stop_scaled: 414_149, startup_target_scaled: 415_199,
    close_stop_scaled: 414_149, close_target_scaled: 415_199, mt5_position_ticket: `POSITION:${String(ticket)}`,
    mfe_price_scaled: 415_230, mae_price_scaled: 414_410, avg_exit_price_scaled: 415_200, excursion_timeframe: 'M1',
    ...REVIEW, checklist_answers: { ...REVIEW.checklist_answers }, mistake_tags: [...REVIEW.mistake_tags],
  })
  const result = makeResultCard(accountId, {
    ...on, occurred_at: '2026-10-06T12:12:25+03:30', profit_minor: 512, loss_minor: 0, settles_card_id: trade.id, mt5_ticket: `DEAL:${String(ticket + 2)}`,
    commission_minor: -7, swap_minor: 0, mt5_broker_time: '2026-10-06T11:42:25', exit_price_scaled: 415_200, exit_price_scale: 100, exit_reason: 'TARGET',
  })
  const deleted = makeTradeCard(accountId, { ...on, body: 'Taken by mistake.', deleted_at: '2026-10-07T09:00:00+03:30' })
  const note = makeCard(accountId, { ...on, kind: 'NOTE', timeframe: null, body: 'تمرکز پایین بود.', author: 'AI', author_source_id: CLAUDE, copied_from_account: 'Alpari demo', copied_from_day: '2026-10-05' })
  return { plan, trade, result, deleted, note }
}

const first = alpariCards(ALPARI_1.id, 385_735_537)
const second = alpariCards(ALPARI_2.id, 386_788_801)
const CARDS = [
  ...Object.values(first),
  ...Object.values(second),
  makeCard(NOTES_ONLY.id, { ...on, kind: 'NOTE', timeframe: null, body: 'No trade today.' }),
  makeCard(NOTES_ONLY.id, { ...on, kind: 'ANALYSIS', body: 'Gold ranging under the Asia high.' }),
  makeTradeCard(US30_ONLY.id, { ...on, ...US30_POSITION }),
  makeCard(PLAN_AND_TRADE.id, { ...on, kind: 'PLAN', timeframe: 'H1', ...POSITION }),
  makeTradeCard(PLAN_AND_TRADE.id, { ...on, ...US30_POSITION }),
  makeTradeCard(DELETED_ONLY.id, { ...on, deleted_at: '2026-10-07T09:00:00+03:30' }),
]
const IMAGES = [makeImage(first.plan.id), makeImage(first.trade.id), makeImage(first.trade.id, { sort_index: 1 }), makeImage(second.result.id)]

/** His fill, position 385735537 on login 53196379 (D-270): what made XAUUSD's row MANUAL on his journal. */
const FILL = {
  fill_login: 53_196_379, fill_ticket: 'POSITION:385735537', fill_open_price_scaled: 414_674, fill_close_price_scaled: 415_200,
  fill_volume_lots_hundredths: 1, fill_profit_minor: 526,
}
const FILLED_AT = '2026-10-06T14:45:00+03:30'
const CONFIRMED_AT = '2026-10-08T09:00:00+03:30'

/** The two global rows as 0002 and 0013 seeded them, each given evidence the way the app would have: a fill, and a terminal. */
function giveTheOldRowsEvidence(db: Db): void {
  db.prepare(
    `UPDATE instruments SET value_source = 'MANUAL', updated_at = @at, fill_login = @fill_login, fill_ticket = @fill_ticket,
            fill_open_price_scaled = @fill_open_price_scaled, fill_close_price_scaled = @fill_close_price_scaled,
            fill_volume_lots_hundredths = @fill_volume_lots_hundredths, fill_profit_minor = @fill_profit_minor
      WHERE symbol = 'XAUUSD'`,
  ).run({ ...FILL, at: FILLED_AT })
  db.prepare(`UPDATE instruments SET value_source = 'MT5', confirmed_login = 53196379, updated_at = ? WHERE symbol = 'US30'`).run(CONFIRMED_AT)
}

/** A confirmation a fill replaced on each symbol (D-307), as 0015's table held it: no account, one row a symbol. */
const OLD_HISTORY = [
  { id: 'c0ffee00-0000-4000-8000-000000000001', symbol: 'XAUUSD', confirmed_login: 53_080_421, confirmed_at: '2026-10-06T10:00:00+03:30', replaced_at: FILLED_AT, replaced_by_fill_ticket: 'POSITION:385735537' },
  { id: 'c0ffee00-0000-4000-8000-000000000002', symbol: 'US30', confirmed_login: 53_080_421, confirmed_at: '2026-10-07T10:00:00+03:30', replaced_at: '2026-10-07T11:00:00+03:30', replaced_by_fill_ticket: 'DEAL:342046468' },
]

/** A definition as 0027 wrote it: his risk frame (0094) came later, and a journal at 0027 has no column for it. */
type At0027 = Omit<Instrument, keyof typeof NO_FRAME>

/** What 0027 must give one account: both old rows, figure for figure and with their evidence, and no reading. By hand. */
function carriedTo(accountId: string): At0027[] {
  return [
    {
      account_id: accountId, symbol: 'US30', price_scale: 10, value_per_unit_minor: 100, lot_step: 1, min_lot: 1, value_source: 'MT5',
      ...NO_EVIDENCE, confirmed_login: 53_196_379, ...NO_READING, created_at: '2026-10-08T00:00:00+03:30', updated_at: CONFIRMED_AT,
    },
    {
      account_id: accountId, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, value_source: 'MANUAL',
      ...NO_EVIDENCE, ...FILL, ...NO_READING, created_at: '2026-09-12T00:00:00+03:30', updated_at: FILLED_AT,
    },
  ]
}
const byOwner = <Row extends { account_id: string; symbol: string }>(rows: Row[]): Row[] =>
  [...rows].sort((a, b) => `${a.account_id} ${a.symbol}`.localeCompare(`${b.account_id} ${b.symbol}`))

const PRICED_BEFORE = `SELECT c.id, i.price_scale, i.value_per_unit_minor, i.lot_step, i.min_lot
                         FROM cards c LEFT JOIN instruments i ON i.symbol = c.symbol ORDER BY c.id`
const PRICED_AFTER = `SELECT c.id, i.price_scale, i.value_per_unit_minor, i.lot_step, i.min_lot
                        FROM cards c LEFT JOIN instruments i ON i.account_id = c.account_id AND i.symbol = c.symbol ORDER BY c.id`
const CARDS_RAW = 'SELECT * FROM cards ORDER BY id'
const IMAGES_RAW = 'SELECT * FROM card_images ORDER BY id'
const ddlOf = (db: Db, table: string): string => (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) as { sql: string }).sql
const indexesOf = (db: Db, table: string): { name: string; sql: string }[] =>
  db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND name NOT LIKE 'sqlite_%' ORDER BY name").all(table) as { name: string; sql: string }[]

/** Every `CHECK ( … )` of a table's DDL, comments and spacing removed — so two DDLs can be compared rule for rule. */
function checksOf(ddl: string): string[] {
  const code = ddl.replaceAll(/--[^\n]*/g, '')
  const found: string[] = []
  for (const match of code.matchAll(/CHECK\s*\(/g)) {
    let depth = 0
    let end = match.index + match[0].length - 1
    for (; end < code.length; end += 1) {
      if (code[end] === '(') depth += 1
      if (code[end] === ')') depth -= 1
      if (depth === 0) break
    }
    found.push(code.slice(match.index, end + 1).replaceAll(/\s+/g, ''))
  }
  return found.sort()
}
const constraintNamesOf = (ddl: string): string[] => [...ddl.replaceAll(/--[^\n]*/g, '').matchAll(/CONSTRAINT\s+(\w+)/g)].map((match) => match[1] ?? '').sort()

let temp: TempDb
let scratch: string
let journal: Db
/** What the journal said at 0026, read before 0027 ran. */
let before: { cards: string; images: string; priced: string; cardsDdl: string; cardIndexes: { name: string; sql: string }[]; cardColumns: string }

/**
 * The cards go in as rows of the table as it was — `createCard` names every column there is today, and this journal
 * stops at 0026 (UX-5: 0028 added one; SET-1: 0029 replaced `author_label`, which a card naming Claude held then as
 * the word). Through the schema and `rowOfCard` first, so each row is one the app wrote.
 */
function seed(db: Db): void {
  for (const account of ACCOUNTS) createAccount(db, account)
  for (const card of CARDS) insert(db, 'cards', cardBefore0028(rowOfCard(CardSchema.parse(card)), card.author_source_id === null ? null : 'Claude'))
  for (const image of IMAGES) insert(db, 'card_images', image)
}

beforeEach(() => {
  temp = makeTempDb('none')
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0027-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0026.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  giveTheOldRowsEvidence(journal)
  for (const row of OLD_HISTORY) insert(journal, 'instrument_confirmation_history', row)
  seed(journal)
  before = {
    cards: dump(journal, CARDS_RAW), images: dump(journal, IMAGES_RAW), priced: dump(journal, PRICED_BEFORE),
    cardsDdl: ddlOf(journal, 'cards'), cardIndexes: indexesOf(journal, 'cards'), cardColumns: dump(journal, 'PRAGMA table_info(cards)'),
  }
})
afterEach(() => {
  journal.close()
  fs.rmSync(scratch, { recursive: true, force: true })
  temp.cleanup()
})

/**
 * One account's definitions as the journal holds them at 0027, by its own columns: today's repository reads 0094's too, which
 * a journal at 0027 does not have (a case that needs the repository runs `applyTheRest` first).
 */
const definedAt0027 = (accountId: string): At0027[] => journal.prepare('SELECT * FROM instruments WHERE account_id = ? ORDER BY symbol').all(accountId) as At0027[]
function apply0027(): void {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

/** Every migration after 0027, for the cases that then read or write the journal through today's code. */
function applyTheRest(): void {
  const rest = ALL.filter((file) => file > MIGRATION)
  for (const file of rest) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  expect(migrateDeliberately(journal, scratch)).toEqual(rest)
}

describe('0027 on a journal that already exists', () => {
  /** **Reworded in UX-5**: it asserted 0027 was the LAST migration, which stopped being so when 0028 was added. */
  it('is the one after 0026, and the one 0028 follows', () => {
    expect(BEFORE.at(-1)).toBe('0026_trade_excursion.sql')
    expect(ALL[BEFORE.length]).toBe(MIGRATION)
    expect(ALL[BEFORE.length + 1]).toBe('0028_result_closed_volume.sql')
  })

  /** (a) The whole point. Two strings before, the same two after — and neither is a string of nothing. */
  it('leaves every card’s raw row, and the four figures that price it, byte for byte as they were', () => {
    apply0027()

    expect(dump(journal, CARDS_RAW)).toBe(before.cards)
    expect(dump(journal, PRICED_AFTER)).toBe(before.priced)
    expect(dump(journal, IMAGES_RAW)).toBe(before.images)

    // Not vacuous: every card is in both strings, the priced ones with real figures and the unpriced with nulls.
    const priced = JSON.parse(before.priced) as { id: string; price_scale: number | null; value_per_unit_minor: number | null; lot_step: number | null; min_lot: number | null }[]
    expect(priced).toHaveLength(CARDS.length)
    const figuresOf = (id: string) => priced.find((row) => row.id === id)
    expect(figuresOf(first.trade.id)).toEqual({ id: first.trade.id, price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 })
    expect(figuresOf(first.deleted.id)).toEqual({ id: first.deleted.id, price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 })
    expect(figuresOf(CARDS[12]?.id ?? '')).toEqual({ id: CARDS[12]?.id, price_scale: 10, value_per_unit_minor: 100, lot_step: 1, min_lot: 1 })
    expect(figuresOf(first.note.id)).toEqual({ id: first.note.id, price_scale: null, value_per_unit_minor: null, lot_step: null, min_lot: null })
    expect(priced.filter((row) => row.price_scale !== null)).toHaveLength(CARDS.filter((card) => card.symbol !== null).length)
    expect((JSON.parse(before.cards) as unknown[]).length).toBe(CARDS.length)
    expect((JSON.parse(before.images) as unknown[]).length).toBe(IMAGES.length)
  })

  /**
   * (a) again, through the app. The code at this commit cannot serve a journal at 0026, so "before" is a SECOND
   * journal that was never migrated from anything: every migration run on an empty file, then the same accounts, the
   * definitions the rule says each should hold — written by hand in `carriedTo` — and the same cards and images. If
   * 0027 carried a figure wrongly, or to the wrong account, the two would serve different text.
   */
  it('serves every day, month and definition exactly as a journal born at 0027 with the same rows does', async () => {
    apply0027()
    applyTheRest() // the app at this commit reads a journal at the newest migration; so does the one born beside it
    const born = makeTempDb('none')
    try {
      for (const account of ACCOUNTS) createAccount(born.db, account)
      for (const account of CARRIED_TO) for (const row of carriedTo(account.id)) insert(born.db, 'instruments', row)
      for (const card of CARDS) createCard(born.db, card, { by: 'owner' })
      for (const image of IMAGES) insert(born.db, 'card_images', image)

      const migrated = createApp({ db: journal, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW })
      const straight = createApp({ db: born.db, mediaRoot: born.mediaRoot, dataRoot: born.dataRoot, backupsRoot: born.backupsRoot, now: () => NOW })
      const paths = ACCOUNTS.flatMap((account) => [`/api/accounts/${account.id}/days/${DAY}`, `/api/accounts/${account.id}/months/2026-10`, `/api/accounts/${account.id}/instruments`])
      for (const route of paths) {
        const [served, expected] = [await migrated.request(route), await straight.request(route)]
        expect([route, served.status]).toEqual([route, 200])
        expect(await served.text(), route).toBe(await expected.text())
      }

      // Not vacuous, and not two wrongs agreeing: the first account's day, read by hand. The result closed at 4152.00
      // against a target of 4151.99 on a long — one point better, which only an account-owned scale of 100 can say.
      const day = (await (await migrated.request(`/api/accounts/${ALPARI_1.id}/days/${DAY}`)).json()) as { cards: { id: string }[]; exit_slippage: Record<string, unknown>; balance_minor: number }
      expect(day.cards.map((card) => card.id).sort()).toEqual([first.plan.id, first.trade.id, first.result.id, first.note.id].sort())
      expect(day.exit_slippage).toEqual({ [first.result.id]: { against: 'TARGET', scaled: 1 } })
      // 10,000.00 + 5.12 (the result's net) − 0.07 (the trade's own commission) = 10,005.05.
      expect(day.balance_minor).toBe(1_000_505)
      expect(dump(journal, CARDS_RAW)).toBe(dump(born.db, CARDS_RAW))
    } finally {
      born.cleanup()
    }
  })

  /** (b) Who is given a definition, who is given none, and what a given one holds. */
  it('copies both old rows, with their evidence and no reading, to each account holding a priced card — and to no other', () => {
    apply0027()

    const rows = journal.prepare('SELECT * FROM instruments ORDER BY account_id, symbol').all() as At0027[]
    expect(rows).toEqual(byOwner(CARRIED_TO.flatMap((account) => carriedTo(account.id))))
    for (const account of GIVEN_NOTHING) expect(definedAt0027(account.id)).toEqual([])
    // A deleted card counts (it is restored whole, D-218) and one symbol is enough for both rows: the old table
    // priced every symbol for every account, so an account that only ever traded US30 could plan gold yesterday too.
    expect(definedAt0027(DELETED_ONLY.id).map((row) => row.symbol)).toEqual(['US30', 'XAUUSD'])
    expect(definedAt0027(US30_ONLY.id).map((row) => row.symbol)).toEqual(['US30', 'XAUUSD'])

    // The six columns 0027 added are NULL on every carried row, each by name; and the schema reads every row.
    for (const column of Object.keys(NO_READING)) expect(journal.prepare(`SELECT COUNT(*) AS filled FROM instruments WHERE ${column} IS NOT NULL`).get()).toEqual({ filled: 0 })
    // …and reads it as an older backup's row: with no frame (0094's columns are not there yet).
    expect(rows.map((row) => InstrumentSchema.parse(row))).toEqual(rows.map((row) => ({ ...row, ...NO_FRAME })))
    // The evidence says whose it was, which on four of the five accounts is another account's login. It is kept as it stands.
    expect(definedAt0027(ALPARI_1.id).map((row) => [row.symbol, row.value_source, row.confirmed_login, row.fill_login])).toEqual([
      ['US30', 'MT5', 53_196_379, null],
      ['XAUUSD', 'MANUAL', null, 53_196_379],
    ])
  })

  /** (c) A kept confirmation goes with each copy of the definition it is about, under an id of its own. */
  it('copies each kept confirmation to every account its definition went to, the old id behind the account’s', () => {
    apply0027()

    const rows = journal.prepare('SELECT * FROM instrument_confirmation_history ORDER BY id').all()
    const expected = CARRIED_TO.flatMap((account) => OLD_HISTORY.map((old) => ({ ...old, id: `${account.id}:${old.id}`, account_id: account.id })))
    expect(rows).toEqual([...expected].sort((a, b) => (a.id < b.id ? -1 : 1)))
    expect(rows).toHaveLength(CARRIED_TO.length * OLD_HISTORY.length)
    expect(rows.map((row) => ConfirmationHistorySchema.parse(row))).toEqual(rows)
    // Column order, as the table declares it — `SELECT *` on a rebuilt table is how a swapped pair would show.
    expect(Object.keys(rows[0] as object)).toEqual(['id', 'account_id', 'symbol', 'confirmed_login', 'confirmed_at', 'replaced_at', 'replaced_by_fill_ticket'])
  })

  /** (d) The rebuild of `cards`: nothing violated, and nothing a `DROP TABLE` takes silently left behind. */
  it('leaves no violation, and rebuilds cards with every column, CHECK, index and reference it had — plus one of each new', () => {
    apply0027()

    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
    expect(journal.pragma('foreign_keys', { simple: true })).toBe(1)

    // Columns: name, type, NOT NULL, default and primary key of all 54, in order.
    expect(dump(journal, 'PRAGMA table_info(cards)')).toBe(before.cardColumns)
    expect((JSON.parse(before.cardColumns) as unknown[]).length).toBe(54)

    // CHECKs: every one 0026's table had, text for text, and no other. Names: the same, plus the new reference's.
    const after = ddlOf(journal, 'cards')
    expect(checksOf(after)).toEqual(checksOf(before.cardsDdl))
    // Not vacuous: 73 is every CHECK `sqlite_master` holds for `cards` at 0026 — fixed, since migrations are append-only.
    expect(checksOf(after)).toHaveLength(73)
    expect(constraintNamesOf(after)).toEqual([...constraintNamesOf(before.cardsDdl), 'symbol_is_defined_on_its_account'].sort())

    // Indexes: the four it had, each with the SQL it had, and the child side of the new reference.
    const indexes = indexesOf(journal, 'cards')
    expect(indexes.map((index) => index.name)).toEqual(['idx_cards_account_day', 'idx_cards_definition', 'idx_cards_from_plan', 'idx_cards_settles', 'idx_cards_ticket'])
    expect(before.cardIndexes.map((index) => index.name)).toEqual(['idx_cards_account_day', 'idx_cards_from_plan', 'idx_cards_settles', 'idx_cards_ticket'])
    const squeezed = (sql: string): string => sql.replaceAll(/\s+/g, ' ')
    for (const old of before.cardIndexes) expect(squeezed(indexes.find((index) => index.name === old.name)?.sql ?? '')).toBe(squeezed(old.sql))
    expect(squeezed(indexes.find((index) => index.name === 'idx_cards_definition')?.sql ?? '')).toBe('CREATE INDEX idx_cards_definition ON cards(account_id, symbol) WHERE symbol IS NOT NULL')
    expect(indexesOf(journal, 'instrument_confirmation_history').map((index) => index.name)).toEqual(['idx_confirmation_history_definition'])

    // References: the three `cards` had, and the composite one — two columns of ONE key, to `instruments`.
    const keys = (table: string) =>
      (journal.pragma(`foreign_key_list(${table})`) as { id: number; seq: number; table: string; from: string; to: string; on_delete: string }[])
        .map((key) => `${key.table}: ${key.from} -> ${key.to} [${String(key.seq)}] ${key.on_delete}`)
        .sort()
    expect(keys('cards')).toEqual([
      'accounts: account_id -> id [0] CASCADE',
      'cards: from_plan_card_id -> id [0] SET NULL',
      'cards: settles_card_id -> id [0] SET NULL',
      'instruments: account_id -> account_id [0] NO ACTION',
      'instruments: symbol -> symbol [1] NO ACTION',
    ])
    const composite = (journal.pragma('foreign_key_list(cards)') as { id: number; table: string }[]).filter((key) => key.table === 'instruments')
    expect(new Set(composite.map((key) => key.id)).size).toBe(1)
    expect(keys('instruments')).toEqual(['accounts: account_id -> id [0] CASCADE'])
    expect(keys('instrument_confirmation_history')).toEqual(['instruments: account_id -> account_id [0] CASCADE', 'instruments: symbol -> symbol [1] CASCADE'])
    expect(dump(journal, 'PRAGMA table_info(instruments)')).toContain('"name":"account_id"')
    expect((journal.pragma('table_info(instruments)') as { name: string; pk: number }[]).filter((column) => column.pk > 0).map((column) => [column.name, column.pk])).toEqual([['account_id', 1], ['symbol', 2]])
  })

  /** (f) What the two references then do. */
  it('refuses a card naming a symbol on an account that was given no definition, and takes one with none', () => {
    apply0027()
    applyTheRest()

    expect(() => createCard(journal, makeTradeCard(NOTES_ONLY.id, on), { by: 'owner' })).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => { insert(journal, 'cards', { ...makeCard(EMPTY.id, { ...on, kind: 'PLAN' }), symbol: 'XAUUSD' }) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => createCard(journal, makeCard(NOTES_ONLY.id, { ...on, kind: 'NOTE', timeframe: null }), { by: 'owner' })).not.toThrow()
    // …while an account the rows were carried to prices a new card exactly as it did yesterday.
    expect(() => createCard(journal, makeTradeCard(ALPARI_2.id, on), { by: 'owner' })).not.toThrow()
    // And a symbol defined only on ANOTHER account is not this account's to name.
    insert(journal, 'instruments', { ...carriedTo(NOTES_ONLY.id)[1], symbol: 'EURUSD' })
    expect(() => createCard(journal, makeTradeCard(ALPARI_2.id, { ...on, symbol: 'EURUSD' }), { by: 'owner' })).toThrow(/FOREIGN KEY constraint failed/)
  })

  it('removes an account’s definitions and their history with the account, and nobody else’s', () => {
    apply0027()
    const count = (table: string, id: string): number => (journal.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE account_id = ?`).get(id) as { n: number }).n
    expect([count('instruments', ALPARI_1.id), count('instrument_confirmation_history', ALPARI_1.id), count('cards', ALPARI_1.id)]).toEqual([2, 2, 5])
    const others = dump(journal, 'SELECT * FROM instruments WHERE account_id <> ? ORDER BY account_id, symbol', ALPARI_1.id)

    // The row's own delete, in SQL: the cascade is the table's, and it is what is held here. Today's `deleteAccount` also
    // counts the account's daily reviews — a table of 0031, which a journal standing at 0027 does not have yet.
    const images = (): number => (journal.prepare('SELECT COUNT(*) AS n FROM card_images i JOIN cards c ON c.id = i.card_id WHERE c.account_id = ?').get(ALPARI_1.id) as { n: number }).n
    expect(images()).toBe(3)
    expect(journal.prepare('DELETE FROM accounts WHERE id = ?').run(ALPARI_1.id).changes).toBe(1)
    expect(images()).toBe(0)

    expect([count('instruments', ALPARI_1.id), count('instrument_confirmation_history', ALPARI_1.id), count('cards', ALPARI_1.id)]).toEqual([0, 0, 0])
    expect(dump(journal, 'SELECT * FROM instruments WHERE account_id <> ? ORDER BY account_id, symbol', ALPARI_1.id)).toBe(others)
    expect(count('instrument_confirmation_history', ALPARI_2.id)).toBe(2)
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  /** A definition that still prices a card cannot be removed from under it: the reference has no cascade toward cards. */
  it('refuses to remove a definition a card is priced by', () => {
    apply0027()
    expect(() => journal.prepare("DELETE FROM instruments WHERE account_id = ? AND symbol = 'XAUUSD'").run(ALPARI_2.id)).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => journal.prepare("DELETE FROM instruments WHERE account_id = ? AND symbol = 'US30'").run(ALPARI_2.id)).not.toThrow()
  })

  /**
   * The runner's promise in 0027's header: a card left without its definition rolls the WHOLE file back. Such a card
   * cannot exist at 0026 through the app (its symbol references the table), so it is constructed with the key off.
   */
  it('rolls back whole, leaving the journal at 0026, when a card would be left naming a symbol nobody defines', () => {
    journal.pragma('foreign_keys = OFF')
    journal.prepare("UPDATE cards SET symbol = 'BTCUSD' WHERE id = ?").run(second.plan.id)
    journal.pragma('foreign_keys = ON')
    const cards = dump(journal, CARDS_RAW)
    const definitions = dump(journal, 'SELECT * FROM instruments ORDER BY symbol')

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(() => migrateDeliberately(journal, scratch)).toThrow(/0027_instruments_per_account\.sql would leave 1 foreign key violation\(s\) in cards — rolled back/)

    expect(dump(journal, CARDS_RAW)).toBe(cards)
    expect(dump(journal, 'SELECT * FROM instruments ORDER BY symbol')).toBe(definitions)
    expect((journal.pragma('table_info(instruments)') as { name: string }[]).map((column) => column.name)).not.toContain('account_id')
    expect(journal.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version = ?').get(MIGRATION)).toEqual({ n: 0 })
    expect(dump(journal, 'SELECT * FROM instrument_confirmation_history ORDER BY id')).toBe(JSON.stringify(OLD_HISTORY))
    expect(journal.pragma('foreign_keys', { simple: true })).toBe(1)
  })
})

/**
 * (e) **Every rule 0027 names, by its name, in raw SQL** — and `InstrumentSchema` agreeing about each row in both
 * directions: what the table refuses the schema refuses, and what the table takes the schema reads (D-087: a restore
 * and `defineInstrument` pass the schema first, so a row only one of them takes is a write that fails late or a row
 * that cannot be read back).
 *
 * The rows are synthetic: a broker shaped like the second one he met on 2026-10-12, quoting XAUUSD to three decimals.
 */
describe('what 0027 lets a definition hold', () => {
  const AT = '2026-10-12T10:00:00+03:30'
  const owner = NOTES_ONLY.id // given nothing by the migration, so each row below is the only one it holds

  /** No terminal was read: a carried row. */
  const CARRIED: At0027 = {
    account_id: owner, symbol: 'XAUUSD', price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, value_source: 'SEEDED',
    ...NO_EVIDENCE, ...NO_READING, created_at: AT, updated_at: AT,
  }
  /** The terminal's two derivations agreed: its own description vouches for the figure. */
  const READ: At0027 = {
    ...CARRIED, value_source: 'MT5', confirmed_login: 96_938, spec_server: 'FeneFX-Server', spec_login: 96_938,
    spec_contract_value_per_unit_minor: 10_000, spec_tick_value_per_unit_minor: 10_000, max_lot: 10_000, spec_read_at: AT,
  }
  /** They differed, and a closed deal settled it: 0.02 lot, 4187.692 → 4192.402, 9.42 — synthetic. */
  const PROVED: At0027 = {
    ...READ, value_source: 'MANUAL', confirmed_login: null, spec_tick_value_per_unit_minor: 1000,
    fill_login: 96_938, fill_ticket: 'POSITION:12497401', fill_open_price_scaled: 4_187_692, fill_close_price_scaled: 4_192_402,
    fill_volume_lots_hundredths: 2, fill_profit_minor: 942,
  }

  beforeEach(() => {
    apply0027()
  })

  /** Whether the table takes the row: null, or what it said. Nothing is left behind either way. */
  function tableSays(row: Record<string, unknown>): string | null {
    try {
      insert(journal, 'instruments', row)
      return null
    } catch (error: unknown) {
      return String(error)
    } finally {
      journal.prepare('DELETE FROM instruments WHERE account_id = ?').run(owner)
    }
  }

  it.each([
    ['a carried row, with no reading', CARRIED],
    ['a definition its terminal vouches for', READ],
    ['a definition a closed deal vouches for', PROVED],
    ['a server name of 64 characters', { ...READ, spec_server: 'x'.repeat(64) }],
    ['a largest volume equal to the smallest', { ...READ, min_lot: 10, max_lot: 10 }],
    ['a reading stamped in UTC', { ...READ, spec_read_at: '2026-10-12T06:30:00Z' }],
    ['a scale of 1', { ...CARRIED, price_scale: 1 }],
    ['a scale of eight decimals, the finest the table knows', { ...CARRIED, price_scale: 100_000_000 }],
  ])('takes %s, and the schema reads it', (_what, row) => {
    expect(tableSays(row)).toBeNull()
    expect(InstrumentSchema.safeParse(row).success).toBe(true)
  })

  it.each<[string, At0027, Record<string, unknown>, string]>([
    // 0010's rule, named by 0027.
    ['MT5 with no login', READ, { confirmed_login: null }, 'confirmed_login_iff_mt5'],
    ['a login of zero', READ, { confirmed_login: 0 }, 'confirmed_login_iff_mt5'],
    ['a login on a row no terminal confirmed', CARRIED, { confirmed_login: 96_938 }, 'confirmed_login_iff_mt5'],
    // 0011's twelve.
    ['MANUAL with no fill login', PROVED, { fill_login: null }, 'fill_login_iff_manual'],
    ['MANUAL with no fill ticket', PROVED, { fill_ticket: null }, 'fill_ticket_iff_manual'],
    ['MANUAL with no open price', PROVED, { fill_open_price_scaled: null }, 'fill_open_price_iff_manual'],
    ['MANUAL with no close price', PROVED, { fill_close_price_scaled: null }, 'fill_close_price_iff_manual'],
    ['MANUAL with no volume', PROVED, { fill_volume_lots_hundredths: null }, 'fill_volume_iff_manual'],
    ['MANUAL with no profit', PROVED, { fill_profit_minor: null }, 'fill_profit_iff_manual'],
    ['a fill login of zero', PROVED, { fill_login: 0 }, 'fill_login_is_an_account'],
    ['an ORDER ticket as the fill', PROVED, { fill_ticket: 'ORDER:12497401' }, 'fill_ticket_is_a_filled_namespace'],
    ['an open price of zero', PROVED, { fill_open_price_scaled: 0 }, 'fill_open_price_is_positive'],
    ['a negative close price', PROVED, { fill_close_price_scaled: -1 }, 'fill_close_price_is_positive'],
    ['a volume of zero', PROVED, { fill_volume_lots_hundredths: 0 }, 'fill_volume_is_positive'],
    ['a profit of zero', PROVED, { fill_profit_minor: 0 }, 'fill_profit_is_not_zero'],
    // 0027's own: the reading is all six or none, each following `spec_server` by name.
    ['a server with no name', READ, { spec_server: '' }, 'spec_server_is_named'],
    ['a server name of 65 characters', READ, { spec_server: 'x'.repeat(65) }, 'spec_server_is_named'],
    ['a reading with no login', READ, { spec_login: null }, 'spec_login_goes_with_its_server'],
    ['a login with no reading', CARRIED, { spec_login: 96_938 }, 'spec_login_goes_with_its_server'],
    ['a reading login of zero', READ, { spec_login: 0 }, 'spec_login_is_an_account'],
    ['a reading with no contract derivation', READ, { spec_contract_value_per_unit_minor: null }, 'spec_contract_value_goes_with_its_server'],
    ['a contract derivation with no reading', CARRIED, { spec_contract_value_per_unit_minor: 10_000 }, 'spec_contract_value_goes_with_its_server'],
    ['a contract derivation of zero', READ, { spec_contract_value_per_unit_minor: 0 }, 'spec_contract_value_is_positive'],
    ['a reading with no tick derivation', READ, { spec_tick_value_per_unit_minor: null }, 'spec_tick_value_goes_with_its_server'],
    ['a tick derivation with no reading', CARRIED, { spec_tick_value_per_unit_minor: 10_000 }, 'spec_tick_value_goes_with_its_server'],
    ['a negative tick derivation', READ, { spec_tick_value_per_unit_minor: -10_000 }, 'spec_tick_value_is_positive'],
    ['a reading with no largest volume', READ, { max_lot: null }, 'max_lot_goes_with_its_server'],
    ['a largest volume with no reading', CARRIED, { max_lot: 10_000 }, 'max_lot_goes_with_its_server'],
    ['a largest volume below the smallest', READ, { min_lot: 10, max_lot: 9 }, 'max_lot_is_not_below_the_minimum'],
    ['a reading with no instant', READ, { spec_read_at: null }, 'spec_read_at_goes_with_its_server'],
    ['an instant with no reading', CARRIED, { spec_read_at: AT }, 'spec_read_at_goes_with_its_server'],
    ['an instant with no offset', READ, { spec_read_at: '2026-10-12T10:00:00' }, 'spec_read_at_is_an_instant'],
    ['an instant that is not one', READ, { spec_read_at: 'this morning +03:30' }, 'spec_read_at_is_an_instant'],
    ['a reading nothing vouches for', READ, { value_source: 'SEEDED', confirmed_login: null }, 'a_read_definition_has_its_evidence'],
    ['a scale of 256', CARRIED, { price_scale: 256 }, 'price_scale_is_a_power_of_ten'],
    ['a scale of zero', CARRIED, { price_scale: 0 }, 'price_scale_is_a_power_of_ten'],
    ['a scale of nine decimals, finer than the table knows', CARRIED, { price_scale: 1_000_000_000 }, 'price_scale_is_a_power_of_ten'],
    ['a server name holding a NUL', READ, { spec_server: 'Fene\u0000FX' }, 'spec_server_is_named'],
  ])('refuses %s, by name, and the schema refuses it too', (what, base, bent, constraint) => {
    const row = { ...base, ...bent }
    expect(tableSays(row)).toMatch(refusedBy(constraint))
    expect(InstrumentSchema.safeParse(row).success, what).toBe(false)
  })

  /**
   * **Five rows the schema once read as valid while the table refused them by name** — found by this file and closed
   * in `InstrumentSchema` the same session. They stay as their own cases: each is a refusal that must arrive from the
   * schema, before `defineInstrument` or a restore starts writing, and not as a `SqliteError` from inside the write.
   */
  it.each([
    ['MT5 with no login', { ...READ, confirmed_login: null }],
    ['a login on a row no terminal confirmed', { ...CARRIED, confirmed_login: 96_938 }],
    ['a profit of zero', { ...PROVED, fill_profit_minor: 0 }],
    ['a scale of nine decimals, finer than the table knows', { ...CARRIED, price_scale: 1_000_000_000 }],
    ['a server name holding a NUL', { ...READ, spec_server: 'Fene\u0000FX' }],
  ])('the schema refuses %s, as the table does', (_what, row) => {
    expect(InstrumentSchema.safeParse(row).success).toBe(false)
  })

  /** The four the table has never named: each is a divisor or a multiplier, or the list of sources. */
  it.each([
    ['a multiplier of zero', { value_per_unit_minor: 0 }],
    ['a lot step of zero', { lot_step: 0 }],
    ['a smallest lot of zero', { min_lot: 0 }],
    ['a fourth source', { value_source: 'GUESSED' }],
  ])('refuses %s, and the schema refuses it too', (_what, bent) => {
    const row = { ...CARRIED, ...bent }
    expect(tableSays(row)).toMatch(/CHECK constraint failed/)
    expect(InstrumentSchema.safeParse(row).success).toBe(false)
  })

  it('refuses a second definition of one symbol on one account, and takes the same symbol on another', () => {
    insert(journal, 'instruments', READ)
    expect(() => { insert(journal, 'instruments', { ...READ, price_scale: 100 }) }).toThrow(/UNIQUE constraint failed: instruments.account_id, instruments.symbol/)
    expect(() => { insert(journal, 'instruments', { ...READ, account_id: EMPTY.id }) }).not.toThrow()
    // Two definitions of XAUUSD at two scales, side by side with the five carried ones at a third account's 100.
    expect(journal.prepare("SELECT price_scale FROM instruments WHERE symbol = 'XAUUSD' AND account_id IN (?, ?, ?) ORDER BY price_scale").all(owner, EMPTY.id, ALPARI_1.id)).toEqual([
      { price_scale: 100 }, { price_scale: 1000 }, { price_scale: 1000 },
    ])
  })

  it('refuses a definition of an account that does not exist, and one with no account', () => {
    expect(() => { insert(journal, 'instruments', { ...READ, account_id: 'dead0000-0000-4000-8000-000000000000' }) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => { insert(journal, 'instruments', withoutColumns(READ, 'account_id')) }).toThrow(/NOT NULL constraint failed: instruments.account_id/)
  })

  /** The history's four, by name, on a row about a definition that exists — and its reference, which has no name to quote. */
  describe('and a kept confirmation of it', () => {
    const kept = { id: 'kept-1', account_id: ALPARI_2.id, symbol: 'XAUUSD', confirmed_login: 53_196_379, confirmed_at: AT, replaced_at: AT, replaced_by_fill_ticket: 'POSITION:385735537' }

    it.each([
      ['a login of zero', { confirmed_login: 0 }, 'history_login_is_an_account'],
      ['a confirmation instant with no offset', { confirmed_at: '2026-10-12T10:00:00' }, 'confirmed_at_is_an_instant'],
      ['a replacement instant that is not one', { replaced_at: 'today' }, 'replaced_at_is_an_instant'],
      ['an ORDER ticket as the fill', { replaced_by_fill_ticket: 'ORDER:385735537' }, 'history_fill_ticket_is_a_filled_namespace'],
    ])('refuses %s, by name, and the schema refuses it too', (_what, bent, constraint) => {
      expect(() => { insert(journal, 'instrument_confirmation_history', { ...kept, ...bent }) }).toThrow(refusedBy(constraint))
      expect(ConfirmationHistorySchema.safeParse({ ...kept, ...bent }).success).toBe(false)
    })

    it('takes one about a definition, and refuses one about a symbol its account does not define', () => {
      expect(() => { insert(journal, 'instrument_confirmation_history', kept) }).not.toThrow()
      expect(ConfirmationHistorySchema.safeParse(kept).success).toBe(true)
      expect(() => { insert(journal, 'instrument_confirmation_history', { ...kept, id: 'kept-2', account_id: owner }) }).toThrow(/FOREIGN KEY constraint failed/)
      expect(() => { insert(journal, 'instrument_confirmation_history', { ...kept, id: 'kept-3', symbol: 'EURUSD' }) }).toThrow(/FOREIGN KEY constraint failed/)
    })
  })
})
