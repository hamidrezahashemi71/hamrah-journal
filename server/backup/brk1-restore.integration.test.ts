import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { NO_FIGURES, type BreakoutFigures } from '../../shared/schemas/breakout.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { breakoutsOfCards, fillBreakout, listAllBreakoutSnapshots, listPendingBreakouts } from '../repository/breakout-snapshots.ts'
import { createCardWithBreakout } from '../repository/card-breakout.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { deleteCard, restoreCard } from '../repository/deleted-cards.ts'
import { cardBefore0054 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0054 across a backup and a restore** (BRK-1, D-867): a snapshot is a reading of a moment that cannot be read again,
 * so a restore brings each back exactly — filled or still pending — with the #analysis symbol; a file from before 0054
 * restores with none, and nothing computes one for it afterwards (never back-filled). A card in the bin keeps its row.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-01T22:00:00+03:30')
const SAVE = '2026-11-01T12:00:00+03:30'
const FIGURES: BreakoutFigures = { ...NO_FIGURES, brk_level_scaled: 439_412, brk_level_source: 'PLAN_ENTRY', brk_touch_count: 3, brk_compression_bp: 6200, brk_approach: 'CHANNEL', brk_session: 'LONDON', brk_atr_scaled: 150 }

function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari 25K' }))
  const analysis = createCard(temp.db, makeCard(account.id, { kind: 'ANALYSIS', day: '2026-11-01', analysis_symbol: 'XAUUSD', created_at: '2026-11-01T11:30:00+03:30' }), BY_OWNER)
  const plan = createCardWithBreakout(temp.db, makeCard(account.id, { kind: 'PLAN', day: '2026-11-01', ...POSITION, created_at: SAVE, updated_at: SAVE }), BY_OWNER)
  const trade = createCardWithBreakout(temp.db, makeTradeCard(account.id, { occurred_at: SAVE }), BY_OWNER)
  fillBreakout(temp.db, plan.id, FIGURES, 1000, SAVE)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, analysis, plan, trade, backUp, restore }
}

const rewrite = (directory: string, change: (file: Record<string, unknown>) => Record<string, unknown>): void => {
  const file = path.join(directory, 'journal.json')
  fs.writeFileSync(file, JSON.stringify(change(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)))
}

describe('0054 across a restore', () => {
  it('comes back exactly: the filled snapshot, the pending one, the automatic link and the analysis symbol', () => {
    const { analysis, plan, trade, backUp, restore } = journal()
    const before = listAllBreakoutSnapshots(temp.db)
    expect(before.find((row) => row.card_id === plan.id)?.auto_analysis_card_id).toBe(analysis.id)
    const { name } = backUp()
    const later: Card = createCardWithBreakout(temp.db, makeCard(plan.account_id, { kind: 'PLAN', ...POSITION }), BY_OWNER)

    restore(name)

    expect(listAllBreakoutSnapshots(temp.db)).toEqual(before)
    expect(breakoutsOfCards(temp.db, [later.id])).toEqual([])
    expect(listPendingBreakouts(temp.db).map((row) => row.card_id)).toEqual([trade.id]) // the pass fills it from its own moment
    expect(getCard(temp.db, analysis.id)?.analysis_symbol).toBe('XAUUSD')
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a file from before 0054 with no snapshot and no symbol — and leaves nothing for the pass to back-fill', () => {
    const { analysis, plan, backUp, restore } = journal()
    const stored = backUp()
    rewrite(stored.directory, (file) => ({ ...Object.fromEntries(Object.entries(file).filter(([key]) => key !== 'breakout_snapshots')), cards: (file.cards as object[]).map((card) => cardBefore0054(card)) }))
    expect(BackupSchema.safeParse(JSON.parse(fs.readFileSync(path.join(stored.directory, 'journal.json'), 'utf8'))).success).toBe(true)

    restore(stored.name)

    expect(listAllBreakoutSnapshots(temp.db)).toEqual([])
    expect(listPendingBreakouts(temp.db)).toEqual([])
    expect(getCard(temp.db, analysis.id)?.analysis_symbol).toBeNull()
    expect(getCard(temp.db, plan.id)?.analysis_card_id).toBe(analysis.id) // the card's own link, as the file held it
  })

  it('keeps a card in the bin with its snapshot, through the backup and back out of the bin', () => {
    const { plan, backUp, restore } = journal()
    deleteCard(temp.db, plan.id, SAVE)
    const { name } = backUp()
    restore(name)
    expect(breakoutsOfCards(temp.db, [plan.id])[0]).toMatchObject(FIGURES)
    restoreCard(temp.db, plan.id)
    expect(breakoutsOfCards(temp.db, [plan.id])[0]).toMatchObject({ ...FIGURES, brk_computed_at: SAVE })
  })
})

describe('the pre-flight refuses a damaged list before anything is touched', () => {
  /** Whether the file, its list changed so, still reads as a backup. */
  const accepted = (change: (rows: Record<string, unknown>[]) => Record<string, unknown>[]): boolean => {
    const { backUp } = journal()
    const stored = backUp()
    rewrite(stored.directory, ({ breakout_snapshots: rows, ...rest }) => ({ ...rest, breakout_snapshots: change(rows as Record<string, unknown>[]) }))
    return BackupSchema.safeParse(JSON.parse(fs.readFileSync(path.join(stored.directory, 'journal.json'), 'utf8'))).success
  }

  it.each([
    ['one card twice', (rows: Record<string, unknown>[]) => [...rows, rows[0] ?? {}]],
    ['a card the file does not hold', (rows: Record<string, unknown>[]) => rows.map((row, index) => (index === 0 ? { ...row, card_id: '00000000-0000-4000-8000-000000000000' } : row))],
    ['a link to a card that is not an analysis', (rows: Record<string, unknown>[]) => rows.map((row) => ({ ...row, auto_analysis_card_id: row.auto_analysis_card_id === null ? null : rows[1]?.card_id }))],
    ['a snapshot about a card of a kind with no breakout moment (its #analysis)', (rows: Record<string, unknown>[]) => rows.map((row) => (row.auto_analysis_card_id === null ? row : { ...row, card_id: row.auto_analysis_card_id, auto_analysis_card_id: null }))],
  ])('%s', (_name, change) => {
    expect(accepted(change)).toBe(false)
  })

  it('takes the list as it was written', () => {
    expect(accepted((rows) => rows)).toBe(true)
  })
})
