import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { refOf } from '../../shared/card-ref/ref.ts'
import { takeBackup } from '../backup/export.ts'
import { restoreBackup } from '../backup/restore.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, getCard, updateCard } from '../repository/cards.ts'
import { getCardInAnyState } from '../repository/deleted-cards.ts'
import { cardBefore0067, insertCardBefore0067 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0067 on a journal that already exists** (NOTE-1B, D-975): every card — deleted ones too — gets its reference
 * id, earliest written first, so of two cards that share five digits the later takes six; every other column as it was;
 * the index refuses a second card on a ref and the CHECK a malformed one; a backup restores its refs, and one taken before
 * 0067 restores with the refs 0067 gave. Red-proofs: the backfill dropped (none-left-NULL red), the order reversed.
 */
const MIGRATION = '0067_note1b.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const NOW = new Date('2026-11-13T10:00:00+03:30')
/** Two uuids with the same lowest 25 bits — the same five digits — that part at the sixth (bit 25). */
const EARLIER = 'aaaaaaaa-aaaa-4aaa-8aaa-000002000000'
const LATER = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000000'

let temp: TempDb
let scratch: string
let journal: Db
let planId: string
let binnedId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0067-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0066.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  const alpari = createAccount(journal, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
  const fene = createAccount(journal, makeAccount({ name: 'FeneFX 10K', mt5_account_number: 96_440 })).id
  planId = insertCardBefore0067(journal, makeCard(alpari, { kind: 'PLAN', body: 'OR-L buy', created_at: '2026-11-10T10:00:00+03:30' })).id
  // 07:00Z is 10:30 in Tehran: LATER, though its text sorts before EARLIER's 10:00+03:30 (06:30Z). One per account: refs are per journal.
  insertCardBefore0067(journal, makeCard(alpari, { id: LATER, kind: 'NOTE', timeframe: null, body: 'second', created_at: '2026-11-12T07:00:00Z' }))
  insertCardBefore0067(journal, makeCard(fene, { id: EARLIER, kind: 'NOTE', timeframe: null, body: 'first', created_at: '2026-11-12T10:00:00+03:30' }))
  binnedId = insertCardBefore0067(journal, makeCard(alpari, { kind: 'NOTE', timeframe: null, body: 'in the bin', created_at: '2026-11-11T09:00:00+03:30', deleted_at: '2026-11-11T09:05:00+03:30' })).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}
const cards = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM cards ORDER BY id').all() as Record<string, unknown>[]
const refOfRow = (id: string): unknown => (journal.prepare('SELECT ref FROM cards WHERE id = ?').get(id) as { ref: unknown }).ref
const setRef = (id: string, ref: string): void => { journal.prepare('UPDATE cards SET ref = ? WHERE id = ?').run(ref, id) }

describe('0067 on a journal that already exists', () => {
  it('is the one after 0066', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0066_note1a.sql')
  })

  it('gives every card its ref — the bin\'s too, the earlier of two clashing cards five digits — and changes nothing else', () => {
    const before = cards()
    apply()
    expect(cards().map((card) => cardBefore0067(card))).toEqual(before)
    expect(refOfRow(planId)).toBe(refOf('P', planId))
    expect(refOfRow(EARLIER)).toBe('N-00000')
    expect(refOfRow(LATER)).toBe('N-000000')
    expect(refOfRow(binnedId)).toBe(refOf('N', binnedId))
    expect(journal.prepare('SELECT COUNT(*) AS n FROM cards WHERE ref IS NULL').get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('a ref names one card: the index refuses a second, the CHECK a malformed one — on a row given its first ref', () => {
    apply()
    // A raw row with no ref — the one state an UPDATE may give one from (the backfill's), so the index and the CHECK speak.
    const bare = insertCardBefore0067(journal, makeCard(String(cards()[0]?.account_id), { kind: 'NOTE', timeframe: null })).id
    expect(() => { setRef(bare, 'N-00000') }).toThrow(/UNIQUE constraint failed: cards\.ref/)
    for (const malformed of ['n-00000', 'N-0000', 'N-0000O', 'N-00000O', 'N-00000o', 'NN-00000', `N-${'0'.repeat(27)}`]) {
      expect(() => { setRef(bare, malformed) }, malformed).toThrow(/CHECK constraint failed: ref_shape/)
    }
  })

  it('a ref, once written, never changes — the trigger refuses even a well-formed free one (M3)', () => {
    apply()
    const before = refOfRow(planId)
    expect(() => { setRef(planId, 'P-ZZZZZ') }).toThrow(/cards\.ref is written once/)
    expect(refOfRow(planId)).toBe(before)
  })

  it('a backup keeps every ref — and one taken before 0067 restores with the refs 0067 gave', () => {
    apply()
    migrateDeliberately(journal) // the backup is the latest journal's: it reads every cards column since (0068's two)
    const refsNow = (): Record<string, unknown> => Object.fromEntries(cards().map((card) => [String(card.id), card.ref]))
    const given = refsNow()
    const stored = takeBackup(journal, temp.backupsRoot, temp.mediaRoot, NOW).backup
    restoreBackup(journal, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(refsNow()).toEqual(given)

    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: object[] }
    fs.writeFileSync(file, JSON.stringify({ ...backup, cards: backup.cards.map((one) => cardBefore0067(one)) }))
    restoreBackup(journal, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(refsNow()).toEqual(given)
    expect(getCardInAnyState(journal, binnedId)?.ref).toBe(given[binnedId])
  })

  it('a card written after it gets its ref from createCard, and no edit ever changes it', () => {
    apply()
    migrateDeliberately(journal) // `createCard` names every cards column of today (0068's two)
    const account = createAccount(journal, makeAccount({ name: 'Third', mt5_account_number: 7 })).id
    const written = createCard(journal, makeCard(account, { kind: 'TRADE', ref: 'T-ZZZZZ' }), { by: 'owner' })
    expect(written.ref, 'a ref sent along is never taken over').toBe(refOf('T', written.id))
    updateCard(journal, written.id, { body: 'edited' }, '2026-11-13T11:00:00+03:30', { by: 'owner' })
    expect(getCard(journal, written.id)?.ref).toBe(written.ref)
  })
})
