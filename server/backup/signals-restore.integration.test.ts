import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { ContextProposalRow, Signal } from '../../shared/schemas/signal.ts'
import { createAccount } from '../repository/accounts.ts'
import { addContextProposal, listAllContextProposals } from '../repository/context-proposals.ts'
import { addSignal, listAllSignals } from '../repository/signals.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0052 across a backup and a restore** (SIG-A, D-856): the shadow signals and the 09:30 proposals cascade with the
 * account, so a backup that left them out would lose them at the first restore — and neither can be read again: the
 * context in force when a signal completed, and the morning's bars at 09:30, are of their moment. A file from before
 * 0052 holds none, and restores with none.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-31T16:00:00+03:30')
const minute = (hour: number, at: number): number => Date.UTC(2026, 9, 30, hour, at) / 1000

function journal() {
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: 96_938 }))
  const signal = (over: Partial<Signal>): Signal => ({
    id: testId('signal'), account_id: account.id, symbol: 'XAUUSD', signal_time: minute(10, 51), broker_day: '2026-10-30', side: 'LONG',
    e1_scaled: 4_161_815, sl_scaled: 4_155_245, tp_scaled: 4_174_954, atr_scaled: 6_570, price_scale: 1000, broker_offset_minutes: 120,
    context_in_force: 'NONE', news_blocked: null, status: 'SHADOW', detected_at: '2026-10-30T12:23:05+03:30', ...over,
  })
  const signals = [
    signal({}),
    signal({ id: testId('signal'), signal_time: minute(12, 45), side: 'SHORT', e1_scaled: 4_157_465, sl_scaled: 4_162_220, tp_scaled: 4_147_955, context_in_force: 'RANGE', news_blocked: 1 }),
  ]
  for (const one of signals) expect(addSignal(temp.db, one)).toBe(true)
  const proposals: ContextProposalRow[] = [
    { id: testId('proposal'), account_id: account.id, broker_day: '2026-10-30', symbol: 'XAUUSD', label: 'DOWN', ratio_bp: -8_210, move_atr_hundredths: 1_240, m5_bars: 102, computed_at: '2026-10-30T11:00:04+03:30' },
    { id: testId('proposal'), account_id: account.id, broker_day: '2026-10-29', symbol: 'XAUUSD', label: 'UNKNOWN', ratio_bp: null, move_atr_hundredths: null, m5_bars: 12, computed_at: '2026-10-29T12:00:00+03:30' },
  ]
  for (const one of proposals) expect(addContextProposal(temp.db, one)).toBe(true)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, signals, proposals, signal, backUp, restore }
}

describe('0052 across a restore', () => {
  it('is carried by a backup, in the order written', () => {
    const { signals, proposals } = journal()
    const backup = exportJournal(temp.db, NOW)
    expect(backup.signals).toEqual(signals)
    expect(backup.context_proposals).toEqual(proposals)
  })

  it('comes back exactly: a signal found after the backup is gone, every field of the others as it was', () => {
    const { signals, proposals, signal, backUp, restore } = journal()
    const { name } = backUp()
    addSignal(temp.db, signal({ id: testId('later'), signal_time: minute(14, 2) }))

    restore(name)

    expect(listAllSignals(temp.db)).toEqual(signals)
    expect(listAllContextProposals(temp.db)).toEqual(proposals)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a backup from before 0052 with neither', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { signals, context_proposals, ...before0052 } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect([(signals as unknown[]).length, (context_proposals as unknown[]).length]).toEqual([2, 2])
    expect(BackupSchema.safeParse(before0052).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0052))

    restore(stored.name)

    expect([listAllSignals(temp.db), listAllContextProposals(temp.db)]).toEqual([[], []])
  })

  it('refuses a file with an id twice, two signals on one minute, two proposals of one day, or an account it does not hold', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [first] = backup.signals ?? []
    const [proposal] = backup.context_proposals ?? []
    if (first === undefined || proposal === undefined) throw new Error('the journal above holds two of each')
    const refused = (over: Record<string, unknown>): boolean => !BackupSchema.safeParse({ ...backup, ...over }).success
    expect(refused({ signals: [first, first] })).toBe(true)
    expect(refused({ signals: [first, { ...first, id: testId('twin') }] })).toBe(true)
    expect(refused({ signals: [{ ...first, account_id: testId('ghost') }] })).toBe(true)
    expect(refused({ context_proposals: [proposal, proposal] })).toBe(true)
    expect(refused({ context_proposals: [proposal, { ...proposal, id: testId('twin') }] })).toBe(true)
    expect(refused({ context_proposals: [{ ...proposal, account_id: testId('ghost') }] })).toBe(true)
    expect(refused({})).toBe(false)
  })
})
