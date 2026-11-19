import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard, restoreCard } from '../repository/deleted-cards.ts'
import { entryTriggersOfCards, listAllEntryTriggers, recordEntryTrigger } from '../repository/entry-triggers.ts'
import { makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0076 across a backup and a restore** (HOUG-1, D-1024): what brought him in is what he said at the result, so a
 * restore brings each row back exactly; a file from before 0076 restores with none, never back-filled; a card in the bin
 * keeps its row. Red-proof against this file alone: `putBackCardFacts` without its `entry_triggers` line (the round trip
 * came back empty).
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-19T22:00:00+03:30')
const AT = '2026-11-19T10:15:00+03:30'

function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari 25K' }))
  const plan = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: '2026-11-19' }), BY_OWNER)
  const bored = createCard(temp.db, makeTradeCard(account.id, { occurred_at: '2026-11-19T10:05:00+03:30', mt5_ticket: 'DEAL:7001' }), BY_OWNER)
  const clear = createCard(temp.db, makeTradeCard(account.id, { occurred_at: '2026-11-19T10:30:00+03:30', mt5_ticket: 'DEAL:7002' }), BY_OWNER)
  recordEntryTrigger(temp.db, { card_id: bored.id, account_id: account.id, entry_trigger: 'BOREDOM', answered_at: AT })
  recordEntryTrigger(temp.db, { card_id: clear.id, account_id: account.id, entry_trigger: 'CLEAR_SETUP', answered_at: AT })
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, plan, bored, backUp, restore }
}

const rewrite = (directory: string, change: (file: Record<string, unknown>) => Record<string, unknown>): void => {
  const file = path.join(directory, 'journal.json')
  fs.writeFileSync(file, JSON.stringify(change(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)))
}

describe('0076 across a restore', () => {
  it('comes back exactly — and none for a trade answered since', () => {
    const { account, backUp, restore } = journal()
    const before = listAllEntryTriggers(temp.db)
    expect(before).toHaveLength(2)
    const { name } = backUp()
    const later = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:7003' }), BY_OWNER)
    recordEntryTrigger(temp.db, { card_id: later.id, account_id: account.id, entry_trigger: 'LONG_WAIT', answered_at: AT })

    restore(name)

    expect(listAllEntryTriggers(temp.db)).toEqual(before)
    expect(entryTriggersOfCards(temp.db, [later.id])).toEqual(new Map())
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a file from before 0076 with none — never back-filled', () => {
    const { bored, backUp, restore } = journal()
    const stored = backUp()
    rewrite(stored.directory, (file) => Object.fromEntries(Object.entries(file).filter(([key]) => key !== 'entry_triggers')))
    expect(BackupSchema.safeParse(JSON.parse(fs.readFileSync(path.join(stored.directory, 'journal.json'), 'utf8'))).success).toBe(true)

    restore(stored.name)

    expect(listAllEntryTriggers(temp.db)).toEqual([])
    expect(entryTriggersOfCards(temp.db, [bored.id])).toEqual(new Map())
  })

  it('keeps a trade in the bin with its answer, through the backup and back out of the bin', () => {
    const { bored, backUp, restore } = journal()
    deleteCard(temp.db, bored.id, AT)
    const { name } = backUp()
    restore(name)
    expect(entryTriggersOfCards(temp.db, [bored.id])).toEqual(new Map([[bored.id, 'BOREDOM']]))
    restoreCard(temp.db, bored.id)
    expect(entryTriggersOfCards(temp.db, [bored.id])).toEqual(new Map([[bored.id, 'BOREDOM']]))
  })
})

describe('the pre-flight refuses a damaged list before anything is touched', () => {
  const accepted = (change: (rows: Record<string, unknown>[], plan: string, typed: string) => Record<string, unknown>[]): boolean => {
    const { account, plan, backUp } = journal()
    const typed = createCard(temp.db, makeTradeCard(account.id, { occurred_at: '2026-11-19T11:00:00+03:30' }), BY_OWNER)
    const stored = backUp()
    rewrite(stored.directory, ({ entry_triggers: rows, ...rest }) => ({ ...rest, entry_triggers: change(rows as Record<string, unknown>[], plan.id, typed.id) }))
    return BackupSchema.safeParse(JSON.parse(fs.readFileSync(path.join(stored.directory, 'journal.json'), 'utf8'))).success
  }
  const first = (over: (row: Record<string, unknown>, plan: string, typed: string) => Record<string, unknown>) =>
    (rows: Record<string, unknown>[], plan: string, typed: string) => rows.map((row, index) => (index === 0 ? over(row, plan, typed) : row))

  it.each([
    ['one trade twice', (rows: Record<string, unknown>[]) => [...rows, rows[0] ?? {}]],
    ['a card the file does not hold', first((row) => ({ ...row, card_id: '00000000-0000-4000-8000-000000000000' }))],
    ['a card of a kind never asked (a #plan)', first((row, plan) => ({ ...row, card_id: plan }))],
    ['a trade he typed, which MetaTrader does not hold (the route’s rule)', first((row, _plan, typed) => ({ ...row, card_id: typed }))],
    ['another account’s trade', first((row) => ({ ...row, account_id: '00000000-0000-4000-8000-000000000000' }))],
    ['an answer that is not one of the six', first((row) => ({ ...row, entry_trigger: 'BORED' }))],
  ])('%s', (_name, change) => {
    expect(accepted(change)).toBe(false)
  })

  it('takes the list as it was written', () => {
    expect(accepted((rows) => rows)).toBe(true)
  })
})
