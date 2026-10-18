import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, getCard, listAllCards, updateCard } from '../repository/cards.ts'
import { CARD_COLUMNS_OF_0023, INSTANT, makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **How a trade was taken, across a backup and a restore** (migration 0023, session 6; the brief's item 8). The five
 * are columns of `cards`, so a backup carries them with the card — this holds that they arrive as values, not as the
 * JSON text the table keeps, and that a restore puts back exactly what he had decided when the backup was taken.
 *
 * Red-proofs, each run against this file alone (three): the export handing out the table's JSON text; the restore
 * writing a list the driver cannot bind; a backup from before 0023 refused for lacking the five — each turned a case
 * below red.
 */
const NOW = new Date('2026-10-27T10:00:00+03:30')
const his = { setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 3: 'NO' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'] } as const
const asHis = () => ({ ...his, checklist_answers: { ...his.checklist_answers }, mistake_tags: [...his.mistake_tags] })

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

describe('a trade’s review across a restore', () => {
  it('is in the backup as values, and comes back exactly — what he changed after the backup is gone', () => {
    const account = createAccount(temp.db, makeAccount())
    const reviewed = createCard(temp.db, makeTradeCard(account.id, { ...asHis(), mt5_ticket: 'DEAL:70', mt5_position_ticket: 'POSITION:7' }), { by: 'owner' })
    const blank = createCard(temp.db, makeTradeCard(account.id, { sort_index: 1 }), { by: 'owner' })
    const note = createCard(temp.db, makeCard(account.id, { sort_index: 2 }), { by: 'owner' })

    const exported = exportJournal(temp.db, NOW).cards.find((card) => card.id === reviewed.id)
    expect(exported).toMatchObject({ ...his, mt5_position_ticket: 'POSITION:7' })
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name

    updateCard(temp.db, reviewed.id, { setup_id: 'NONE', checklist_answers: null, plan_adherence: 'YES', mistake_tags: null }, INSTANT, { by: 'owner' })
    updateCard(temp.db, blank.id, { mistake_tags: ['OVERSIZED'] }, INSTANT, { by: 'owner' })

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)

    expect(getCard(temp.db, reviewed.id)).toEqual(reviewed)
    expect(getCard(temp.db, blank.id)).toEqual(blank)
    expect(listAllCards(temp.db).map((card) => card.id).sort()).toEqual([reviewed.id, blank.id, note.id].sort())
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('reads a backup from before 0023, whose cards have none of the five, and restores them blank', () => {
    const account = createAccount(temp.db, makeAccount())
    const trade = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:70' }), { by: 'owner' })
    const journal = exportJournal(temp.db, NOW)
    const before0023 = { ...journal, cards: journal.cards.map((card) => Object.fromEntries(Object.entries(card).filter(([column]) => !CARD_COLUMNS_OF_0023.includes(column)))) }
    expect(Object.keys(before0023.cards[0] ?? {})).not.toContain('setup_id')

    const parsed = BackupSchema.parse(before0023)
    expect(parsed.cards).toEqual([trade])
    expect(parsed.cards[0]).toMatchObject({ setup_id: null, checklist_answers: null, plan_adherence: null, mistake_tags: null, mt5_position_ticket: null })
  })

  it('refuses a backup whose card answers a checklist its setup does not have — damaged, said by name', () => {
    const account = createAccount(temp.db, makeAccount())
    createCard(temp.db, makeTradeCard(account.id, asHis()), { by: 'owner' })
    const journal = exportJournal(temp.db, NOW)
    const damaged = { ...journal, cards: journal.cards.map((card) => ({ ...card, setup_id: 'NONE' })) }
    const parsed = BackupSchema.safeParse(damaged)
    expect(parsed.success).toBe(false)
    expect(parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)).toContain('this setup has no such checklist item')
  })
})
