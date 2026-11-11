import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { setShowOnChart } from '../repository/plan-chart.ts'
import { makeAccount, makeCard, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0065 across a backup and a restore** (PLAN-LINES-1, D-961; `data-integrity-reviewer`): «نمایش روی چارت» is a column
 * of the card and rides with it; a file from before 0065 restores with every card unmarked; a file that marks a card that
 * is not a #plan is refused before anything is touched.
 */
const NOW = new Date(2026, 10, 11, 12, 0)
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

function journal() {
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: 53_238_766 }))
  const plan = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN), BY_OWNER)
  const note = createCard(temp.db, makeCard(account.id, { body: 'London open' }), BY_OWNER)
  setShowOnChart(temp.db, plan.id, true)
  const marks = () => listAllCards(temp.db).map((card) => [card.id, card.show_on_chart])
  return { plan, note, marks }
}

describe('0065 across a restore', () => {
  it('comes back exactly: a mark taken off after the backup is on again', () => {
    const { plan, marks } = journal()
    const before = marks()
    const { name } = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    setShowOnChart(temp.db, plan.id, false)
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
    expect(marks()).toEqual(before)
    expect(listAllCards(temp.db).find((card) => card.id === plan.id)?.show_on_chart).toBe(1)
  })

  it('restores a file from before 0065 with every card unmarked', () => {
    journal()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> & { cards: Record<string, unknown>[] }
    const before0065 = { ...backup, cards: backup.cards.map((card) => Object.fromEntries(Object.entries(card).filter(([column]) => column !== 'show_on_chart'))) }
    expect(BackupSchema.safeParse(before0065).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0065))
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(listAllCards(temp.db).map((card) => card.show_on_chart)).toEqual([0, 0])
  })

  it('refuses a file that marks a card that is not a #plan', () => {
    const { note } = journal()
    const backup = exportJournal(temp.db, NOW)
    expect(BackupSchema.safeParse(backup).success).toBe(true)
    const marked = { ...backup, cards: backup.cards.map((card) => (card.id === note.id ? { ...card, show_on_chart: 1 } : card)) }
    expect(BackupSchema.safeParse(marked).success).toBe(false)
  })
})
