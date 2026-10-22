import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { addDayEnd, listAllDayEnds } from '../repository/day-ends.ts'
import { markMissed, setHypoOutcome } from '../repository/plan-missed.ts'
import { cardBefore0043 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard, makeResultCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0043 across a backup and a restore** (GREEN-3, D-683…): the ended days cascade with the account, and the plans' and
 * results' new columns ride on the cards — a backup that left any out would lose it at the first restore. A file from
 * before 0043 holds no ended day and no new column, and restores with none.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-27T10:00:00+03:30')
const DAY = '2026-10-21'

function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'FeneFX' }))
  const ends = [
    addDayEnd(temp.db, { id: testId('end'), account_id: account.id, broker_day: '2026-10-20', ended_at: '2026-10-20T11:00:00.000Z', ended_by: 'MOOD_GATE', end_note: null }),
    addDayEnd(temp.db, { id: testId('end'), account_id: account.id, broker_day: DAY, ended_at: `${DAY}T08:00:00.000Z`, ended_by: 'TWO_TRADES', end_note: 'دو اجرای تمیز' }),
  ]
  const plan = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, entry_type: 'FIRST_TOUCH' }), BY_OWNER)
  markMissed(temp.db, plan.id, { utc: `${DAY}T07:05:00.000Z`, withOffset: `${DAY}T10:35:00+03:30` }, BY_OWNER)
  setHypoOutcome(temp.db, plan.id, 'AMBIGUOUS', `${DAY}T07:20:00.000Z`)
  const result = createCard(temp.db, makeResultCard(account.id, { day: DAY, exit_why: 'FEAR' }), BY_OWNER)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, ends, plan: getCard(temp.db, plan.id), result, backUp, restore }
}

describe('0043 across a restore', () => {
  it('comes back exactly: an end written after the backup is gone, and the plan and result keep their new columns', () => {
    const { account, ends, plan, result, backUp, restore } = journal()
    const { name } = backUp()
    addDayEnd(temp.db, { id: testId('end'), account_id: account.id, broker_day: '2026-10-22', ended_at: '2026-10-22T08:00:00.000Z', ended_by: 'MANUAL', end_note: null })

    restore(name)

    expect(listAllDayEnds(temp.db)).toEqual(ends)
    expect(getCard(temp.db, plan?.id ?? '')).toMatchObject({ entry_type: 'FIRST_TOUCH', missed_at: `${DAY}T07:05:00.000Z`, hypo_outcome: 'AMBIGUOUS', hypo_at: `${DAY}T07:20:00.000Z` })
    expect(getCard(temp.db, result.id)).toMatchObject({ exit_why: 'FEAR' })
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a backup from before 0043 with no ended day and no new column', () => {
    const { plan, backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { day_ends, cards, ...rest } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect((day_ends as unknown[]).length).toBe(2)
    const before0043 = { ...rest, cards: (cards as Record<string, unknown>[]).map((card) => cardBefore0043(card)) }
    expect(BackupSchema.safeParse(before0043).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0043))

    restore(stored.name)

    expect(listAllDayEnds(temp.db)).toEqual([])
    expect(getCard(temp.db, plan?.id ?? '')).toMatchObject({ entry_type: null, missed_at: null, hypo_outcome: null, hypo_at: null })
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses a file with one end id twice, one day ended twice, an end of an account it does not hold, or a reason not of the six', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [first, second] = backup.day_ends ?? []
    if (first === undefined || second === undefined) throw new Error('the journal above holds two ended days')
    expect(BackupSchema.safeParse({ ...backup, day_ends: [first, first] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, day_ends: [first, { ...second, broker_day: first.broker_day }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, day_ends: [{ ...first, account_id: testId('ghost') }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, day_ends: [{ ...first, ended_by: 'BORED' }] }).success).toBe(false)
  })
})
