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
 * **0071 across a backup and a restore** (PLAYS-1C, D-1002): a risk typed afterwards rides with its trade's row, its
 * moment with it — a restore inserts, so the trigger that keeps it final is never in the way; a file from before 0071
 * restores with both NULL — "not typed", never a risk; a file that puts one on another kind, or one without the other,
 * is refused before anything is touched. Red-proof, against this file alone: `assertTypedRiskIsWhole` taken out of the
 * row's refinement — the amount without its moment was accepted.
 */
const NOW = new Date(2026, 10, 14, 14, 30)
const AT = '2026-11-14T14:02:05+03:30'
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

function journal() {
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: 53_238_766 })).id
  const trade = createCard(temp.db, makeTradeCard(account, { mt5_ticket: 'DEAL:342074340' }), BY_OWNER)
  // As the writer leaves it (a create may not carry one — `assertCreateAllowed`); the restore below inserts it whole.
  temp.db.prepare('UPDATE cards SET risk_typed_minor = 5000, risk_typed_at = ? WHERE id = ?').run(AT, trade.id)
  const note = createCard(temp.db, makeCard(account, { body: 'No stop on the 10:42 short — risk typed afterwards.' }), BY_OWNER)
  const typed = () => listAllCards(temp.db).filter((card) => card.id === trade.id).map((card) => [card.risk_typed_minor, card.risk_typed_at])
  return { trade, note, typed }
}

describe('0071 across a restore', () => {
  it('comes back exactly', () => {
    const { typed } = journal()
    const { name } = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
    expect(typed()).toEqual([[5_000, AT]])
  })

  it('restores a file from before 0071 with both NULL', () => {
    const { typed } = journal()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> & { cards: Record<string, unknown>[] }
    const before0071 = { ...backup, cards: backup.cards.map((card) => Object.fromEntries(Object.entries(card).filter(([column]) => !column.startsWith('risk_typed_')))) }
    expect(BackupSchema.safeParse(before0071).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0071))
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(typed()).toEqual([[null, null]])
  })

  it('refuses a file that puts a typed risk on a card that is not a #trade, or holds one without the other', () => {
    const { note, trade } = journal()
    const backup = exportJournal(temp.db, NOW)
    const onANote = { ...backup, cards: backup.cards.map((card) => (card.id === note.id ? { ...card, risk_typed_minor: 5_000, risk_typed_at: AT } : card)) }
    expect(BackupSchema.safeParse(onANote).success).toBe(false)
    const noMoment = { ...backup, cards: backup.cards.map((card) => (card.id === trade.id ? { ...card, risk_typed_at: null } : card)) }
    expect(BackupSchema.safeParse(noMoment).success).toBe(false)
    const noAmount = { ...backup, cards: backup.cards.map((card) => (card.id === trade.id ? { ...card, risk_typed_minor: null } : card)) }
    expect(BackupSchema.safeParse(noAmount).success).toBe(false)
    expect(BackupSchema.safeParse(backup).success).toBe(true)
  })
})
