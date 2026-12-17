import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { definitionsOfAnOlderBackup } from '../../shared/definitions-before-0027.ts'
import { AiSourceSchema, foldSourceName } from '../../shared/schemas/ai-source.ts'
import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import { SetupSchema } from '../../shared/schemas/setup.ts'
import { AI_SOURCES_BEFORE_0029, cardsOfAnOlderBackup, SETUPS_BEFORE_0029 } from '../../shared/settings-before-0029.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAiSources } from '../repository/ai-sources.ts'
import { rowOfCard } from '../repository/card-columns.ts'
import { getCard, listAllCards } from '../repository/cards.ts'
import { listAllSetups } from '../repository/setups.ts'
import { cardBefore0029 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard, makeImage, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { before0094 } from '../test-support/instrument-row.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0029 against a journal that already holds cards** (SET-1, D-505 …): the setups and the AI sources become
 * rows, `cards` is rebuilt so that both are references, and each AI's name moves off its cards onto the list.
 *
 * What must hold, in the owner's words: "every existing card keeps pointing at the same setup"; labels are migrated
 * "case-insensitively onto the list (`claude` → Claude); any unknown label becomes its own entry so nothing is lost".
 * And of the rebuild, 0027's own bar: every other column, CHECK and index exactly as it was.
 *
 * Red-proofs, each done by applying a mutated scratch copy of the migration, against this file alone: `setup_id`
 * copied as NULL; `checklist_answers` copied as NULL; the label looked up WITH regard to case (`claude` got no source);
 * the unknown labels' INSERT left out (rolled back: a card left naming nothing — the FK check); its "oldest card" clause
 * left out (UNIQUE refused the second spelling); `closed_volume_lots_hundredths` left out of the copy;
 * `idx_cards_ticket` not recreated; one CHECK deleted from `cards_new`; `setup_is_one_of_the_setups` left out;
 * `SP2L@1.0`'s seventh item reworded in the seed; `ChatGPT` seeded under another id; the NUL clause left out of
 * `ai_source_name_is_short`; `no_setup_is_never_retired` made `CHECK (1)`; the setups' unique index without `NOCASE` —
 * fourteen, each red. (The closed volume left out of the copy was GREEN on the first run: no fixture held one. The
 * result card `half` is there because of that.)
 */
const MIGRATION = '0029_setups_and_ai_sources.sql'
const ALL = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
const BEFORE = ALL.filter((file) => file < MIGRATION)
const [CLAUDE, CHATGPT] = AI_SOURCES_BEFORE_0029.map((source) => source.id) as [string, string]

const insert = (db: Db, table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
/** The two definitions every journal held before 0027, as this account's own: its trades name XAUUSD. */
const define = (db: Db, accountId: string): void => {
  for (const row of definitionsOfAnOlderBackup([{ account_id: accountId, symbol: 'XAUUSD' }], '2026-10-10T09:00:00+03:30')) insert(db, 'instruments', before0094(row))
}
const rows = (db: Db, sql: string): Record<string, unknown>[] => db.prepare(sql).all() as Record<string, unknown>[]
const without = (row: Record<string, unknown>, column: string): Record<string, unknown> => Object.fromEntries(Object.entries(row).filter(([name]) => name !== column))
const ddlOf = (db: Db, table: string): string => (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) as { sql: string }).sql
const checksOf = (ddl: string): string[] => [...ddl.matchAll(/CONSTRAINT\s+(\w+)\s+CHECK/g)].map((match) => match[1] ?? '').sort()
const unnamedChecks = (ddl: string): number => (ddl.match(/\bCHECK\b/g)?.length ?? 0) - checksOf(ddl).length
const indexesOf = (db: Db): unknown => db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards' AND sql IS NOT NULL ORDER BY name").all()

// ## The journal at 0028
//
// One account. A trade taken as SP2L v1.0 with answers, one marked "no setup", one untagged; and notes and analyses
// written by AIs under every spelling the mapping must settle — with the times that decide which spelling is kept.

const ACCOUNT = makeAccount({ name: 'Alpari demo 2' })
const at = (minute: number): string => `2026-10-10T10:${String(minute).padStart(2, '0')}:00+03:30`
const note = (minute: number, more: Partial<Card>): Card => makeCard(ACCOUNT.id, { kind: 'NOTE', timeframe: null, body: `note ${String(minute)}`, created_at: at(minute), ...more })

const sp2l = makeTradeCard(ACCOUNT.id, { setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 3: 'NO', 8: 'YES' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED'], mt5_ticket: 'DEAL:70' })
/** The result that closed half of it: everything 0024 and 0028 gave a result, so the rebuild has each to carry. */
const half = makeResultCard(ACCOUNT.id, {
  settles_card_id: sp2l.id, mt5_ticket: 'DEAL:71', profit_minor: 512, loss_minor: 0, commission_minor: -7, swap_minor: 0, mt5_broker_time: '2026-10-10T11:42:25',
  exit_price_scaled: 415_200, exit_price_scale: 100, exit_reason: 'TARGET', closed_volume_lots_hundredths: 1,
})
const discretionary = makeTradeCard(ACCOUNT.id, { setup_id: 'NONE', plan_adherence: 'YES' })
const untagged = makeTradeCard(ACCOUNT.id)
const mine = note(0, {})
const unnamed = note(1, { author: 'AI' })
const AI = { author: 'AI' as const, author_source_id: CLAUDE } // a placeholder id: the old row holds a label, given beside it below
/** card → the label it held before 0029. */
const LABELLED: readonly (readonly [Card, string])[] = [
  [note(2, AI), 'claude'],
  [note(3, AI), 'Claude'],
  [makeCard(ACCOUNT.id, { ...AI, body: 'Gold holding the Asia low.', created_at: at(4) }), 'CHATGPT'],
  [note(6, AI), 'gemini'], // the later of the two spellings…
  [note(5, AI), 'Gemini'], // …and the earlier, which is the one kept
  [note(7, AI), 'هوش مصنوعی'],
  [note(8, { ...AI, deleted_at: '2026-10-11T09:00:00+03:30' }), 'Perplexity'], // a card he deleted is restored whole: its AI is kept too
]
const CARDS: readonly Card[] = [sp2l, half, discretionary, untagged, mine, unnamed, ...LABELLED.map(([card]) => card)]
const labelOf = (card: Card): string | null => LABELLED.find(([one]) => one.id === card.id)?.[1] ?? null
/** What each card must name afterwards, by the source's NAME — written out, not computed: it is the rule under test. */
const NAMED: Readonly<Record<string, string>> = { claude: 'Claude', Claude: 'Claude', CHATGPT: 'ChatGPT', gemini: 'Gemini', Gemini: 'Gemini', 'هوش مصنوعی': 'هوش مصنوعی', Perplexity: 'Perplexity' }
const IMAGES = [makeImage(sp2l.id), makeImage(mine.id)]

let temp: TempDb
let scratch: string
let journal: Db
let before: { cards: Record<string, unknown>[]; images: string; columns: { name: string }[]; ddl: string; indexes: unknown }

beforeEach(() => {
  temp = makeTempDb('none')
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0029-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0028.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  createAccount(journal, ACCOUNT)
  define(journal, ACCOUNT.id)
  for (const card of CARDS) insert(journal, 'cards', cardBefore0029(rowOfCard(CardSchema.parse(card)), labelOf(card)))
  for (const image of IMAGES) insert(journal, 'card_images', image)
  before = {
    cards: rows(journal, 'SELECT * FROM cards ORDER BY id'), images: JSON.stringify(rows(journal, 'SELECT * FROM card_images ORDER BY id')),
    columns: journal.pragma('table_info(cards)') as { name: string }[], ddl: ddlOf(journal, 'cards'), indexes: indexesOf(journal),
  }
})
afterEach(() => {
  journal.close()
  fs.rmSync(scratch, { recursive: true, force: true })
  temp.cleanup()
})

function apply0029(): void {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

/**
 * The migrations after 0029, for the cases that read cards or setups through the repository: its column lists are
 * today's, and a journal stopped at 0029 has not got 0030's three or 0033's one yet. What 0029 did to each card is not touched by a later file.
 */
function applyTheRest(): void {
  for (const file of ALL.filter((one) => one > MIGRATION)) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  migrateDeliberately(journal, scratch)
}

describe('0029 on a journal that already exists', () => {
  /** "And the last" until 0030 (PLAN-1) followed it; `migrate-plan-scenarios` holds that it is the next. */
  it('is the one after 0028', () => {
    expect(BEFORE.at(-1)).toBe('0028_result_closed_volume.sql')
    expect(ALL.filter((file) => file > MIGRATION).at(0)).toBe('0030_plan_scenarios.sql')
  })

  /** The whole point. One string before, the same string after — and it is not a string of nothing. */
  it('leaves every card’s every column as it was, byte for byte — all but the one that held the AI’s name', () => {
    apply0029()
    const after = rows(journal, 'SELECT * FROM cards ORDER BY id')

    expect(JSON.stringify(after.map((row) => without(row, 'author_source_id')))).toBe(JSON.stringify(before.cards.map((row) => without(row, 'author_label'))))
    expect(JSON.stringify(rows(journal, 'SELECT * FROM card_images ORDER BY id'))).toBe(before.images)

    // Not vacuous: every card is in both, the reviewed trade with every value of its review, as text the table holds.
    expect(after).toHaveLength(CARDS.length)
    expect(after.find((row) => row.id === sp2l.id)).toMatchObject({ setup_id: 'SP2L@1.0', checklist_answers: '{"1":"YES","3":"NO","8":"YES"}', plan_adherence: 'PARTLY', mistake_tags: '["CHASED"]', mt5_ticket: 'DEAL:70' })
    expect(after.map((row) => row.setup_id).filter((id) => id !== null).sort()).toEqual(['NONE', 'SP2L@1.0'])
    expect(after.find((row) => row.id === half.id)).toMatchObject({ settles_card_id: sp2l.id, exit_price_scaled: 415_200, exit_price_scale: 100, exit_reason: 'TARGET', closed_volume_lots_hundredths: 1 })
    // And the column that changed stands exactly where the old one stood.
    const names = (journal.pragma('table_info(cards)') as { name: string }[]).map((column) => column.name)
    expect(names).toEqual(before.columns.map((column) => (column.name === 'author_label' ? 'author_source_id' : column.name)))
    expect(names).toHaveLength(55)
  })

  it('gives every card that named an AI the source of that name, whatever its capitals — and no source to a card that named none', () => {
    apply0029()
    applyTheRest()
    const sources = listAllAiSources(journal)
    const nameOf = (id: string | null): string | null => (id === null ? null : (sources.find((source) => source.id === id)?.name ?? '?'))
    const named = Object.fromEntries(listAllCards(journal).map((card) => [card.id, nameOf(card.author_source_id)]))

    for (const [card, label] of LABELLED) expect(named[card.id], label).toBe(NAMED[label])
    for (const card of [sp2l, half, discretionary, untagged, mine, unnamed]) expect(named[card.id], card.body).toBeNull()
    // `author` itself did not move: an AI with no name is still an AI.
    expect(getCard(journal, unnamed.id)).toMatchObject({ author: 'AI', author_source_id: null })
    expect(getCard(journal, mine.id)).toMatchObject({ author: null, author_source_id: null })
    // `claude` and `Claude` are the one seeded source, under its own id.
    expect(listAllCards(journal).filter((card) => card.author_source_id === CLAUDE).map((card) => card.id).sort()).toEqual([LABELLED[0]?.[0].id, LABELLED[1]?.[0].id].sort())
    expect(listAllCards(journal).filter((card) => card.author_source_id === CHATGPT)).toHaveLength(1)
  })

  it('seeds Claude and ChatGPT, and adds one source for every other label — once, named as its oldest card spelled it', () => {
    apply0029()
    const sources = listAllAiSources(journal)
    expect(sources.map((source) => source.name).sort()).toEqual(['ChatGPT', 'Claude', 'Gemini', 'Perplexity', 'هوش مصنوعی'].sort())
    expect(sources.filter((source) => AI_SOURCES_BEFORE_0029.some((seeded) => seeded.id === source.id))).toEqual([...AI_SOURCES_BEFORE_0029].sort((a, b) => (a.id < b.id ? -1 : 1)))
    for (const source of sources) {
      expect(AiSourceSchema.safeParse(source).success, source.name).toBe(true)
      expect(source.hidden, source.name).toBe(0)
    }
    expect(new Set(sources.map((source) => source.id)).size).toBe(sources.length)
  })

  /** The two halves of one rule must be one rule: what the migration made of the journal, and what a restore makes of an old backup. */
  it('agrees with the code that reads a backup from before it: the same seeds, and the same name for every card', () => {
    apply0029()
    // The setups are read through the repository, whose columns are today's: 0033 adds a least R:R, NULL on every row
    // 0029 wrote, and touches nothing else of them (`applyTheRest`'s reason, for setups as for cards).
    applyTheRest()
    // The rows 0029 wrote ARE the constants the restore uses — id for id, word for word, stamp for stamp.
    expect(listAllSetups(journal)).toEqual([...SETUPS_BEFORE_0029].sort((a, b) => (a.id < b.id ? -1 : 1)))
    for (const setup of listAllSetups(journal)) expect(SetupSchema.safeParse(setup).success, setup.id).toBe(true)

    const upgraded = cardsOfAnOlderBackup(before.cards, () => crypto.randomUUID(), '2026-10-12T00:00:00+03:30')
    const sources = listAllAiSources(journal)
    const migrated: Record<string, string | null> = Object.fromEntries(rows(journal, 'SELECT id, author_source_id FROM cards').map((row) => [String(row.id), sources.find((source) => source.id === row.author_source_id)?.name ?? null]))
    const restored: Record<string, string | null> = Object.fromEntries((upgraded.cards as { id: string; author_source_id: string | null }[]).map((card) => [card.id, upgraded.ai_sources.find((source) => source.id === card.author_source_id)?.name ?? null]))
    // "Gemini" is the oldest card's spelling in the migration and the first card's in a file; both name ONE source.
    const folded = (names: Record<string, string | null>): Record<string, string | null> => Object.fromEntries(Object.entries(names).map(([id, name]) => [id, name === null ? null : foldSourceName(name)]))
    expect(folded(restored)).toEqual(folded(migrated))
    expect(upgraded.ai_sources).toHaveLength(sources.length)
  })

  it('rebuilds `cards` with every CHECK and every index it had — less the label’s two, plus the source’s one and two indexes', () => {
    apply0029()
    const ddl = ddlOf(journal, 'cards')
    const expected = [...checksOf(before.ddl).filter((name) => name !== 'author_label_names_an_ai' && name !== 'author_label_is_short'), 'author_source_names_an_ai'].sort()
    expect(checksOf(ddl)).toEqual(expected)
    expect(checksOf(before.ddl)).toContain('author_label_is_short')
    expect(unnamedChecks(ddl)).toBe(unnamedChecks(before.ddl))
    expect(checksOf(ddl).length).toBeGreaterThan(50)

    expect(indexesOf(journal)).toEqual([
      ...(before.indexes as { name: string; sql: string }[]),
      { name: 'idx_cards_author_source', sql: 'CREATE INDEX idx_cards_author_source ON cards(author_source_id) WHERE author_source_id IS NOT NULL' },
      { name: 'idx_cards_setup', sql: 'CREATE INDEX idx_cards_setup ON cards(setup_id) WHERE setup_id IS NOT NULL' },
    ].sort((a, b) => (a.name < b.name ? -1 : 1)))
    expect((before.indexes as unknown[]).length).toBe(5)

    const references = (journal.pragma('foreign_key_list(cards)') as { table: string; from: string; to: string; on_delete: string }[]).map((key) => `${key.from} → ${key.table}.${key.to} (${key.on_delete})`).sort()
    expect(references).toEqual([
      'account_id → accounts.id (CASCADE)',
      'account_id → instruments.account_id (NO ACTION)',
      'author_source_id → ai_sources.id (NO ACTION)',
      'from_plan_card_id → cards.id (SET NULL)',
      'settles_card_id → cards.id (SET NULL)',
      'setup_id → setups.id (NO ACTION)',
      'symbol → instruments.symbol (NO ACTION)',
    ])
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
    // No trigger: 0029's own header says why a guard that names `cards` was taken out before the file ran anywhere.
    expect(journal.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all()).toEqual([])
  })

  it('keeps the tables that hang off a card hanging off it: an image still goes with its card', () => {
    apply0029()
    journal.prepare('DELETE FROM cards WHERE id = ?').run(mine.id)
    expect(rows(journal, 'SELECT card_id FROM card_images').map((row) => row.card_id)).toEqual([sp2l.id])
  })

  /** The runner's promise: a card left naming a setup nobody holds rolls the WHOLE file back. Built with the key off. */
  it('rolls back whole, leaving the journal at 0028, when a card names a setup that is not one of the two', () => {
    journal.prepare("UPDATE cards SET setup_id = 'SP2L@9.9' WHERE id = ?").run(discretionary.id)
    const cards = JSON.stringify(rows(journal, 'SELECT * FROM cards ORDER BY id'))

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(() => migrateDeliberately(journal, scratch)).toThrow(/0029_setups_and_ai_sources\.sql would leave 1 foreign key violation\(s\) in cards — rolled back/)

    expect(JSON.stringify(rows(journal, 'SELECT * FROM cards ORDER BY id'))).toBe(cards)
    expect((journal.pragma('table_info(cards)') as { name: string }[]).map((column) => column.name)).toContain('author_label')
    expect(journal.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('setups', 'ai_sources', 'setup_checklist_items')").all()).toEqual([])
    expect(journal.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version = ?').get(MIGRATION)).toEqual({ n: 0 })
    expect(journal.pragma('foreign_keys', { simple: true })).toBe(1)
  })
})

/**
 * **Every rule 0029 names, by its name, in raw SQL** — and the schemas agreeing about each row in both directions: what
 * the table refuses the schema refuses, and what the table takes the schema reads (D-087: a restore passes the schema
 * first, so a row only one of them takes is a write that fails late or a row that cannot be read back).
 */
describe('what 0029 lets the three tables hold', () => {
  let db: Db
  beforeEach(() => {
    db = temp.db
    migrateDeliberately(db, MIGRATIONS_DIR)
  })
  const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
  const AT = '2026-10-12T18:00:00+03:30'
  const setupRow = (more: Record<string, unknown>) => ({ id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', name: 'BLSH', version: '1', description: '', own_exit_plan: 0, retired_at: null, created_at: AT, updated_at: AT, ...more })
  const sourceRow = (more: Record<string, unknown>) => ({ id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1c', name: 'Gemini', hidden: 0, created_at: AT, updated_at: AT, ...more })

  it.each([
    ['setup_row_id_is_an_id', { id: '' }],
    ['setup_row_id_is_an_id', { id: 'x'.repeat(41) }],
    ['setup_name_is_short', { name: '' }],
    ['setup_name_is_short', { name: 'x'.repeat(25) }],
    ['setup_name_is_short', { name: ' BLSH' }],
    ['setup_name_is_short', { name: 'BLSH ' }],
    ['setup_name_is_short', { name: 'BL\u0000SH' }],
    ['setup_version_is_short', { version: '' }],
    ['setup_version_is_short', { version: 'x'.repeat(13) }],
    ['setup_version_is_short', { version: ' 1' }],
    ['setup_description_is_short', { description: 'x'.repeat(281) }],
    ['setup_description_is_short', { description: 'a\u0000b' }],
    ['own_exit_plan_is_yes_or_no', { own_exit_plan: 2 }],
    ['only_no_setup_is_unnamed', { name: null, version: null }],
    ['name_and_version_go_together', { version: null }],
  ])('%s refuses %j', (constraint, more) => {
    const row = setupRow(more)
    expect(() => { insert(db, 'setups', row) }).toThrow(refusedBy(constraint))
    expect(SetupSchema.safeParse({ ...row, checklist: [] }).success, JSON.stringify(more)).toBe(false)
  })

  it.each([
    ['no_setup_is_never_retired', "UPDATE setups SET retired_at = '2026-10-12T18:00:00+03:30' WHERE id = 'NONE'"],
    ['no_setup_is_never_retired', "UPDATE setups SET own_exit_plan = 1 WHERE id = 'NONE'"],
    ['only_no_setup_is_unnamed', "UPDATE setups SET name = 'None', version = '1' WHERE id = 'NONE'"],
  ])('%s: "no setup" is built in — %s', (constraint, sql) => {
    expect(() => db.prepare(sql).run()).toThrow(refusedBy(constraint))
  })

  it('takes a setup with a Farsi name, the longest name, version and description, and a retired one — and the schema reads each', () => {
    const taken = [
      setupRow({}),
      setupRow({ id: 'a', name: 'خرید در کف', version: 'نسخهٔ 2' }),
      setupRow({ id: 'x'.repeat(40), name: 'x'.repeat(24), version: 'y'.repeat(12), description: 'z'.repeat(280), own_exit_plan: 1 }),
      setupRow({ id: 'b', name: 'Old', retired_at: AT }),
    ]
    for (const row of taken) {
      expect(SetupSchema.safeParse({ ...row, checklist: [] }).success, String(row.id)).toBe(true)
      expect(() => { insert(db, 'setups', row) }).not.toThrow()
    }
  })

  it('holds one row per name and version, whatever the capitals — and lets a name have many versions', () => {
    expect(() => { insert(db, 'setups', setupRow({ name: 'sp2l', version: '1.0' })) }).toThrow(/UNIQUE constraint failed/)
    expect(() => { insert(db, 'setups', setupRow({ name: 'SP2L', version: '1.1' })) }).not.toThrow()
  })

  it.each([
    ['checklist_item_id_is_a_key', { item_id: '' }],
    ['checklist_item_id_is_a_key', { item_id: 'x'.repeat(9) }],
    ['checklist_item_id_is_a_key', { item_id: 'Item' }],
    ['checklist_item_id_is_a_key', { item_id: 'a b' }],
    ['checklist_position_is_a_place', { position: -1 }],
    ['checklist_position_is_a_place', { position: 99 }],
    ['checklist_wording_is_a_line', { wording: '' }],
    ['checklist_wording_is_a_line', { wording: 'x'.repeat(121) }],
    ['checklist_wording_is_a_line', { wording: ' x' }],
    ['checklist_wording_is_a_line', { wording: 'x ' }],
    ['checklist_wording_is_a_line', { wording: 'a\nb' }],
    ['checklist_wording_is_a_line', { wording: 'a\u0000b' }],
  ])('%s refuses %j', (constraint, more) => {
    const item = { setup_id: 'SP2L@1.0', item_id: '9', position: 8, wording: 'حجم طبق پلن است', ...more }
    expect(() => { insert(db, 'setup_checklist_items', item) }).toThrow(refusedBy(constraint))
    // The schema has no `position` (a place is an index); the other two it refuses as the table does.
    if (!('position' in more)) {
      const sp2l = SETUPS_BEFORE_0029[0]
      expect(SetupSchema.safeParse({ ...sp2l, checklist: [...(sp2l?.checklist ?? []), { item_id: item.item_id, wording: item.wording }] }).success, JSON.stringify(more)).toBe(false)
    }
  })

  it('holds one item per id and one per place in a setup, needs its setup, and goes with it', () => {
    const item = { setup_id: 'SP2L@1.0', item_id: '9', position: 8, wording: 'حجم طبق پلن است' }
    expect(() => { insert(db, 'setup_checklist_items', { ...item, item_id: '1' }) }).toThrow(/UNIQUE constraint failed/)
    expect(() => { insert(db, 'setup_checklist_items', { ...item, position: 0 }) }).toThrow(/UNIQUE constraint failed/)
    expect(() => { insert(db, 'setup_checklist_items', { ...item, setup_id: 'GHOST' }) }).toThrow(/FOREIGN KEY constraint failed/)
    insert(db, 'setups', setupRow({}))
    insert(db, 'setup_checklist_items', { ...item, setup_id: setupRow({}).id, item_id: '1', position: 0 })
    db.prepare('DELETE FROM setups WHERE id = ?').run(setupRow({}).id)
    expect(db.prepare('SELECT COUNT(*) AS n FROM setup_checklist_items WHERE setup_id = ?').get(setupRow({}).id)).toEqual({ n: 0 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM setup_checklist_items').get()).toEqual({ n: 8 })
  })

  /** 0025's `author_label_is_short`, case for case — moved here with the rule (`migrate-card-author…` says so). */
  it.each([
    ['ai_source_name_is_short', { name: '' }],
    ['ai_source_name_is_short', { name: 'x'.repeat(25) }],
    ['ai_source_name_is_short', { name: ' Gemini' }],
    ['ai_source_name_is_short', { name: 'Gemini ' }],
    // A NUL hides what follows it from SQLite's `length()`: refused whatever its length (`data-integrity-reviewer`, N1).
    ['ai_source_name_is_short', { name: 'Ge\u0000mini' }],
    ['ai_source_name_is_short', { name: `Gemini\u0000${'x'.repeat(30)}` }],
    ['ai_source_hidden_is_yes_or_no', { hidden: 2 }],
    ['ai_source_id_is_an_id', { id: 'gemini' }],
  ])('%s refuses %j', (constraint, more) => {
    const row = sourceRow(more)
    expect(() => { insert(db, 'ai_sources', row) }).toThrow(refusedBy(constraint))
    expect(AiSourceSchema.safeParse(row).success, JSON.stringify(more)).toBe(false)
  })

  it('takes a Farsi name and the longest one, and holds one source per name whatever its capitals', () => {
    for (const row of [sourceRow({}), sourceRow({ id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1d', name: 'هوش مصنوعی' }), sourceRow({ id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1e', name: 'x'.repeat(24), hidden: 1 })]) {
      expect(AiSourceSchema.safeParse(row).success, String(row.name)).toBe(true)
      expect(() => { insert(db, 'ai_sources', row) }).not.toThrow()
    }
    for (const name of ['claude', 'CLAUDE', 'gemini']) {
      expect(() => { insert(db, 'ai_sources', sourceRow({ id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1f', name })) }, name).toThrow(/UNIQUE constraint failed/)
    }
  })

  /** "A source in use cannot be deleted, only hidden" — and the same of a setup — as the table holds it, deleted cards included. */
  it('refuses a card naming a setup or a source that is not there, and refuses to remove one a card names — a deleted card too', () => {
    const account = createAccount(db, makeAccount())
    define(db, account.id)
    const row = (card: Card): Record<string, unknown> => rowOfCard(CardSchema.parse(card))
    expect(() => { insert(db, 'cards', row(makeTradeCard(account.id, { setup_id: 'SP2L@9.9' }))) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => { insert(db, 'cards', row(makeCard(account.id, { author: 'AI', author_source_id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b' }))) }).toThrow(/FOREIGN KEY constraint failed/)

    insert(db, 'cards', row(makeTradeCard(account.id, { setup_id: 'SP2L@1.0', deleted_at: AT })))
    insert(db, 'cards', row(makeCard(account.id, { author: 'AI', author_source_id: CLAUDE, deleted_at: AT })))
    expect(() => db.prepare("DELETE FROM setups WHERE id = 'SP2L@1.0'").run()).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => db.prepare('DELETE FROM ai_sources WHERE id = ?').run(CLAUDE)).toThrow(/FOREIGN KEY constraint failed/)
    // One no card names goes; and hiding or retiring one in use is an UPDATE, which nothing refuses.
    expect(db.prepare('DELETE FROM ai_sources WHERE id = ?').run(CHATGPT).changes).toBe(1)
    expect(db.prepare('UPDATE ai_sources SET hidden = 1 WHERE id = ?').run(CLAUDE).changes).toBe(1)
    expect(db.prepare("UPDATE setups SET retired_at = ? WHERE id = 'SP2L@1.0'").run(AT).changes).toBe(1)
  })
})
