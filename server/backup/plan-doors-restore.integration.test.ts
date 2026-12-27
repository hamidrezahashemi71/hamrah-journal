import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema, type Backup } from '../../shared/schemas/backup.ts'
import type { OutsideCard } from '../../shared/schemas/outside-card.ts'
import type { PlanInboxRow } from '../../shared/schemas/plan-inbox.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { listAllOutsideCards, putBackOutsideCard } from '../repository/outside-cards.ts'
import { listAllPlanDoors, setDoorSwitch } from '../repository/plan-door-accounts.ts'
import { listAllInboxRows, putBackInboxRow } from '../repository/plan-inbox.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0098's three tables across a backup and a restore** (SCAN-2, D-1261): the doors, the cards born from outside text and the
 * plan folder's files come back as they stood — **a refused file's row too, which no account's delete takes**
 * (data-integrity-reviewer's SEVERE, 2026-12-27) — and a file from before 0098 restores with none of them.
 *
 * Red-proofs, against this file alone: `plan_inbox` not emptied before the put-back; `planDoorIssues` skipped.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-12-27T12:00:00+03:30')
const AT = '2026-12-27T08:30:00.000Z'
const SHA = 'b2'.repeat(32)
const NOBODY = '00000000-0000-4000-8000-999999999999'

function journal() {
  const mine = createAccount(temp.db, makeAccount({ name: 'FundedNext', mt5_account_number: 53_270_668 }))
  const other = createAccount(temp.db, makeAccount({ name: 'Alpari', mt5_account_number: 96_440 }))
  const plan = createCard(temp.db, makeCard(mine.id, { kind: 'PLAN' }), BY_OWNER)
  const note = createCard(temp.db, makeCard(mine.id, { kind: 'NOTE', timeframe: null }), BY_OWNER)
  setDoorSwitch(temp.db, mine.id, { door: 'pastes', on: true, consent: { version: 1, at: AT } })
  setDoorSwitch(temp.db, mine.id, { door: 'files', on: true, consent: { version: 1, at: AT, folder: 'D:\\ژورنال\\plan-inbox' } })
  setDoorSwitch(temp.db, mine.id, { door: 'files', on: false })
  const outside: OutsideCard = {
    card_id: plan.id, source: 'PLAN_FILE', format_version: 2, scan_id: null, block_sha256: SHA, read_written_broker: '2026-12-27 09:58:45', read_tick_broker: null,
    m1_closed_broker: null, m5_closed_broker: null, chat_clock: '2026-12-27T11:29:10+03:30', age_seconds: 75, seen_at: AT,
  }
  putBackOutsideCard(temp.db, outside)
  const taken: PlanInboxRow = {
    file_name: 'plan-20261227-100000-XAUUSD.txt', size_bytes: 400, mtime_ms: 1_798_000_000_000, block_sha256: SHA, state: 'TAKEN', refusal: null, age_seconds: 75, seen_at: AT, card_id: plan.id, account_id: mine.id,
  }
  const refused: PlanInboxRow = { ...taken, file_name: 'plan-20261227-100500-XAUUSD.txt', state: 'REFUSED', refusal: 'line 3: not a price', block_sha256: null, age_seconds: null, card_id: null, account_id: null }
  putBackInboxRow(temp.db, taken)
  putBackInboxRow(temp.db, refused)
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const all = () => ({ doors: listAllPlanDoors(temp.db), outside: listAllOutsideCards(temp.db), inbox: listAllInboxRows(temp.db) })
  return { mine, other, plan, note, outside, taken, refused, restore, backUp, all }
}

describe('0098 across a restore', () => {
  it('comes back as it stood, the refused file with no account included — with the journal still holding every row', () => {
    const { outside, taken, refused, restore, backUp, all } = journal()
    const before = all()
    expect(before).toMatchObject({ outside: [outside], inbox: [taken, refused] })
    expect(before.doors).toHaveLength(1)
    restore(backUp().name)
    expect(all()).toEqual(before)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('is replaced, not added to: a file refused since the backup is gone after it', () => {
    const { refused, restore, backUp, all } = journal()
    const [before, { name }] = [all(), backUp()]
    putBackInboxRow(temp.db, { ...refused, file_name: 'plan-20261227-110000-SPX500.txt' })
    restore(name)
    expect(all()).toEqual(before)
  })

  it('restores a file from before 0098, its three keys absent, with every door off and no record — the journal’s own rows gone', () => {
    const { restore, backUp, all } = journal()
    const old = backUp()
    const file = path.join(old.directory, 'journal.json')
    const held = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    fs.writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(held).filter(([key]) => !['plan_door_accounts', 'outside_cards', 'plan_inbox'].includes(key)))))
    expect(all().inbox).toHaveLength(2)
    restore(old.name)
    expect(all()).toEqual({ doors: [], outside: [], inbox: [] })
  })

  it('a restore that fails after the folder’s table was emptied leaves every row as it was', () => {
    const { restore, backUp, all } = journal()
    const [before, { name }] = [all(), backUp()]
    // Stops at the second file: the table is emptied and one row is back by then.
    temp.db.exec("CREATE TEMP TRIGGER stops BEFORE INSERT ON main.plan_inbox WHEN new.state = 'REFUSED' BEGIN SELECT RAISE(ABORT, 'stopped here'); END")
    expect(() => restore(name)).toThrow('stopped here')
    expect(all()).toEqual(before)
  })
})

describe('the pre-flight', () => {
  const refuses = (backup: Backup, change: Partial<Backup>): boolean => !BackupSchema.safeParse({ ...backup, ...change }).success

  it('takes the journal’s own rows, and refuses each key twice and each account or card the file does not hold', () => {
    const { other, note, outside, taken, refused } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [door] = backup.plan_door_accounts ?? []
    if (door === undefined) throw new Error('the journal above holds one')
    expect(refuses(backup, {})).toBe(false)
    expect(refuses(backup, { plan_door_accounts: [door, door] })).toBe(true)
    expect(refuses(backup, { plan_door_accounts: [{ ...door, account_id: NOBODY }] })).toBe(true)
    expect(refuses(backup, { outside_cards: [outside, outside] })).toBe(true)
    expect(refuses(backup, { outside_cards: [{ ...outside, card_id: NOBODY }] })).toBe(true)
    expect(refuses(backup, { plan_inbox: [{ ...taken, account_id: NOBODY, card_id: null }] })).toBe(true)
    expect(refuses(backup, { plan_inbox: [{ ...taken, card_id: NOBODY }] })).toBe(true)
    // One name, two accounts: the key is the name alone.
    expect(refuses(backup, { plan_inbox: [refused, { ...taken, file_name: refused.file_name }] })).toBe(true)
    // A card of another account than the file's.
    expect(refuses(backup, { plan_inbox: [{ ...taken, account_id: other.id }] })).toBe(true)
    // The partial index: one offered row a block — and SEEN_BEFORE is not one.
    const again = { ...taken, file_name: 'plan-20261227-101000-XAUUSD.txt', card_id: null }
    expect(refuses(backup, { plan_inbox: [taken, { ...again, state: 'LAPSED' }] })).toBe(true)
    expect(refuses(backup, { plan_inbox: [taken, { ...again, state: 'SEEN_BEFORE' }] })).toBe(false)
    // A block makes a plan; the scan log's own source may name another kind.
    expect(refuses(backup, { outside_cards: [{ ...outside, card_id: note.id }] })).toBe(true)
    expect(refuses(backup, { outside_cards: [{ ...outside, card_id: note.id, source: 'SCAN_LOG', scan_id: 'x' }] })).toBe(false)
  })
})
