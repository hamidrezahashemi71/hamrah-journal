import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { listOffsets, putBackOffset, recordOffset } from '../repository/broker-clock-offsets.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **A restore never loses the broker clock's history** (`data-integrity-reviewer`, SEVERE, 23B-3; D-351).
 *
 * A restore replaces every account, and `broker_clock_offsets` cascades with them. The measurements are what place a
 * deal from before Alpari's clock change (D-348) — and a past broker day cannot be measured again. So the backup carries
 * them, and a restore also keeps the journal's own for every account it puts back: a backup taken before a measurement
 * existed must not be able to erase it.
 */

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const NOW = new Date('2026-10-27T10:00:00+03:30')
const HIS_LOGIN = 53_196_379

function journal() {
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: HIS_LOGIN, opened_on: '2026-10-06' }))
  const measure = (broker_day: string, offset_minutes: number) =>
    recordOffset(temp.db, { account_id: account.id, login: HIS_LOGIN, broker_day, offset_minutes, measured_at: `${broker_day}T12:00:00+03:30` })
  const kept = () => listOffsets(temp.db, account.id).map((row) => [row.broker_day, row.offset_minutes, row.noticed_at])
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, measure, kept, backUp, restore }
}

describe('the broker clock’s history across a restore', () => {
  it('is carried by a backup, noticed_at included', () => {
    const { account, measure } = journal()
    measure('2026-10-23', 180)
    temp.db.prepare('UPDATE broker_clock_offsets SET noticed_at = ?').run('2026-10-26T09:00:00+03:30')
    expect(exportJournal(temp.db, NOW).broker_clock_offsets).toEqual([{
      account_id: account.id, login: HIS_LOGIN, broker_day: '2026-10-23', offset_minutes: 180,
      measured_at: '2026-10-23T12:00:00+03:30', noticed_at: '2026-10-26T09:00:00+03:30',
    }])
  })

  /** The backup's own rows come back — here the journal has lost them, so only the backup can return them. */
  it('comes back from the backup', () => {
    const { measure, kept, backUp, restore } = journal()
    measure('2026-10-08', 180)
    measure('2026-10-23', 180)
    const name = backUp()
    temp.db.prepare('DELETE FROM broker_clock_offsets').run()
    restore(name)
    expect(kept()).toEqual([['2026-10-08', 180, null], ['2026-10-23', 180, null]])
  })

  /** His case: the +03:00 history, a backup from before it existed, and a restore after the clock moved. */
  it('keeps the journal’s own measurements when the backup predates them', () => {
    const { measure, kept, backUp, restore } = journal()
    const name = backUp()
    measure('2026-10-23', 180)
    measure('2026-10-26', 120)
    restore(name)
    expect(kept()).toEqual([['2026-10-23', 180, null], ['2026-10-26', 120, null]])
  })

  it('goes with an account the restored backup does not hold', () => {
    const { name, other } = (() => {
      const first = journal()
      const backup = first.backUp()
      const second = createAccount(temp.db, makeAccount({ name: 'Second', mt5_account_number: 61_000_001 }))
      recordOffset(temp.db, { account_id: second.id, login: 61_000_001, broker_day: '2026-10-23', offset_minutes: 120, measured_at: '2026-10-23T12:00:00+03:30' })
      return { name: backup, other: second }
    })()
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
    expect(listOffsets(temp.db, other.id)).toEqual([])
  })

  it('never writes one measurement twice — the backup’s and the journal’s are one row', () => {
    const { measure, kept, backUp, restore } = journal()
    measure('2026-10-23', 180)
    restore(backUp())
    expect(kept()).toEqual([['2026-10-23', 180, null]])
  })

  /** He dismissed the clock-change notice after the backup was taken: the restore must not show it to him again. */
  it('keeps a notice he dismissed after the backup was taken', () => {
    const { measure, kept, backUp, restore } = journal()
    measure('2026-10-26', 120)
    const name = backUp()
    temp.db.prepare('UPDATE broker_clock_offsets SET noticed_at = ?').run('2026-10-27T08:00:00+03:30')
    restore(name)
    expect(kept()).toEqual([['2026-10-26', 120, '2026-10-27T08:00:00+03:30']])
  })

  it('still refuses a measurement that breaks the table’s rules on the way back', () => {
    const { account } = journal()
    expect(() => {
      putBackOffset(temp.db, {
        account_id: account.id, login: HIS_LOGIN, broker_day: '2026-10-23', offset_minutes: 190,
        measured_at: '2026-10-23T12:00:00+03:30', noticed_at: null,
      })
    }).toThrow()
  })
})

describe('the backup validator and the clock’s history', () => {
  const account = makeAccount()
  const row = {
    account_id: account.id, login: HIS_LOGIN, broker_day: '2026-10-23', offset_minutes: 180,
    measured_at: '2026-10-23T12:00:00+03:30', noticed_at: null,
  }
  const file = (offsets: unknown[] | undefined) => ({
    format_version: 1, created_at: '2026-10-27T10:00:00+03:30', accounts: [account], cards: [], card_images: [],
    ...(offsets === undefined ? {} : { broker_clock_offsets: offsets }),
  })

  it('reads a file written before the history existed', () => {
    expect(BackupSchema.safeParse(file(undefined)).success).toBe(true)
  })

  it('refuses a measurement of an account the file does not hold', () => {
    expect(BackupSchema.safeParse(file([{ ...row, account_id: '0b9e9bb5-3f45-4a6d-9a51-6d1d5f1f6a10' }])).success).toBe(false)
  })

  it('refuses one measurement twice', () => {
    expect(BackupSchema.safeParse(file([row, { ...row, measured_at: '2026-10-23T13:00:00+03:30' }])).success).toBe(false)
  })
})
