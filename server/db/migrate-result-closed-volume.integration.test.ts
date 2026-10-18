import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CardSchema } from '../../shared/schemas/card.ts'
import type { Deal } from '../../shared/schemas/deal.ts'
import { fillClosedVolumesOf } from '../http/closed-volume-pass.ts'
import { createAccount } from '../repository/accounts.ts'
import { fillClosedVolumes } from '../repository/card-closed-volume.ts'
import { rowOfCard } from '../repository/card-columns.ts'
import { createCard, getCard, listAllCards, updateCard } from '../repository/cards.ts'
import { deleteCard, getCardInAnyState } from '../repository/deleted-cards.ts'
import { cardBefore0028 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCard, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0028 against a journal that already holds results** (UX-5, D-498), its guarantees held at the table —
 * raw SQL for each CHECK, by name, because a restore inserts rows directly (D-087) — and the one write that fills a
 * blank on a result already there.
 *
 * 0028 is one `ALTER TABLE cards ADD COLUMN`. What must hold: every value a card already had is still there, the new
 * column is NULL on every card that existed — not read, never zero — the table is not rebuilt, and a deal's volume
 * then goes in once and is never moved.
 *
 * Red-proofs, each run against this file alone: `closed_volume_is_metatraders` left out of the migration;
 * `closed_volume_only_on_a_result` without its `> 0`; the column taken out of `EXIT_FACT_COLUMNS` (the forged patch
 * moved it); the fill without `IS NULL` (a held volume was overwritten); the fill without `visible('live')`; the fill
 * without its `account_id`; the pass without its login check; the pass taking every deal for a close — eight, and
 * each turned its own case red.
 */
const MIGRATION = '0028_result_closed_volume.sql'
const ALL = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
const BEFORE = ALL.filter((file) => file < MIGRATION)
const COLUMN = 'closed_volume_lots_hundredths'
const LATER = '2026-10-12T18:00:00+03:30'

/** His FeneFX position 12497401: a 3.30-lot sell closed by two deals of 1.65 each. The tickets are synthetic. */
const FIRST_HALF = { mt5_ticket: 'DEAL:12600001', closed_volume_lots_hundredths: 165 } as const
const SECOND_HALF = { mt5_ticket: 'DEAL:12600002', closed_volume_lots_hundredths: 165 } as const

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
const volumeOf = (db: Db, id: string): unknown => (db.prepare(`SELECT ${COLUMN} FROM cards WHERE id = ?`).get(id) as Record<string, unknown>)[COLUMN]

describe('0028 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0028-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0027.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  it('is the one after 0027', () => {
    expect(BEFORE.at(-1)).toBe('0027_instruments_per_account.sql')
    expect(ALL[BEFORE.length]).toBe(MIGRATION)
  })

  /** His journal at 0027: a note, a result he typed, and a synced result with everything 0024 gave it. */
  it('keeps every card exactly, leaves the column blank on each, and rebuilds nothing', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 }))
    const cards = [
      makeCard(account.id, { kind: 'NOTE', timeframe: null, body: 'تمرکز پایین بود.' }),
      makeResultCard(account.id, { profit_minor: 4_200, body: 'Closed by hand.' }),
      makeResultCard(account.id, {
        mt5_ticket: FIRST_HALF.mt5_ticket, profit_minor: 26_400, commission_minor: -578, swap_minor: 0, mt5_broker_time: '2026-10-12T16:02:11',
        exit_price_scaled: 4_184_512, exit_price_scale: 1000, exit_reason: 'OTHER', body: '',
      }),
    ]
    for (const card of cards) insert(journal, 'cards', cardBefore0028(rowOfCard(CardSchema.parse(card))))
    const rootPage = (): unknown => journal.prepare("SELECT rootpage FROM sqlite_master WHERE type = 'table' AND name = 'cards'").get()
    const before = { root: rootPage(), rows: JSON.stringify(journal.prepare('SELECT * FROM cards ORDER BY id').all()) }

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(rootPage()).toEqual(before.root)
    // Every old value, column for column and in the old order: the rows without the new column are the old string.
    const after = journal.prepare('SELECT * FROM cards ORDER BY id').all() as Record<string, unknown>[]
    expect(JSON.stringify(after.map((row) => cardBefore0028(row)))).toBe(before.rows)
    expect(after).toHaveLength(cards.length)
    expect(after.map((row) => row[COLUMN])).toEqual([null, null, null])
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })
})

describe('what the closing deal closed, at the table', () => {
  it('goes in with a create and comes back exactly', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeResultCard(account.id, { ...FIRST_HALF, profit_minor: 26_400 }), { by: 'owner' })
    expect(getCard(temp.db, card.id)).toEqual(card)
    expect(listAllCards(temp.db)).toEqual([card])
    expect(volumeOf(temp.db, card.id)).toBe(165)
  })

  it('never lets a patch move it', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeResultCard(account.id, { ...FIRST_HALF, profit_minor: 26_400 }), { by: 'owner' })
    // Built by hand, past the request schema: the repository's own list is what holds (D-087).
    const forged = { body: 'edited', closed_volume_lots_hundredths: 330 } as Parameters<typeof updateCard>[2]
    expect(updateCard(temp.db, card.id, forged, INSTANT, { by: 'owner' })).toMatchObject({ body: 'edited', closed_volume_lots_hundredths: 165 })
    expect(volumeOf(temp.db, card.id)).toBe(165)
  })
})

describe('0028’s CHECKs, by name', () => {
  const resultRow = (accountId: string, more: Record<string, unknown>) => ({ ...makeResultCard(accountId, { mt5_ticket: FIRST_HALF.mt5_ticket }), ...more })

  it('closed_volume_only_on_a_result: a trade holds none, whatever its own volume', () => {
    const account = createAccount(temp.db, makeAccount())
    const row = { ...makeTradeCard(account.id, { mt5_ticket: 'DEAL:12500001' }), checklist_answers: null, mistake_tags: null, closed_volume_lots_hundredths: 165 }
    expect(CardSchema.safeParse(row).success).toBe(false)
    expect(() => { insert(temp.db, 'cards', row) }).toThrow(refusedBy('closed_volume_only_on_a_result'))
  })

  it.each([0, -165])('closed_volume_only_on_a_result refuses %d: a deal that closed nothing is not a deal', (volume) => {
    const account = createAccount(temp.db, makeAccount())
    const row = resultRow(account.id, { closed_volume_lots_hundredths: volume })
    expect(CardSchema.safeParse(row).success).toBe(false)
    expect(() => { insert(temp.db, 'cards', row) }).toThrow(refusedBy('closed_volume_only_on_a_result'))
  })

  it('closed_volume_is_metatraders: a result with no ticket was not read from a deal', () => {
    const account = createAccount(temp.db, makeAccount())
    const row = resultRow(account.id, { mt5_ticket: null, closed_volume_lots_hundredths: 165 })
    expect(CardSchema.safeParse(row).success).toBe(false)
    expect(() => { insert(temp.db, 'cards', row) }).toThrow(refusedBy('closed_volume_is_metatraders'))
  })

  it('takes a synced result with it blank, and with the smallest and a large volume — and the schema reads each', () => {
    const account = createAccount(temp.db, makeAccount())
    ;[null, 1, 165, 10_000].forEach((volume, index) => {
      const row = resultRow(account.id, { id: makeCard(account.id).id, mt5_ticket: `DEAL:${String(900 + index)}`, closed_volume_lots_hundredths: volume })
      expect(CardSchema.safeParse(row).success, String(volume)).toBe(true)
      expect(() => { insert(temp.db, 'cards', row) }).not.toThrow()
    })
  })
})

describe('the fill of a result already in the journal', () => {
  const fills = [FIRST_HALF, SECOND_HALF].map((half) => ({ ticket: half.mt5_ticket, closed_volume_lots_hundredths: half.closed_volume_lots_hundredths }))

  it('writes each blank result its own deal’s volume, once, and moves updated_at', () => {
    const account = createAccount(temp.db, makeAccount())
    const first = createCard(temp.db, makeResultCard(account.id, { mt5_ticket: FIRST_HALF.mt5_ticket }), { by: 'owner' })
    const second = createCard(temp.db, makeResultCard(account.id, { mt5_ticket: SECOND_HALF.mt5_ticket }), { by: 'owner' })
    expect(fillClosedVolumes(temp.db, account.id, fills, LATER, { by: 'sync' })).toBe(2)
    expect(getCard(temp.db, first.id)).toEqual({ ...first, closed_volume_lots_hundredths: 165, updated_at: LATER })
    expect(getCard(temp.db, second.id)).toEqual({ ...second, closed_volume_lots_hundredths: 165, updated_at: LATER })
    // A second read of the same deals writes nothing at all.
    expect(fillClosedVolumes(temp.db, account.id, fills, '2026-10-13T09:00:00+03:30', { by: 'sync' })).toBe(0)
    expect(getCard(temp.db, first.id)?.updated_at).toBe(LATER)
  })

  it('never overwrites a volume a result holds, even when the deal now says another', () => {
    const account = createAccount(temp.db, makeAccount())
    const held = createCard(temp.db, makeResultCard(account.id, { ...FIRST_HALF }), { by: 'owner' })
    expect(fillClosedVolumes(temp.db, account.id, [{ ticket: FIRST_HALF.mt5_ticket, closed_volume_lots_hundredths: 330 }], LATER, { by: 'sync' })).toBe(0)
    expect(getCard(temp.db, held.id)).toEqual(held)
  })

  it('writes nothing onto a trade, a typed result, a deleted result, or another account’s result', () => {
    const account = createAccount(temp.db, makeAccount())
    const elsewhere = createAccount(temp.db, makeAccount({ name: 'Another' }))
    const trade = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: FIRST_HALF.mt5_ticket }), { by: 'owner' })
    const typed = createCard(temp.db, makeResultCard(account.id), { by: 'owner' })
    const deleted = createCard(temp.db, makeResultCard(account.id, { mt5_ticket: SECOND_HALF.mt5_ticket }), { by: 'owner' })
    deleteCard(temp.db, deleted.id, INSTANT)
    const theirs = createCard(temp.db, makeResultCard(elsewhere.id, { mt5_ticket: 'DEAL:12600003' }), { by: 'owner' })
    const all = [...fills, { ticket: 'DEAL:12600003', closed_volume_lots_hundredths: 50 }]
    expect(fillClosedVolumes(temp.db, account.id, all, LATER, { by: 'sync' })).toBe(0)
    for (const card of [trade, typed, theirs]) expect(getCard(temp.db, card.id)).toEqual(card)
    expect(getCardInAnyState(temp.db, deleted.id)?.closed_volume_lots_hundredths).toBeNull()
  })

  it('refuses a volume the table would refuse, and writes none of the list', () => {
    const account = createAccount(temp.db, makeAccount())
    const first = createCard(temp.db, makeResultCard(account.id, { mt5_ticket: FIRST_HALF.mt5_ticket }), { by: 'owner' })
    createCard(temp.db, makeResultCard(account.id, { mt5_ticket: SECOND_HALF.mt5_ticket }), { by: 'owner' })
    expect(() => fillClosedVolumes(temp.db, account.id, [...fills.slice(0, 1), { ticket: SECOND_HALF.mt5_ticket, closed_volume_lots_hundredths: 0 }], LATER, { by: 'sync' })).toThrow()
    expect(getCard(temp.db, first.id)).toEqual(first)
  })
})

describe('the pass a sync runs over the deals it read', () => {
  const deal = (ticket: string, entry: Deal['entry'], volume: number): Deal => ({
    ticket, order: 1, position_id: 12_497_401, symbol: 'XAUUSD', deal_type: 'BUY', entry, price_scale: 1000, price_scaled: 4_184_512,
    volume_lots_hundredths: volume, commission_minor: 0, swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: 1_791_800_000,
  })
  const DEALS = [deal('DEAL:12500001', 'IN', 330), deal(FIRST_HALF.mt5_ticket, 'OUT', 165), deal(SECOND_HALF.mt5_ticket, 'OUT', 165)]
  const NOW = new Date(LATER)

  it('fills the closing deals’ results and never reads an opening deal as a close', () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: 96_938 }))
    const first = createCard(temp.db, makeResultCard(account.id, { mt5_ticket: FIRST_HALF.mt5_ticket }), { by: 'owner' })
    // A result that (wrongly) held the opening deal's ticket would be given the whole 3.30 if the side were not asked.
    const opening = createCard(temp.db, makeResultCard(account.id, { mt5_ticket: 'DEAL:12500001' }), { by: 'owner' })
    expect(fillClosedVolumesOf(temp.db, account, { login: 96_938, deals: DEALS }, NOW)).toBe(1)
    expect(volumeOf(temp.db, first.id)).toBe(165)
    expect(volumeOf(temp.db, opening.id)).toBeNull()
  })

  it('writes nothing when the deals were read from another login than the account is bound to', () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: 53_196_379 }))
    const first = createCard(temp.db, makeResultCard(account.id, { mt5_ticket: FIRST_HALF.mt5_ticket }), { by: 'owner' })
    expect(fillClosedVolumesOf(temp.db, account, { login: 96_938, deals: DEALS }, NOW)).toBe(0)
    expect(fillClosedVolumesOf(temp.db, { ...account, mt5_account_number: null }, { login: 96_938, deals: DEALS }, NOW)).toBe(0)
    expect(volumeOf(temp.db, first.id)).toBeNull()
  })

  it('reports and answers 0, never throwing, when a deal carries a volume that cannot be written', () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: 96_938 }))
    createCard(temp.db, makeResultCard(account.id, { mt5_ticket: FIRST_HALF.mt5_ticket }), { by: 'owner' })
    const reported: unknown[] = []
    expect(fillClosedVolumesOf(temp.db, account, { login: 96_938, deals: [deal(FIRST_HALF.mt5_ticket, 'OUT', 0)] }, NOW, (cause) => reported.push(cause))).toBe(0)
    expect(reported).toHaveLength(1)
  })
})
