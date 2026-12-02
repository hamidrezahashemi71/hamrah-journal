import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema, type Backup } from '../../shared/schemas/backup.ts'
import type { DayPause } from '../../shared/schemas/day-pause.ts'
import { countAccountChildren } from '../repository/account-child-counts.ts'
import { createAccount, deleteAccount } from '../repository/accounts.ts'
import { addDayEnd } from '../repository/day-ends.ts'
import { addPause, endPause, listAllPauses } from '../repository/day-pauses.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0088 across a backup and a restore** (PAUSE-1, D-1119; plan §6.2 I9): his pauses cascade with the account, so a backup
 * that left them out would lose them at the first restore. The file is refused, before anything is touched, for what the
 * table would refuse mid-restore — an overlap by effective ends, a pause still in force at a stop of its account — and
 * never for what a valid journal holds (data-integrity-reviewer, 2026-12-02: the pair in either order; a pause that begins
 * after a stop on a clock stepped back).
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-12-02T23:00:00+03:30')
const DAY = '2026-12-02'

function pause(accountId: string, from: string, to: string, extra: Partial<DayPause> = {}): DayPause {
  return { id: testId('pause'), account_id: accountId, broker_day: DAY, paused_at: `${DAY}T${from}:00.000Z`, span: 'TIMED', ends_at: `${DAY}T${to}:00.000Z`, ended_at: null, ended_by: null, ...extra }
}

/** His day on the active account: A 14:00 → 15:00 cut short at 14:10, B 14:20 → 14:40, and an open pause his stop ended at 16:00. */
function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 }))
  const other = createAccount(temp.db, makeAccount({ name: 'FeneFx-Old', mt5_account_number: 53_196_379 }))
  const pauses = [
    addPause(temp.db, pause(account.id, '12:00', '13:00', { ended_at: `${DAY}T12:10:00.000Z`, ended_by: 'OWNER' })),
    addPause(temp.db, pause(account.id, '12:20', '12:40')),
    addPause(temp.db, pause(account.id, '13:30', '22:00', { span: 'UNTIL_RESUMED', ended_at: `${DAY}T14:00:00.000Z`, ended_by: 'DAY_END' })),
    addPause(temp.db, pause(other.id, '12:05', '12:35')),
  ]
  addDayEnd(temp.db, { id: testId('end'), account_id: account.id, broker_day: DAY, ended_at: `${DAY}T14:00:00.000Z`, ended_by: 'MANUAL', end_note: null })
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, other, pauses, backUp, restore }
}

const refusal = (backup: Backup): string[] => {
  const parsed = BackupSchema.safeParse(backup)
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)
}

describe('0088 across a restore', () => {
  it('comes back exactly, in the order they began — a pause written after the backup is gone', () => {
    const { account, pauses, backUp, restore } = journal()
    const { name } = backUp()
    addPause(temp.db, pause(account.id, '15:00', '15:15'))

    restore(name)

    expect(listAllPauses(temp.db)).toEqual([...pauses].sort((a, b) => a.account_id.localeCompare(b.account_id) || a.paused_at.localeCompare(b.paused_at)))
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('two backups of one journal are byte-equal, and the list keeps its order whatever the instants\' form', () => {
    const { account } = journal()
    // The later one first: as text `…:00.500Z` sorts BEFORE `…:00Z` — by its instant it is after (the reviewer's pair).
    addPause(temp.db, { ...pause(account.id, '15:00', '15:15'), paused_at: `${DAY}T15:00:00.500Z` })
    addPause(temp.db, { ...pause(account.id, '15:00', '15:00'), paused_at: `${DAY}T15:00:00Z`, ends_at: `${DAY}T15:00:00.500Z` })
    const first = exportJournal(temp.db, NOW)
    expect(JSON.stringify(exportJournal(temp.db, NOW))).toBe(JSON.stringify(first))
    expect((first.day_pauses ?? []).filter((one) => one.account_id === account.id).map((one) => one.paused_at).slice(-2)).toEqual([`${DAY}T15:00:00Z`, `${DAY}T15:00:00.500Z`])
  })
})

describe('the file is refused, before anything is touched, for what the table would refuse', () => {
  it('two pauses of one account that overlap by their effective ends — named; the restore replaces nothing', () => {
    const { account, pauses, backUp, restore } = journal()
    const { name } = backUp()
    const backup = exportJournal(temp.db, NOW)
    const overlapping = (backup.day_pauses ?? []).map((one) => (one.id === pauses[1]?.id ? { ...one, paused_at: `${DAY}T12:05:00.000Z` } : one))
    expect(refusal({ ...backup, day_pauses: overlapping })).toEqual([`two pauses of one account overlap on ${DAY} — this backup is damaged`])
    expect(listAllPauses(temp.db).filter((one) => one.account_id === account.id)).toHaveLength(3)
    expect(() => restore(name)).not.toThrow() // the file on disk is the valid one
  })

  it('a pause nested in another, and two in it — each named (the sweep keeps every earlier pause not yet over)', () => {
    const { account } = journal()
    const backup = exportJournal(temp.db, NOW)
    const nested = [pause(account.id, '18:00', '20:00'), pause(account.id, '18:30', '18:40'), pause(account.id, '19:00', '19:10')]
    expect(refusal({ ...backup, day_pauses: [...(backup.day_pauses ?? []), ...nested] })).toEqual([
      `two pauses of one account overlap on ${DAY} — this backup is damaged`, `two pauses of one account overlap on ${DAY} — this backup is damaged`,
    ])
  })

  it('a pause still in force at a stop of its account', () => {
    const { pauses } = journal()
    const backup = exportJournal(temp.db, NOW)
    const unended = (backup.day_pauses ?? []).map((one) => (one.id === pauses[2]?.id ? { ...one, ended_at: null, ended_by: null } : one))
    expect(refusal({ ...backup, day_pauses: unended })).toEqual([`a pause of ${DAY} is still in force when ${DAY} was ended — this backup is damaged`])
  })

  it('an id twice, and a pause of an account the file does not hold', () => {
    const { pauses } = journal()
    const backup = exportJournal(temp.db, NOW)
    const first = pauses[1]
    if (first === undefined) throw new Error('no pause')
    expect(refusal({ ...backup, day_pauses: [...(backup.day_pauses ?? []), { ...first, paused_at: `${DAY}T18:00:00.000Z`, ends_at: `${DAY}T18:15:00.000Z` }] })).toEqual([`day_pauses contains ${first.id} twice — this backup is damaged`])
    const ghost = testId('ghost')
    expect(refusal({ ...backup, day_pauses: [...(backup.day_pauses ?? []), { ...first, id: testId('pause'), account_id: ghost, paused_at: `${DAY}T18:00:00.000Z`, ends_at: `${DAY}T18:15:00.000Z` }] }))
      .toEqual([`a pause of ${DAY} belongs to account ${ghost}, which is not in this backup`])
  })
})

describe('…and never for what a valid journal holds', () => {
  it('the reviewer\'s pair in the other file order; a pause that begins after a stop on a clock stepped back', () => {
    const { account } = journal()
    const backup = exportJournal(temp.db, NOW)
    expect(refusal({ ...backup, day_pauses: [...(backup.day_pauses ?? [])].reverse() })).toEqual([])
    // Written at 14:00:02 by a clock two seconds ahead; the stop, at 14:00:00 by the corrected clock, found nothing in force.
    const later = { ...pause(account.id, '14:00', '14:15'), paused_at: `${DAY}T14:00:02.000Z`, ends_at: `${DAY}T14:15:02.000Z` }
    expect(refusal({ ...backup, day_pauses: [...(backup.day_pauses ?? []), later] })).toEqual([])
  })

  it('a pause of no length — begun and ended in one millisecond — beside one that begins then, in either order', () => {
    const { account } = journal()
    const backup = exportJournal(temp.db, NOW)
    const empty = { ...pause(account.id, '18:00', '18:15'), ended_at: `${DAY}T18:00:00.000Z`, ended_by: 'OWNER' as const }
    const next = pause(account.id, '18:00', '18:30')
    expect(refusal({ ...backup, day_pauses: [...(backup.day_pauses ?? []), empty, next] })).toEqual([])
    expect(refusal({ ...backup, day_pauses: [...(backup.day_pauses ?? []), next, empty] })).toEqual([])
    addPause(temp.db, empty)
    addPause(temp.db, next) // the table takes the pair too
  })

  it('a pause his play cut short AFTER a stop his clock wrote earlier (stepped back): the stop left it, and so does the file', () => {
    const { other, pauses } = journal()
    expect(endPause(temp.db, pauses[3]?.id ?? '', `${DAY}T12:10:00.000Z`, 'OWNER')).toBe(true) // its 12:05 → 12:35 pause, his play at 12:10
    addDayEnd(temp.db, { id: testId('end'), account_id: other.id, broker_day: DAY, ended_at: `${DAY}T12:08:00.000Z`, ended_by: 'MANUAL', end_note: null })
    const backup = exportJournal(temp.db, NOW) // parsed on the way out: no issue
    expect(refusal(backup)).toEqual([])
    const uncut = (backup.day_pauses ?? []).map((one) => (one.account_id === other.id ? { ...one, ended_at: null, ended_by: null } : one))
    expect(refusal({ ...backup, day_pauses: uncut })).toEqual([`a pause of ${DAY} is still in force when ${DAY} was ended — this backup is damaged`])
  })
})

describe('the account\'s delete (rule 6)', () => {
  it('counts its pauses, and takes them — another account\'s stay', () => {
    const { account, other } = journal()
    expect(countAccountChildren(temp.db, account.id)).toMatchObject({ pauses: 3, day_ends: 1 })
    expect(deleteAccount(temp.db, temp.mediaRoot, account.id)).toMatchObject({ pauses: 3 })
    expect(listAllPauses(temp.db).map((one) => one.account_id)).toEqual([other.id])
  })
})
