import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { DayContext } from '../../shared/schemas/day-context.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { addDayContext, listAllDayContexts, listDayContexts, listReferenceDayContexts } from '../repository/day-contexts.ts'
import { getGuardSettings, saveGuardSettings } from '../repository/guard-settings.ts'
import { createSetup, listAllSetups } from '../repository/setups.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0033 across a backup and a restore** (CTX-1, D-559, D-560): his day-context calls cascade with the account, so a
 * backup that left them out would lose every one at the first restore — and the order of two calls of one instant is
 * which of them was the day's context. The weights and a setup's least R:R ride on rows a backup already carries; a
 * file from before 0033 holds neither, and restores as that migration would have left it.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-27T10:00:00+03:30')
const DAY = '2026-10-14'

function journal() {
  const account = createAccount(temp.db, makeAccount())
  const call = (context: DayContext['context'], set_at: string, note = ''): DayContext => addDayContext(temp.db, { id: testId('ctx'), account_id: account.id, day: DAY, context, set_at, source: 'OWNER', note, symbol: 'XAUUSD' })
  // Two calls of one second: the later-written is the day's context, and a restore must keep that.
  const calls = [call('DOWN', `${DAY}T08:10:00+03:30`, 'زیر سقف دیروز'), call('RANGE', `${DAY}T09:43:00+03:30`), call('UP', `${DAY}T09:43:00+03:30`)]
  saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, ctx_against_bp: 3_000 }, INSTANT)
  createSetup(temp.db, testId('setup'), { name: 'BLSH', version: '1.1', description: '', own_exit_plan: 0, rr_min_hundredths: 100, day_context: null, checklist: [] }, INSTANT)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, calls, backUp, restore }
}

describe('0033 across a restore', () => {
  it('is carried by a backup, in the order the calls were written', () => {
    const { calls } = journal()
    expect(exportJournal(temp.db, NOW).day_contexts).toEqual(calls)
  })

  it('comes back exactly: a call made after the backup is gone, and the later of two same-instant calls is still the day’s', () => {
    const { account, calls, backUp, restore } = journal()
    const { name } = backUp()
    addDayContext(temp.db, { id: testId('ctx'), account_id: account.id, day: DAY, context: 'DOWN', set_at: `${DAY}T11:00:00+03:30`, source: 'OWNER', note: '', symbol: 'XAUUSD' })

    restore(name)

    expect(listAllDayContexts(temp.db)).toEqual(calls)
    expect(listDayContexts(temp.db, account.id, DAY).at(-1)?.context).toBe('UP')
    expect(getGuardSettings(temp.db, account.id).ctx_against_bp).toBe(3_000)
    expect(listAllSetups(temp.db).find((setup) => setup.name === 'BLSH')?.rr_min_hundredths).toBe(100)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  /** A file from before 0033: no calls, no weights on its guard rows, no least R:R on its setups. */
  it('restores a backup from before 0033 as 0033 would have left it — and keeps the journal’s calls in the pre-restore snapshot', () => {
    const { account, backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { day_contexts, ...rest } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> & { account_guard_settings: Record<string, unknown>[]; setups: Record<string, unknown>[] }
    expect((day_contexts as unknown[]).length).toBe(3)
    const without = (keys: readonly string[]) => (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)))
    const before0033 = {
      ...rest,
      account_guard_settings: rest.account_guard_settings.map(without(['ctx_with_bp', 'ctx_range_bp', 'ctx_against_bp', 'news_weight_bp'])),
      setups: rest.setups.map(without(['rr_min_hundredths'])),
    }
    expect(BackupSchema.safeParse(before0033).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0033))

    restore(stored.name)

    expect(listAllDayContexts(temp.db)).toEqual([])
    const { ctx_with_bp, ctx_range_bp, ctx_against_bp, news_weight_bp } = getGuardSettings(temp.db, account.id)
    expect({ ctx_with_bp, ctx_range_bp, ctx_against_bp, news_weight_bp }).toEqual({ ctx_with_bp: 10_000, ctx_range_bp: 7_500, ctx_against_bp: 5_000, news_weight_bp: 5_000 })
    expect(listAllSetups(temp.db).find((setup) => setup.name === 'BLSH')?.rr_min_hundredths).toBeNull()
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  /** UX-10B (0075, D-1019): a re-check that lost its source in a restore would become a reference call, and move the prep trend. */
  it('brings an adopted re-check back as a re-check, still out of the day’s reference', () => {
    const { account, backUp, restore } = journal()
    const adopted = addDayContext(temp.db, { id: testId('ctx'), account_id: account.id, day: DAY, context: 'DOWN', set_at: `${DAY}T12:00:00+03:30`, note: '', source: 'RECHECK', measured_at: `${DAY}T11:59:30+03:30`, symbol: 'XAUUSD' })
    const { name } = backUp()
    restore(name)
    expect(listAllDayContexts(temp.db).at(-1)).toEqual(adopted)
    expect(listReferenceDayContexts(temp.db, account.id, DAY).map((call) => call.id)).not.toContain(adopted.id)
  })

  it('restores a backup from before 0075 with no source on any call — none is guessed', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> & { day_contexts: Record<string, unknown>[] }
    const before0075 = { ...parsed, day_contexts: parsed.day_contexts.map((call) => Object.fromEntries(Object.entries(call).filter(([key]) => key !== 'source' && key !== 'measured_at'))) }
    expect(BackupSchema.safeParse(before0075).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0075))
    restore(stored.name)
    expect(listAllDayContexts(temp.db).map((call) => [call.source, call.measured_at])).toEqual([[null, null], [null, null], [null, null]])
  })

  /** DAY-SYMBOLS-1 (0095, D-1216, D-1217): a call keeps its symbol, and a restore runs no resolver — an older file's calls name none. */
  it('keeps each call’s symbol, and restores a backup from before 0095 with no symbol on any call — none is guessed', () => {
    const { account, backUp, restore } = journal()
    addDayContext(temp.db, { id: testId('ctx'), account_id: account.id, day: DAY, context: 'RANGE', set_at: `${DAY}T12:00:00+03:30`, source: 'OWNER', note: '', symbol: 'US30' })
    const stored = backUp()
    restore(stored.name)
    expect(listAllDayContexts(temp.db).map((call) => call.symbol)).toEqual(['XAUUSD', 'XAUUSD', 'XAUUSD', 'US30'])

    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> & { day_contexts: Record<string, unknown>[] }
    const before0095 = { ...parsed, day_contexts: parsed.day_contexts.map((call) => Object.fromEntries(Object.entries(call).filter(([key]) => key !== 'symbol'))) }
    expect(BackupSchema.safeParse(before0095).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0095))
    restore(stored.name)
    expect(listAllDayContexts(temp.db).map((call) => call.symbol)).toEqual([null, null, null, null])
    expect(listDayContexts(temp.db, account.id, DAY).at(-1)?.context).toBe('RANGE')

    // A damaged symbol is refused before a restore touches anything — what the table's CHECK and the schema both refuse.
    const [first] = exportJournal(temp.db, NOW).day_contexts ?? []
    if (first === undefined) throw new Error('the journal above holds four calls')
    for (const symbol of ['', 'xauusd', 'X'.repeat(33), 5]) {
      expect(BackupSchema.safeParse({ ...exportJournal(temp.db, NOW), day_contexts: [{ ...first, symbol }] }).success, String(symbol)).toBe(false)
    }
  })

  it('refuses a damaged file before a restore touches anything: a measured moment off a re-check, or after its adoption', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [first] = backup.day_contexts ?? []
    if (first === undefined) throw new Error('the journal above holds three calls')
    const withCall = (call: Record<string, unknown>) => BackupSchema.safeParse({ ...backup, day_contexts: [call] }).success
    expect(withCall({ ...first, source: 'OWNER', measured_at: first.set_at })).toBe(false)
    expect(withCall({ ...first, source: 'RECHECK', measured_at: null })).toBe(false)
    expect(withCall({ ...first, source: 'RECHECK', measured_at: `${DAY}T23:59:00+03:30` })).toBe(false)
    expect(withCall({ ...first, source: 'RECHECK', set_at: `${DAY}T08:10:00.0004+03:30`, measured_at: `${DAY}T08:10:00.0006+03:30` })).toBe(false)
    expect(withCall({ ...first, source: 'RECHECK', measured_at: first.set_at })).toBe(true)
  })

  it('refuses a file with one call id twice, or a call of an account it does not hold', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [first] = backup.day_contexts ?? []
    if (first === undefined) throw new Error('the journal above holds three calls')
    expect(BackupSchema.safeParse({ ...backup, day_contexts: [...(backup.day_contexts ?? []), first] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, day_contexts: [{ ...first, account_id: testId('ghost') }] }).success).toBe(false)
  })
})
