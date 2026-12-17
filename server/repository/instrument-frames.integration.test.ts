import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { exportJournal, takeBackup } from '../backup/export.ts'
import { restoreBackup, snapshotRoot } from '../backup/restore.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { withoutColumns } from '../test-support/instrument-row.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount, deleteAccount } from './accounts.ts'
import { setRiskFrame } from './instrument-frames.ts'
import { listEveryInstrument, listConfirmationHistory } from './instrument-records.ts'
import { confirmFromFill, confirmFromMt5, getInstrument } from './instruments.ts'

/**
 * **His risk frame, written and kept** (RISK-FRAME-1, migration 0094, D-1207): `setRiskFrame` writes the two columns and no
 * other — never `updated_at`, which `instrument_confirmation_history` copies as "when it agreed" — refuses before it writes,
 * and answers nothing for a symbol the account does not define. A confirmation leaves the frame where it is; a backup carries
 * it and a restore puts it back; a backup written before 0094 restores with no frame; a frame the table would refuse stops
 * the restore before anything moves.
 *
 * Red-proofs, each against this file alone: `setRiskFrame` writing `updated_at` too; `define-instrument.ts`'s VALUES list
 * binding null for `@risk_per_trade_bp`.
 */
const NOW = new Date('2026-12-17T12:00:00+03:30')
const MT5_AT = '2026-12-10T10:00:00+03:30'
const FILL_AT = '2026-12-16T14:45:00+03:30'
const HIS_FILL = { login: 53_196_379, ticket: 'POSITION:385735537', open_price_scaled: 414_674, close_price_scaled: 415_200, volume_lots_hundredths: 1, profit_minor: 526 }

let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb() // each account takes the two definitions every journal held before 0027: XAUUSD and US30
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-25K', mt5_account_number: 53_196_379 })).id
})
afterEach(() => { temp.cleanup() })

const tableNow = (): string => JSON.stringify(temp.db.prepare('SELECT * FROM instruments ORDER BY account_id, symbol').all())

describe('setRiskFrame', () => {
  it('writes the two numbers and no other column — not updated_at, the definition’s evidence', () => {
    const before = getInstrument(temp.db, accountId, 'XAUUSD')
    const us30 = getInstrument(temp.db, accountId, 'US30')
    expect(before).toMatchObject({ risk_per_trade_bp: null, day_loss_max_bp: null })

    expect(setRiskFrame(temp.db, accountId, 'XAUUSD', { risk_per_trade_bp: 50, day_loss_max_bp: 100 })).toEqual({ ...before, risk_per_trade_bp: 50, day_loss_max_bp: 100 })
    expect(getInstrument(temp.db, accountId, 'XAUUSD')).toEqual({ ...before, risk_per_trade_bp: 50, day_loss_max_bp: 100 })
    expect(getInstrument(temp.db, accountId, 'US30')).toEqual(us30)

    // One alone, then none: each write is the row as it stands, and none is "no frame", never zero.
    expect(setRiskFrame(temp.db, accountId, 'XAUUSD', { risk_per_trade_bp: null, day_loss_max_bp: 300 })).toEqual({ ...before, risk_per_trade_bp: null, day_loss_max_bp: 300 })
    expect(setRiskFrame(temp.db, accountId, 'XAUUSD', { risk_per_trade_bp: null, day_loss_max_bp: null })).toEqual(before)
  })

  it('answers null, and writes nothing, for a symbol the account does not define or an account that does not exist', () => {
    const table = tableNow()
    expect(setRiskFrame(temp.db, accountId, 'EURUSD', { risk_per_trade_bp: 50, day_loss_max_bp: null })).toBeNull()
    expect(setRiskFrame(temp.db, 'dead0000-0000-4000-8000-000000000000', 'XAUUSD', { risk_per_trade_bp: 50, day_loss_max_bp: null })).toBeNull()
    expect(tableNow()).toBe(table)
  })

  it.each([
    ['a risk above its cap', { risk_per_trade_bp: 150, day_loss_max_bp: 100 }],
    ['a risk of 0', { risk_per_trade_bp: 0, day_loss_max_bp: null }],
    ['a cap of 10001', { risk_per_trade_bp: null, day_loss_max_bp: 10_001 }],
    ['a risk of 1.5', { risk_per_trade_bp: 1.5, day_loss_max_bp: null }],
    ['a frame with one number missing', { risk_per_trade_bp: 50 }],
    ['a frame with a third number', { risk_per_trade_bp: 50, day_loss_max_bp: 100, updated_at: NOW.toISOString() }],
  ])('refuses %s before anything is written', (_what, frame) => {
    const table = tableNow()
    expect(() => setRiskFrame(temp.db, accountId, 'XAUUSD', frame as never)).toThrow()
    expect(tableNow()).toBe(table)
  })

  it('stays through a confirmation and a fill — and the history keeps the moment the terminal agreed, not the frame’s', () => {
    expect(confirmFromMt5(temp.db, accountId, 'XAUUSD', 53_196_379, MT5_AT).ok).toBe(true)
    setRiskFrame(temp.db, accountId, 'XAUUSD', { risk_per_trade_bp: 50, day_loss_max_bp: 100 })
    expect(getInstrument(temp.db, accountId, 'XAUUSD')?.updated_at).toBe(MT5_AT)

    expect(confirmFromFill(temp.db, accountId, 'XAUUSD', HIS_FILL, FILL_AT).ok).toBe(true)

    expect(getInstrument(temp.db, accountId, 'XAUUSD')).toMatchObject({ value_source: 'MANUAL', updated_at: FILL_AT, risk_per_trade_bp: 50, day_loss_max_bp: 100 })
    expect(listConfirmationHistory(temp.db)).toMatchObject([{ account_id: accountId, symbol: 'XAUUSD', confirmed_at: MT5_AT, replaced_at: FILL_AT }])
  })
})

describe('his frame across a backup and a restore', () => {
  beforeEach(() => {
    setRiskFrame(temp.db, accountId, 'XAUUSD', { risk_per_trade_bp: 50, day_loss_max_bp: 100 })
    setRiskFrame(temp.db, accountId, 'US30', { risk_per_trade_bp: 25, day_loss_max_bp: null })
  })
  /** Rewrite a stored backup's journal — the way a damaged file, or one written by an older build, reaches a restore. */
  const rewriteStored = (name: string, change: (rows: Record<string, unknown>[]) => Record<string, unknown>[]): void => {
    const file = path.join(temp.backupsRoot, name, 'journal.json')
    const journal = JSON.parse(fs.readFileSync(file, 'utf8')) as { instruments: Record<string, unknown>[] }
    fs.writeFileSync(file, JSON.stringify({ ...journal, instruments: change(journal.instruments) }))
  }

  it('is carried by a backup and put back by its restore, after the account is gone', () => {
    const definitions = listEveryInstrument(temp.db)
    expect(exportJournal(temp.db, NOW).instruments).toEqual(definitions)
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
    deleteAccount(temp.db, temp.mediaRoot, accountId)
    expect(listEveryInstrument(temp.db)).toEqual([])

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)

    expect(listEveryInstrument(temp.db)).toEqual(definitions)
    expect(getInstrument(temp.db, accountId, 'XAUUSD')).toMatchObject({ risk_per_trade_bp: 50, day_loss_max_bp: 100 })
    expect(getInstrument(temp.db, accountId, 'US30')).toMatchObject({ risk_per_trade_bp: 25, day_loss_max_bp: null })
  })

  it('restores with no frame from a backup written before 0094, whose rows have no such keys', () => {
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
    rewriteStored(name, (rows) => rows.map((row) => withoutColumns(row, 'risk_per_trade_bp', 'day_loss_max_bp')))

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)

    expect(listEveryInstrument(temp.db).map((row) => [row.symbol, row.risk_per_trade_bp, row.day_loss_max_bp])).toEqual([['US30', null, null], ['XAUUSD', null, null]])
  })

  it('is refused before anything moves when a frame risks more than its day may lose', () => {
    const journal = exportJournal(temp.db, NOW)
    const bent = { ...journal, instruments: (journal.instruments ?? []).map((row) => (row.symbol === 'XAUUSD' ? { ...row, risk_per_trade_bp: 150 } : row)) }
    expect(BackupSchema.safeParse(bent).success).toBe(false)

    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
    rewriteStored(name, (rows) => rows.map((row) => (row.symbol === 'XAUUSD' ? { ...row, risk_per_trade_bp: 150 } : row)))
    const table = tableNow()

    expect(() => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)).toThrow(/risks no more than the symbol may lose in a day/)
    expect(tableNow()).toBe(table)
    expect(fs.existsSync(snapshotRoot(temp.backupsRoot))).toBe(false)
  })
})
