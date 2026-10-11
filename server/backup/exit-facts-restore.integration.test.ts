import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, getCard, listAllCards } from '../repository/cards.ts'
import { CARD_COLUMNS_OF_0024, makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **A result's exit price, its scale and its reason, across a backup and a restore** (migration 0024, EXIT-PRICE
 * part 1; the owner's item 6). The three are columns of `cards`, so a backup carries them with the card and nothing
 * under `server/backup/` changed — this holds that they are in the file, that a restore puts back exactly what was
 * there when the backup was taken, and that a backup from before 0024 still reads.
 *
 * Red-proofs, against this file alone. One run: the three dropped from `COLUMN_NAMES` (the export had none — the
 * first case) and the scale rule taken out of `CardSchema` (the damaged file accepted — the third). A second run:
 * their `.default(null)` taken off the row schema (a backup from before 0024 refused — the second case, alone).
 */
const NOW = new Date('2026-10-27T10:00:00+03:30')
/** His stop of 10-06 and his target of the same morning, as the closing deals said them. */
const STOPPED = { mt5_ticket: 'DEAL:342133428', loss_minor: 18_937, exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP' } as const
const TAKEN = { mt5_ticket: 'DEAL:342001982', profit_minor: 519, exit_price_scaled: 415_200, exit_price_scale: 100, exit_reason: 'TARGET' } as const

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

describe('a result’s exit facts across a restore', () => {
  it('are in the backup, and come back exactly — what changed after the backup is gone', () => {
    const account = createAccount(temp.db, makeAccount())
    const trade = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:342074340' }))
    const stopped = createCard(temp.db, makeResultCard(account.id, { ...STOPPED, settles_card_id: trade.id, sort_index: 1 }))
    const taken = createCard(temp.db, makeResultCard(account.id, { ...TAKEN, sort_index: 2 }))
    const typed = createCard(temp.db, makeResultCard(account.id, { profit_minor: 4_200, sort_index: 3 }))

    const exported = exportJournal(temp.db, NOW).cards
    expect(exported.find((card) => card.id === stopped.id)).toMatchObject({ exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP' })
    expect(exported.find((card) => card.id === taken.id)).toMatchObject({ exit_price_scaled: 415_200, exit_price_scale: 100, exit_reason: 'TARGET' })
    expect(exported.find((card) => card.id === typed.id)).toMatchObject({ exit_price_scaled: null, exit_price_scale: null, exit_reason: null })
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name

    // No route can do this; a hand on the table can. The restore must undo it.
    temp.db.prepare("UPDATE cards SET exit_price_scaled = 1, exit_price_scale = 1, exit_reason = 'OTHER' WHERE id = ?").run(stopped.id)
    temp.db.prepare('UPDATE cards SET exit_price_scaled = NULL, exit_price_scale = NULL, exit_reason = NULL WHERE id = ?').run(taken.id)

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)

    expect(getCard(temp.db, stopped.id)).toEqual(stopped)
    expect(getCard(temp.db, taken.id)).toEqual(taken)
    expect(getCard(temp.db, typed.id)).toEqual(typed)
    expect(listAllCards(temp.db).map((card) => card.id).sort()).toEqual([trade.id, stopped.id, taken.id, typed.id].sort())
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('reads a backup from before 0024, whose cards have none of the three, and restores them blank', () => {
    const account = createAccount(temp.db, makeAccount())
    const result = createCard(temp.db, makeResultCard(account.id, { mt5_ticket: 'DEAL:342133428', loss_minor: 18_937 }))
    const journal = exportJournal(temp.db, NOW)
    const before0024 = { ...journal, cards: journal.cards.map((card) => Object.fromEntries(Object.entries(card).filter(([column]) => !CARD_COLUMNS_OF_0024.includes(column)))) }
    expect(Object.keys(before0024.cards[0] ?? {})).not.toContain('exit_price_scaled')

    const parsed = BackupSchema.parse(before0024)
    expect(parsed.cards).toEqual([result])
    expect(parsed.cards[0]).toMatchObject({ exit_price_scaled: null, exit_price_scale: null, exit_reason: null })
  })

  it('refuses a backup whose result holds a price with no scale, or an exit fact with no ticket — damaged, said by name', () => {
    const account = createAccount(temp.db, makeAccount())
    createCard(temp.db, makeResultCard(account.id, STOPPED))
    const journal = exportJournal(temp.db, NOW)
    const messagesOf = (cards: unknown[]): string[] => {
      const parsed = BackupSchema.safeParse({ ...journal, cards })
      return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)
    }
    expect(messagesOf(journal.cards.map((card) => ({ ...card, exit_price_scale: null })))).toContain('an exit price and its scale are set together, or neither')
    expect(messagesOf(journal.cards.map((card) => ({ ...card, mt5_ticket: null })))).toContain('an exit fact is MetaTrader\'s: it needs the deal\'s ticket')
    expect(messagesOf(journal.cards)).toEqual([])
  })
})
