import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard, restoreCard } from '../repository/deleted-cards.ts'
import { contextAnswersOfCards, listAllContextAnswers, recordContextAnswers } from '../repository/trade-context.ts'
import { makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0060 across a backup and a restore** (SMB7-B, D-935): a trade's five answers are what he said at the time, so a
 * restore brings each set back exactly — «نمی‌دانم» and a skip as stored; a file from before 0060 restores with none,
 * and nothing asks or fills them afterwards (never back-filled). A card in the bin keeps its set. Red-proof against this
 * file alone: `putBackCardFacts` without its second line (the round trip came back empty).
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-04T22:00:00+03:30')
const AT = '2026-11-04T10:15:00+03:30'

function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari 25K' }))
  const plan = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: '2026-11-04' }), BY_OWNER)
  const asked = createCard(temp.db, makeTradeCard(account.id, { occurred_at: '2026-11-04T10:05:00+03:30', mt5_ticket: 'DEAL:7001' }), BY_OWNER)
  const skipped = createCard(temp.db, makeTradeCard(account.id, { occurred_at: '2026-11-04T10:30:00+03:30', mt5_ticket: 'DEAL:7002' }), BY_OWNER)
  recordContextAnswers(temp.db, { card_id: asked.id, account_id: account.id, fresh_move: 'NO', volume: 'YES', institutions: 'UNKNOWN', catalyst: 'SKIPPED', strength: 'SKIPPED', answered_at: AT })
  recordContextAnswers(temp.db, { card_id: skipped.id, account_id: account.id, fresh_move: 'SKIPPED', volume: 'SKIPPED', institutions: 'SKIPPED', catalyst: 'SKIPPED', strength: 'SKIPPED', answered_at: AT })
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, plan, asked, skipped, backUp, restore }
}

const rewrite = (directory: string, change: (file: Record<string, unknown>) => Record<string, unknown>): void => {
  const file = path.join(directory, 'journal.json')
  fs.writeFileSync(file, JSON.stringify(change(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)))
}

describe('0060 across a restore', () => {
  it('comes back exactly: each set as written, «نمی‌دانم» and a skip as stored — and none for a trade asked since', () => {
    const { account, backUp, restore } = journal()
    const before = listAllContextAnswers(temp.db)
    expect(before).toHaveLength(2)
    const { name } = backUp()
    const later = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:7003' }), BY_OWNER)
    recordContextAnswers(temp.db, { card_id: later.id, account_id: account.id, fresh_move: 'YES', volume: 'YES', institutions: 'YES', catalyst: 'YES', strength: 'YES', answered_at: AT })

    restore(name)

    expect(listAllContextAnswers(temp.db)).toEqual(before)
    expect(contextAnswersOfCards(temp.db, [later.id])).toEqual([])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a file from before 0060 with no answers — never back-filled', () => {
    const { asked, backUp, restore } = journal()
    const stored = backUp()
    rewrite(stored.directory, (file) => Object.fromEntries(Object.entries(file).filter(([key]) => key !== 'trade_context_answers')))
    expect(BackupSchema.safeParse(JSON.parse(fs.readFileSync(path.join(stored.directory, 'journal.json'), 'utf8'))).success).toBe(true)

    restore(stored.name)

    expect(listAllContextAnswers(temp.db)).toEqual([])
    expect(contextAnswersOfCards(temp.db, [asked.id])).toEqual([])
  })

  it('keeps a trade in the bin with its answers, through the backup and back out of the bin', () => {
    const { asked, backUp, restore } = journal()
    const before = contextAnswersOfCards(temp.db, [asked.id])
    deleteCard(temp.db, asked.id, AT)
    const { name } = backUp()
    restore(name)
    expect(contextAnswersOfCards(temp.db, [asked.id])).toEqual(before)
    restoreCard(temp.db, asked.id)
    expect(contextAnswersOfCards(temp.db, [asked.id])).toEqual(before)
  })
})

describe('the pre-flight refuses a damaged list before anything is touched', () => {
  /** Whether the file, its list changed so, still reads as a backup. */
  const accepted = (change: (rows: Record<string, unknown>[], plan: string, typed: string) => Record<string, unknown>[]): boolean => {
    const { account, plan, backUp } = journal()
    const typed = createCard(temp.db, makeTradeCard(account.id, { occurred_at: '2026-11-04T11:00:00+03:30' }), BY_OWNER)
    const stored = backUp()
    rewrite(stored.directory, ({ trade_context_answers: rows, ...rest }) => ({ ...rest, trade_context_answers: change(rows as Record<string, unknown>[], plan.id, typed.id) }))
    return BackupSchema.safeParse(JSON.parse(fs.readFileSync(path.join(stored.directory, 'journal.json'), 'utf8'))).success
  }

  it.each([
    ['one trade twice', (rows: Record<string, unknown>[]) => [...rows, rows[0] ?? {}]],
    ['a card the file does not hold', (rows: Record<string, unknown>[]) => rows.map((row, index) => (index === 0 ? { ...row, card_id: '00000000-0000-4000-8000-000000000000' } : row))],
    ['a card of a kind never asked (a #plan)', (rows: Record<string, unknown>[], plan: string) => rows.map((row, index) => (index === 0 ? { ...row, card_id: plan } : row))],
    ['a trade he typed, which MetaTrader does not hold (the route’s rule)', (rows: Record<string, unknown>[], _plan: string, typed: string) => rows.map((row, index) => (index === 0 ? { ...row, card_id: typed } : row))],
    ['another account’s trade', (rows: Record<string, unknown>[]) => rows.map((row, index) => (index === 0 ? { ...row, account_id: '00000000-0000-4000-8000-000000000000' } : row))],
    ['an answer after a skip', (rows: Record<string, unknown>[]) => rows.map((row, index) => (index === 0 ? { ...row, volume: 'SKIPPED', institutions: 'YES' } : row))],
    ['an unanswered question as null', (rows: Record<string, unknown>[]) => rows.map((row, index) => (index === 0 ? { ...row, strength: null } : row))],
  ])('%s', (_name, change) => {
    expect(accepted(change)).toBe(false)
  })

  it('takes the list as it was written', () => {
    expect(accepted((rows) => rows)).toBe(true)
  })
})
