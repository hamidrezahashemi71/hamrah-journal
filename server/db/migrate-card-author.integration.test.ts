import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CardSchema } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, getCard, listAllCards, updateCard } from '../repository/cards.ts'
import { cardBefore0026 } from '../test-support/cards-before-0026.ts'
import { cardBefore0025, INSTANT, makeAccount, makeCard, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0025 against a journal that already holds cards** (UX-4, D-467 …), and its guarantees held at the table:
 * raw SQL for every CHECK, each by name, because a restore inserts rows directly (D-087).
 *
 * 0025 is four `ALTER TABLE cards ADD COLUMN`. What must hold: every value a card already had is still there, all
 * four are NULL on every card that existed — every one of them his own, none a copy — the table is not rebuilt, and
 * an author, a label and an origin then go in and come back exactly.
 *
 * Red-proofs, each run against this file alone: `author_label_names_an_ai` left out; `copied_from_names_both` left
 * out; `author_is_known` widened by `'ME'`; the two origin columns taken out of `NEVER_UPDATED` (the forged patch
 * renamed the origin); `assertAuthorship` left out of `CardSchema` (the schema took a label the table refuses); the
 * NUL clause left out of `author_label_is_short` (its two cases, alone).
 *
 * **Reworked in SET-1 (0029).** `author_label` is no longer a column: the name is a row of `ai_sources` and a card
 * holds its id. So the cases here that wrote a label now name the seeded source `Claude` by id;
 * `author_label_names_an_ai` is `author_source_names_an_ai` (the same rule under its new column); and the six cases of
 * `author_label_is_short` moved, word for word, to `migrate-settings-tables.integration.test.ts`, where the rule now
 * lives as `ai_source_name_is_short`. The first block still runs 0025 itself against a journal stopped at 0024.
 */
const MIGRATION = '0025_card_author_and_copy.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const NEW = ['author', 'author_label', 'copied_from_account', 'copied_from_day'] as const

/** As the table is today: the author's own two, and 0025's two origin columns. */
const NOW = ['author', 'author_source_id', 'copied_from_account', 'copied_from_day'] as const

/** The source 0029 seeds as `Claude`. */
const CLAUDE = 'a15c0000-0000-4000-8000-000000000001'
const BY_AI = { author: 'AI', author_source_id: CLAUDE } as const
const COPIED = { copied_from_account: 'Alpari demo', copied_from_day: '2026-10-09' } as const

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
/** A fixture as the table binds it: the two JSON columns are null on every card here, so the row is the card. */
const noteRow = (accountId: string, more: Record<string, unknown>) => ({ ...makeCard(accountId, { kind: 'NOTE', timeframe: null }), ...more })

describe('0025 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0025-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0024.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  it('is the one after 0024', () => {
    expect(BEFORE.at(-1)).toBe('0024_result_exit.sql')
  })

  /** His journal at 0024: an analysis, a note, and a trade with the result that settles it. */
  it('keeps every card exactly, leaves all four blank on each, and rebuilds nothing', () => {
    const account = createAccount(journal, makeAccount({ name: 'Alpari demo' }))
    const trade = makeTradeCard(account.id, { mt5_ticket: 'DEAL:342131872', body: '' })
    const cards = [
      makeCard(account.id, { body: 'Gold holding the Asia low.' }),
      makeCard(account.id, { kind: 'NOTE', timeframe: null, body: 'تمرکز پایین بود.' }),
      trade,
      makeResultCard(account.id, { mt5_ticket: 'DEAL:342133428', loss_minor: 1_806, settles_card_id: trade.id, body: '' }),
    ]
    for (const card of cards) insert(journal, 'cards', cardBefore0025(card))
    const rootPage = (): unknown => journal.prepare("SELECT rootpage FROM sqlite_master WHERE type = 'table' AND name = 'cards'").get()
    const before = rootPage()

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(rootPage()).toEqual(before)
    // The fixtures hold null in all four, so equality is "every old value kept, every new column blank". Read raw,
    // and without 0026's columns: this journal stops at 0025, and `getCard` names every column there is today.
    for (const card of cards) expect(journal.prepare('SELECT * FROM cards WHERE id = ?').get(card.id)).toEqual(cardBefore0026(card))
    for (const column of NEW) expect(journal.prepare(`SELECT COUNT(*) AS filled FROM cards WHERE ${column} IS NOT NULL`).get()).toEqual({ filled: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })
})

describe('an author and an origin, at the table', () => {
  it('go in with a create and come back exactly', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeCard(account.id, { ...BY_AI, ...COPIED }), { by: 'owner' })
    expect(getCard(temp.db, card.id)).toEqual(card)
    expect(listAllCards(temp.db)).toEqual([card])
    expect(temp.db.prepare(`SELECT ${NOW.join(', ')} FROM cards WHERE id = ?`).get(card.id)).toEqual({ ...BY_AI, ...COPIED })
  })

  it('lets a patch change the author and its source, and never where the card was copied from', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeCard(account.id, { ...BY_AI, ...COPIED }), { by: 'owner' })
    // Built by hand, past the request schema: the repository's own list is what holds (D-087).
    const forged = { author: null, author_source_id: null, copied_from_account: 'Somewhere else', copied_from_day: '2026-01-01' } as Parameters<typeof updateCard>[2]
    expect(updateCard(temp.db, card.id, forged, INSTANT, { by: 'owner' })).toMatchObject({ author: null, author_source_id: null, ...COPIED })
    expect(getCard(temp.db, card.id)).toMatchObject({ author: null, author_source_id: null, ...COPIED })
  })

  /** AI → mine with the source left behind is refused in words, by the schema, before the table's CHECK is met. */
  it('refuses a patch that clears the author and leaves its source', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeCard(account.id, BY_AI), { by: 'owner' })
    expect(() => updateCard(temp.db, card.id, { author: null }, INSTANT, { by: 'owner' })).toThrow(/a source names an AI/)
    expect(getCard(temp.db, card.id)).toMatchObject(BY_AI)
  })
})

describe('0025’s CHECKs, by name', () => {
  it.each([
    ['author_only_on_an_analysis_or_a_note', { author: 'AI' }],
    ['copied_from_only_on_an_analysis_or_a_note', COPIED],
  ])('%s: a trade and a result hold none of them', (constraint, more) => {
    const account = createAccount(temp.db, makeAccount())
    const trade = { ...makeTradeCard(account.id), checklist_answers: null, mistake_tags: null, ...more }
    expect(() => { insert(temp.db, 'cards', trade) }).toThrow(refusedBy(constraint))
    expect(() => { insert(temp.db, 'cards', { ...makeResultCard(account.id), ...more }) }).toThrow(refusedBy(constraint))
  })

  it.each([
    ['author_is_known', { author: 'ME' }],
    ['author_is_known', { author: 'ai' }],
    ['author_is_known', { author: '' }],
    ['author_source_names_an_ai', { author: null, author_source_id: CLAUDE }],
    ['copied_from_names_both', { copied_from_account: 'Alpari demo', copied_from_day: null }],
    ['copied_from_names_both', { copied_from_account: null, copied_from_day: '2026-10-09' }],
    ['copied_from_account_is_named', { copied_from_account: '', copied_from_day: '2026-10-09' }],
    ['copied_from_day_is_a_day', { copied_from_account: 'Alpari demo', copied_from_day: '9 Oct' }],
    ['copied_from_day_is_a_day', { copied_from_account: 'Alpari demo', copied_from_day: '2026-10-09T10:00:00+03:30' }],
  ])('%s refuses %j on a note', (constraint, more) => {
    const account = createAccount(temp.db, makeAccount())
    const row = noteRow(account.id, more)
    expect(() => { insert(temp.db, 'cards', row) }).toThrow(refusedBy(constraint))
    // The schema and the table refuse the same rows (`data-integrity-reviewer`'s N1 on 0024, kept as a rule).
    expect(CardSchema.safeParse(row).success, JSON.stringify(more)).toBe(false)
  })

  it('takes, in the schema and at the table alike: all four blank, an AI with and without a source, a copy', () => {
    const account = createAccount(temp.db, makeAccount())
    const rows = [
      {},
      { author: 'AI' },
      BY_AI,
      COPIED,
      { ...BY_AI, ...COPIED },
    ]
    for (const more of rows) {
      const row = noteRow(account.id, more)
      expect(CardSchema.safeParse(row).success, JSON.stringify(more)).toBe(true)
      expect(() => { insert(temp.db, 'cards', row) }).not.toThrow()
    }
    expect(temp.db.prepare('SELECT COUNT(*) AS rows FROM cards').get()).toEqual({ rows: rows.length })
  })
})
