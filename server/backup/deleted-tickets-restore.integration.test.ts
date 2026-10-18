import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { listRemovedTickets } from '../repository/card-batch.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard, deleteCardPermanently } from '../repository/deleted-cards.ts'
import { listAllDeletedTickets } from '../repository/deleted-tickets.ts'
import { makeAccount, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **A destroyed card's ticket across a backup and a restore** (`deleted_card_tickets`, 0022; 5L-B). Left out of
 * `journal.json`, a restore would forget that he removed the card — and the automatic recording, which asks nobody,
 * would write it back on its next look.
 *
 * Red-proofs, each run against this file alone (two): the table left out of the export; left out of the restore —
 * each turned a case below red.
 */
const NOW = new Date('2026-10-27T10:00:00+03:30')
const AT = '2026-10-12T12:16:38+03:30'

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

/** One trade the sync wrote, deleted and then destroyed. */
function destroyed(ticket = 'DEAL:342040905') {
  const account = createAccount(temp.db, makeAccount())
  const card = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: ticket }), { by: 'owner' })
  deleteCard(temp.db, card.id, AT)
  deleteCardPermanently(temp.db, temp.mediaRoot, card.id)
  return { account, row: { account_id: account.id, kind: 'TRADE' as const, mt5_ticket: ticket, card_id: card.id, deleted_at: AT } }
}

describe('a destroyed card’s ticket across a restore', () => {
  it('is carried by a backup and comes back exactly; one written after the backup is gone', () => {
    const { account, row } = destroyed()
    expect(exportJournal(temp.db, NOW).deleted_card_tickets).toEqual([row])
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name

    const later = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:342040999' }), { by: 'owner' })
    deleteCard(temp.db, later.id, AT)
    deleteCardPermanently(temp.db, temp.mediaRoot, later.id)
    expect(listAllDeletedTickets(temp.db)).toHaveLength(2)

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)

    expect(listAllDeletedTickets(temp.db)).toEqual([row])
    expect(listRemovedTickets(temp.db, account.id)).toMatchObject([{ mt5_ticket: 'DEAL:342040905', destroyed: true }])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('a backup from before 0022 holds no such list and still reads; a damaged one is refused by name', () => {
    const { row } = destroyed()
    const { deleted_card_tickets, ...before0022 } = exportJournal(temp.db, NOW)
    expect(deleted_card_tickets).toHaveLength(1)
    expect(BackupSchema.safeParse(before0022).success).toBe(true)

    const issuesOf = (backup: unknown): string[] => {
      const parsed = BackupSchema.safeParse(backup)
      return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)
    }
    expect(issuesOf({ ...before0022, deleted_card_tickets: [row, row] })).toEqual([
      'the destroyed card’s ticket DEAL:342040905 is in this backup twice — this backup is damaged',
    ])
    const stray = '9d2e3f40-5b6c-4d7e-8f90-a1b2c3d4e5f6'
    expect(issuesOf({ ...before0022, deleted_card_tickets: [{ ...row, account_id: stray }] })).toEqual([
      `the destroyed card’s ticket DEAL:342040905 belongs to account ${stray}, which is not in this backup`,
    ])
    expect(BackupSchema.safeParse({ ...before0022, deleted_card_tickets: [{ ...row, mt5_ticket: '342040905' }] }).success).toBe(false)
  })
})
