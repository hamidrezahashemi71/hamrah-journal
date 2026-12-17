import fs from 'node:fs'
import path from 'node:path'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema, type Backup } from '../../shared/schemas/backup.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { defineInstrument } from '../repository/define-instrument.ts'
import { listConfirmationHistory, listEveryInstrument } from '../repository/instrument-records.ts'
import { confirmFromFill, confirmFromMt5, listInstruments } from '../repository/instruments.ts'
import { makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { NO_EVIDENCE, NO_FRAME, NO_READING, withoutColumns } from '../test-support/instrument-row.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup, snapshotRoot } from './restore.ts'

/**
 * **An account's definitions across a backup and a restore** (INSTR-1, migration 0027; D-261's gate, taken the day a
 * definition could be written at runtime).
 *
 * Until 0027 a backup carried no instrument: every account was priced by two rows a migration seeded, and no code
 * could move a figure in them. Now a definition is written from a terminal, once, and a journal restored without it
 * would hold cards nothing prices — or, worse, cards priced by the wrong broker's row. Three things are held here:
 *
 * - a backup taken now puts back every definition exactly: the reading, the fill that proved it, and its history;
 * - a backup taken BEFORE 0027 — no `instruments` key at all — restores under 0027's own rule: both old rows to each
 *   account that holds a card naming a symbol, nothing to an account that holds none;
 * - a backup whose card names a symbol its account does not define is refused before anything is touched.
 *
 * The three-decimal definition is SYNTHETIC — the second broker's shape, made-up figures. The fill is his (D-270).
 *
 * Red-proofs: pending the main session (this file's author may edit tests only). In `export.ts`: leave `instruments`
 * out of the journal (the round trip restores the two pre-0027 rows instead of what he had); leave
 * `instrument_confirmation_history` out. In `restore-accounts.ts`: drop `deleteEveryInstrument`; restore the history
 * before the definitions; give `definitionsOfAnOlderBackup` every account instead of the priced ones (in
 * `shared/definitions-before-0027.ts`, drop the `card.symbol !== null` filter). In `backup.ts`: drop the
 * `definitionIssues` line (the damaged backups parse, and the restore fails later on the foreign key).
 */
const NOW = new Date('2026-10-27T10:00:00+03:30')
const STAMP = '2026-10-27T10:00:00+03:30'
const READ_AT = '2026-10-12T10:00:00+03:30'

const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran' // a restored older backup's definitions are stamped with his clock's offset
})
afterAll(() => {
  process.env.TZ = originalTz
})

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb('none') // a real journal: an account defines nothing until something writes a definition
})
afterEach(() => {
  temp.cleanup()
})

const HIS_FILL = { login: 53_196_379, ticket: 'POSITION:385735537', open_price_scaled: 414_674, close_price_scaled: 415_200, volume_lots_hundredths: 1, profit_minor: 526 }
const seeded = (accountId: string, symbol: 'XAUUSD' | 'US30', at: string): Instrument => ({
  account_id: accountId, symbol, ...(symbol === 'XAUUSD' ? { price_scale: 100, value_per_unit_minor: 10_000 } : { price_scale: 10, value_per_unit_minor: 100 }),
  lot_step: 1, min_lot: 1, value_source: 'SEEDED', ...NO_EVIDENCE, ...NO_READING, ...NO_FRAME, created_at: at, updated_at: at,
})

/**
 * Three accounts, the way his journal now is: the new broker's, with a definition read from its terminal at three
 * decimals; Alpari's, whose gold row a terminal confirmed and then his fill proved (so one confirmation is kept as
 * history); and one that never priced a card and defines nothing.
 */
function hisJournal() {
  const fenefx = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 }))
  const alpari = createAccount(temp.db, makeAccount({ name: 'Alpari', mt5_account_number: 53_196_379 }))
  const idle = createAccount(temp.db, makeAccount({ name: 'never priced a card' }))

  const read: Instrument = {
    account_id: fenefx.id, symbol: 'XAUUSD', price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, value_source: 'MT5',
    ...NO_EVIDENCE, confirmed_login: 96_938, spec_server: 'FeneFX-Server', spec_login: 96_938, spec_contract_value_per_unit_minor: 10_000,
    spec_tick_value_per_unit_minor: 10_000, max_lot: 10_000, spec_read_at: READ_AT, ...NO_FRAME, created_at: READ_AT, updated_at: READ_AT,
  }
  defineInstrument(temp.db, read)
  defineInstrument(temp.db, seeded(alpari.id, 'XAUUSD', '2026-09-12T00:00:00+03:30'))
  defineInstrument(temp.db, seeded(alpari.id, 'US30', '2026-10-08T00:00:00+03:30'))
  confirmFromMt5(temp.db, alpari.id, 'XAUUSD', 53_196_379, '2026-10-06T10:00:00+03:30')
  confirmFromFill(temp.db, alpari.id, 'XAUUSD', HIS_FILL, '2026-10-06T14:45:00+03:30')

  // 4187.692 against a stop of 4182.982, at the new broker's scale; and the fixture's two-decimal long on Alpari.
  const threeDecimal = createCard(temp.db, makeTradeCard(fenefx.id, { entry_price_scaled: 4_187_692, stop_price_scaled: 4_182_982, target_price_scaled: 4_197_112 }), { by: 'owner' })
  const twoDecimal = createCard(temp.db, makeTradeCard(alpari.id), { by: 'owner' })
  const note = createCard(temp.db, makeCard(idle.id, { kind: 'NOTE', timeframe: null }), { by: 'owner' })
  return { fenefx, alpari, idle, read, cards: [threeDecimal, twoDecimal, note] }
}

const byId = <Row extends { id: string }>(rows: Row[]): Row[] => [...rows].sort((a, b) => a.id.localeCompare(b.id))

/** Rewrite a stored backup's journal — the way a damaged file, or one written by an older build, reaches a restore. */
function rewriteStored(name: string, change: (journal: Record<string, unknown>) => Record<string, unknown>): void {
  const file = path.join(temp.backupsRoot, name, 'journal.json')
  fs.writeFileSync(file, JSON.stringify(change(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)))
}
const before0027 = (journal: Record<string, unknown>): Record<string, unknown> => withoutColumns(journal, 'instruments', 'instrument_confirmation_history')

describe('a backup taken since 0027', () => {
  it('carries every account’s definitions and the confirmations a fill replaced', () => {
    const { fenefx, alpari, read } = hisJournal()

    const journal = exportJournal(temp.db, NOW)

    expect(journal.instruments).toEqual(listEveryInstrument(temp.db))
    expect(journal.instruments?.map((row) => [row.account_id, row.symbol, row.price_scale, row.value_source])).toEqual(
      [[fenefx.id, 'XAUUSD', 1000, 'MT5'], [alpari.id, 'US30', 10, 'SEEDED'], [alpari.id, 'XAUUSD', 100, 'MANUAL']].sort((a, b) => `${String(a[0])} ${String(a[1])}`.localeCompare(`${String(b[0])} ${String(b[1])}`)),
    )
    expect(journal.instruments).toContainEqual(read)
    expect(journal.instrument_confirmation_history).toMatchObject([
      { account_id: alpari.id, symbol: 'XAUUSD', confirmed_login: 53_196_379, confirmed_at: '2026-10-06T10:00:00+03:30', replaced_at: '2026-10-06T14:45:00+03:30', replaced_by_fill_ticket: 'POSITION:385735537' },
    ])
    expect(BackupSchema.safeParse(journal).success).toBe(true)
  })

  it('puts back exactly what he had after the journal is wiped: the reading, the fill row, the history, and the cards they price', () => {
    const { fenefx, alpari, idle, read, cards } = hisJournal()
    const definitions = listEveryInstrument(temp.db)
    const history = listConfirmationHistory(temp.db)
    expect([definitions.length, history.length]).toEqual([3, 1])
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name

    // Wiped: every account gone, and its definitions, history and cards with it.
    for (const account of [fenefx, alpari, idle]) deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect([listAccounts(temp.db).length, listEveryInstrument(temp.db).length, listConfirmationHistory(temp.db).length, listAllCards(temp.db).length]).toEqual([0, 0, 0, 0])

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)

    expect(listEveryInstrument(temp.db)).toEqual(definitions)
    expect(listConfirmationHistory(temp.db)).toEqual(history)
    expect(byId(listAllCards(temp.db))).toEqual(byId(cards))
    // Each account's own, by the one-account read every screen uses: three decimals here, two there, nothing on the third.
    expect(listInstruments(temp.db, fenefx.id)).toEqual([read])
    expect(listInstruments(temp.db, alpari.id).map((row) => [row.symbol, row.price_scale, row.value_source, row.fill_ticket])).toEqual([
      ['US30', 10, 'SEEDED', null],
      ['XAUUSD', 100, 'MANUAL', 'POSITION:385735537'],
    ])
    expect(listInstruments(temp.db, idle.id)).toEqual([])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  /** A restore REPLACES: what was defined, confirmed or proved after the backup was taken is not in the journal it leaves. */
  it('leaves nothing that was defined or proved after the backup was taken', () => {
    const { fenefx, alpari, idle } = hisJournal()
    const definitions = listEveryInstrument(temp.db)
    const history = listConfirmationHistory(temp.db)
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name

    defineInstrument(temp.db, seeded(idle.id, 'XAUUSD', STAMP))
    defineInstrument(temp.db, seeded(fenefx.id, 'US30', STAMP))
    confirmFromMt5(temp.db, alpari.id, 'US30', 53_196_379, STAMP)
    confirmFromFill(temp.db, alpari.id, 'US30', { ...HIS_FILL, ticket: 'POSITION:385787639', open_price_scaled: 515_509, close_price_scaled: 516_412, profit_minor: 90 }, STAMP)
    expect([listEveryInstrument(temp.db).length, listConfirmationHistory(temp.db).length]).toEqual([5, 2])

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)

    expect(listEveryInstrument(temp.db)).toEqual(definitions)
    expect(listConfirmationHistory(temp.db)).toEqual(history)
  })
})

/**
 * **A backup from before 0027 holds no definitions**, and none can be invented for it: what every account was priced
 * by then is known exactly (`shared/definitions-before-0027.ts`), and 0027's rule says who was priced by it.
 */
describe('a backup taken before 0027 — a journal.json with no instruments key', () => {
  function olderJournal() {
    const priced = createAccount(temp.db, makeAccount({ name: 'traded gold' }))
    const index = createAccount(temp.db, makeAccount({ name: 'traded US30 only' }))
    const deletedOnly = createAccount(temp.db, makeAccount({ name: 'only a deleted trade' }))
    const idle = createAccount(temp.db, makeAccount({ name: 'never priced a card' }))
    // As that journal stood: two rows for everyone. Here each trading account is given them so its cards can be written.
    for (const account of [priced, index, deletedOnly]) {
      defineInstrument(temp.db, seeded(account.id, 'XAUUSD', '2026-09-12T00:00:00+03:30'))
      defineInstrument(temp.db, seeded(account.id, 'US30', '2026-10-08T00:00:00+03:30'))
    }
    // …with evidence on one of them that an older backup never carried (D-271b), so its absence afterwards is asserted.
    confirmFromFill(temp.db, priced.id, 'XAUUSD', HIS_FILL, '2026-10-06T14:45:00+03:30')
    const cards = [
      createCard(temp.db, makeTradeCard(priced.id), { by: 'owner' }),
      createCard(temp.db, makeCard(priced.id, { kind: 'NOTE', timeframe: null, sort_index: 1 }), { by: 'owner' }),
      createCard(temp.db, makeTradeCard(index.id, { symbol: 'US30', entry_price_scaled: 515_509, stop_price_scaled: 515_000, target_price_scaled: 516_412, volume_lots_hundredths: 1 }), { by: 'owner' }),
      createCard(temp.db, makeTradeCard(deletedOnly.id, { deleted_at: '2026-10-07T09:00:00+03:30' }), { by: 'owner' }),
      createCard(temp.db, makeCard(idle.id, { kind: 'NOTE', timeframe: null }), { by: 'owner' }),
    ]
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
    rewriteStored(name, before0027)
    return { priced, index, deletedOnly, idle, cards, name }
  }

  it('is still a backup the journal reads', () => {
    const { name } = olderJournal()
    const stored = JSON.parse(fs.readFileSync(path.join(temp.backupsRoot, name, 'journal.json'), 'utf8')) as Record<string, unknown>
    expect(Object.keys(stored)).not.toContain('instruments')
    expect(Object.keys(stored)).not.toContain('instrument_confirmation_history')
    const parsed = BackupSchema.safeParse(stored)
    expect(parsed.success).toBe(true)
    expect(parsed.success && parsed.data.instruments).toBeUndefined()
  })

  it('gives each account holding a priced card both pre-0027 rows — a deleted card counts — and an account with none, nothing', () => {
    const { priced, index, deletedOnly, idle, cards, name } = olderJournal()
    for (const account of [priced, index, deletedOnly, idle]) deleteAccount(temp.db, temp.mediaRoot, account.id)

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)

    // By hand: XAUUSD 100 / 10000 / 1 / 1 and US30 10 / 100 / 1 / 1, with no evidence and no reading, stamped now.
    const both = (accountId: string): Instrument[] => [seeded(accountId, 'US30', STAMP), seeded(accountId, 'XAUUSD', STAMP)]
    for (const account of [priced, index, deletedOnly]) expect(listInstruments(temp.db, account.id)).toEqual(both(account.id))
    expect(listInstruments(temp.db, idle.id)).toEqual([])
    expect(listEveryInstrument(temp.db)).toHaveLength(6)
    // No evidence came back, because the file never held any: the fill is not invented, and neither is a history.
    expect(listInstruments(temp.db, priced.id).map((row) => [row.value_source, row.fill_ticket])).toEqual([['SEEDED', null], ['SEEDED', null]])
    expect(listConfirmationHistory(temp.db)).toEqual([])
    // And every card is back, each naming a symbol its own account now defines.
    expect(byId(listAllCards(temp.db))).toEqual(byId(cards))
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  /** The definitions a newer journal wrote are not kept beside an older backup's: the journal after is the backup's. */
  it('replaces a three-decimal definition written since, on an account the older backup also holds', () => {
    const { idle, name } = olderJournal()
    defineInstrument(temp.db, { ...seeded(idle.id, 'XAUUSD', STAMP), price_scale: 1000 })

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)

    expect(listInstruments(temp.db, idle.id)).toEqual([])
  })
})

describe('a backup whose definitions do not hold together', () => {
  const issuesOf = (backup: unknown): string[] => {
    const parsed = BackupSchema.safeParse(backup)
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)
  }
  const without = (journal: Backup, accountId: string, symbol: string): Backup => ({
    ...journal, instruments: (journal.instruments ?? []).filter((row) => !(row.account_id === accountId && row.symbol === symbol)),
  })

  it('is refused when a card names a symbol its account does not define — said by name', () => {
    const { fenefx } = hisJournal()
    const journal = exportJournal(temp.db, NOW)

    expect(issuesOf(without(journal, fenefx.id, 'XAUUSD'))).toEqual(['a card names XAUUSD, which its account does not define in this backup'])
  })

  /** The other account defines XAUUSD — at another scale. That is exactly the row that must never price this card. */
  it('is refused though ANOTHER account in the same backup defines that symbol', () => {
    const { fenefx, alpari } = hisJournal()
    const journal = exportJournal(temp.db, NOW)
    expect(journal.instruments?.some((row) => row.account_id === alpari.id && row.symbol === 'XAUUSD')).toBe(true)

    const parsed = BackupSchema.safeParse(without(journal, fenefx.id, 'XAUUSD'))

    expect(parsed.success).toBe(false)
    expect(parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.slice(0, 1).concat(issue.path.slice(2)))).toEqual([['cards', 'symbol']])
  })

  it('is refused when a kept confirmation is about a definition that is not in it', () => {
    const { alpari } = hisJournal()
    const journal = exportJournal(temp.db, NOW)

    expect(issuesOf(without(journal, alpari.id, 'XAUUSD'))).toEqual([
      'a confirmation of XAUUSD is about a definition that is not in this backup',
      'a card names XAUUSD, which its account does not define in this backup',
    ])
  })

  it('is refused when it defines one symbol twice on one account, or for an account it does not hold', () => {
    const { read } = hisJournal()
    const journal = exportJournal(temp.db, NOW)

    expect(issuesOf({ ...journal, instruments: [...(journal.instruments ?? []), { ...read, price_scale: 100 }] })).toEqual(['instrument XAUUSD is defined twice on one account'])
    expect(issuesOf({ ...journal, instruments: [...(journal.instruments ?? []), { ...read, account_id: 'dead0000-0000-4000-8000-000000000000' }] })).toEqual([
      'instrument XAUUSD belongs to an account that is not in this backup',
    ])
  })

  /** An empty list is not an older backup: it says "these accounts define nothing", and a priced card contradicts it. */
  it('is refused when it carries an EMPTY list of definitions beside a priced card, unlike a backup with no list at all', () => {
    hisJournal()
    const journal = exportJournal(temp.db, NOW)

    expect(issuesOf({ ...journal, instruments: [], instrument_confirmation_history: [] })).toEqual([
      'a card names XAUUSD, which its account does not define in this backup',
      'a card names XAUUSD, which its account does not define in this backup',
    ])
    expect(issuesOf(withoutColumns(journal, 'instruments', 'instrument_confirmation_history'))).toEqual([])
  })

  it('is refused by the restore before anything is touched: no row moves, and no pre-restore snapshot is taken', () => {
    const { fenefx } = hisJournal()
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
    rewriteStored(name, (journal) => ({ ...journal, instruments: (journal.instruments as Instrument[]).filter((row) => row.account_id !== fenefx.id) }))
    const before = { definitions: listEveryInstrument(temp.db), history: listConfirmationHistory(temp.db), cards: byId(listAllCards(temp.db)), accounts: listAccounts(temp.db) }

    expect(() => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)).toThrow(/a card names XAUUSD, which its account does not define in this backup/)

    expect({ definitions: listEveryInstrument(temp.db), history: listConfirmationHistory(temp.db), cards: byId(listAllCards(temp.db)), accounts: listAccounts(temp.db) }).toEqual(before)
    expect(fs.existsSync(snapshotRoot(temp.backupsRoot))).toBe(false)
  })
})
