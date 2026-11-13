import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0069 across a backup and a restore** (GREEN-4, D-983): a #trade's order type rides with its row; a file from before
 * 0069 restores with it NULL — "not read", never MARKET; a file that puts one on another kind is refused before anything
 * is touched.
 */
const NOW = new Date(2026, 10, 13, 12, 0)
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

function journal() {
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: 53_238_766 })).id
  const trade = createCard(temp.db, makeTradeCard(account, { mt5_ticket: 'DEAL:342074340', order_type: 'STOP' }), BY_OWNER)
  const note = createCard(temp.db, makeCard(account, { body: 'Sell stop under OR-L — the cleanest of the week.' }), BY_OWNER)
  const types = () => listAllCards(temp.db).filter((card) => card.id === trade.id).map((card) => card.order_type)
  return { trade, note, types }
}

describe('0069 across a restore', () => {
  it('comes back exactly', () => {
    const { types } = journal()
    const { name } = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
    expect(types()).toEqual(['STOP'])
  })

  it('restores a file from before 0069 with it NULL', () => {
    const { types } = journal()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> & { cards: Record<string, unknown>[] }
    const before0069 = { ...backup, cards: backup.cards.map((card) => Object.fromEntries(Object.entries(card).filter(([column]) => column !== 'order_type'))) }
    expect(BackupSchema.safeParse(before0069).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0069))
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(types()).toEqual([null])
  })

  it('refuses a file that puts an order type on a card that is not a #trade', () => {
    const { note } = journal()
    const backup = exportJournal(temp.db, NOW)
    const wrong = { ...backup, cards: backup.cards.map((card) => (card.id === note.id ? { ...card, order_type: 'STOP' } : card)) }
    expect(BackupSchema.safeParse(wrong).success).toBe(false)
  })
})
