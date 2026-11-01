import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from './accounts.ts'
import { breakoutsOfCards } from './breakout-snapshots.ts'
import { createCardWithBreakout } from './card-breakout.ts'
import { AS_RECORDED, BY_OWNER, type WrittenBy } from './card-revisions.ts'
import { createCard, getCard, updateCard } from './cards.ts'
import { deleteCard } from './deleted-cards.ts'
import { makeAccount, makeCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **What BRK-1 adds when a card is written** (D-869, D-870): the pending snapshot of a #plan and a #trade with its
 * moment, and a plan's automatic link to the #analysis it came from — the newest of the same account and day in the 90
 * minutes before, its symbol the plan's or not known — and nothing for a restore.
 */
const BY_SYNC: WrittenBy = { by: 'sync' } // as `card-batch.ts` writes
let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari 25K' })).id
})
afterEach(() => { temp.cleanup() })

const SAVE = '2026-10-06T12:00:00+03:30'
const before = (minutes: number): string => new Date(Date.parse(SAVE) - minutes * 60_000).toISOString().replace('Z', '+00:00')
const analysis = (minutesBefore: number, over: Partial<Card> = {}): Card =>
  createCard(temp.db, makeCard(accountId, { kind: 'ANALYSIS', day: '2026-10-06', created_at: before(minutesBefore), updated_at: before(minutesBefore), ...over }), BY_OWNER)
const plan = (over: Partial<Card> = {}): Card =>
  createCardWithBreakout(temp.db, makeCard(accountId, { kind: 'PLAN', day: '2026-10-06', timeframe: 'M5', ...POSITION, created_at: SAVE, updated_at: SAVE, occurred_at: SAVE, ...over }), BY_OWNER)
const snapshotOf = (card: Card) => breakoutsOfCards(temp.db, [card.id])[0]

describe('the automatic link to the #analysis a plan came from', () => {
  it('takes the newest in the 90 minutes before the save, and says so in the snapshot', () => {
    analysis(80)
    const newest = analysis(10)
    analysis(30)
    const saved = plan()
    expect(saved.analysis_card_id).toBe(newest.id)
    expect(snapshotOf(saved)).toMatchObject({ auto_analysis_card_id: newest.id, as_of: SAVE, brk_computed_at: null })
  })

  it('takes one written exactly 90 minutes before, and nothing older', () => {
    const edge = analysis(90)
    expect(plan().analysis_card_id).toBe(edge.id)
    temp.db.prepare('UPDATE cards SET created_at = ? WHERE id = ?').run(before(90.02), edge.id)
    expect(plan().analysis_card_id).toBeNull()
  })

  it.each([
    ['written after the save', () => analysis(-1)],
    ['on another account', () => analysis(5, { account_id: createAccount(temp.db, makeAccount({ name: 'FeneFX' })).id })],
    ['of another day', () => analysis(5, { day: '2026-10-05' })],
    ['about another symbol, known', () => analysis(5, { analysis_symbol: 'EURUSD' })],
    ['in the bin', () => { deleteCard(temp.db, analysis(5).id, SAVE) }],
  ])('takes none %s', (_name, write) => {
    write()
    const saved = plan()
    expect(saved.analysis_card_id).toBeNull()
    expect(snapshotOf(saved)?.auto_analysis_card_id).toBeNull()
  })

  it('takes one about the plan\'s own symbol, or one whose symbol is not known', () => {
    const known = analysis(20, { analysis_symbol: 'XAUUSD' })
    expect(plan().analysis_card_id).toBe(known.id)
    const unknown = analysis(5)
    expect(plan().analysis_card_id).toBe(unknown.id)
  })

  it('keeps «ساخت #plan»\'s own link — the journal adds no marker of its own', () => {
    const own = analysis(60)
    analysis(5)
    const saved = plan({ analysis_card_id: own.id })
    expect(saved.analysis_card_id).toBe(own.id)
    expect(snapshotOf(saved)?.auto_analysis_card_id).toBeNull()
  })

  it('links nothing for a plan the sync made from a MetaTrader order — whose moment is the order\'s own', () => {
    analysis(5)
    const order = '2026-10-06T10:15:00+03:30'
    const synced = createCardWithBreakout(temp.db, makeCard(accountId, { kind: 'PLAN', day: '2026-10-06', ...POSITION, plan_source: 'PENDING_ORDER', occurred_at: order, created_at: SAVE, updated_at: SAVE }), BY_SYNC)
    expect(synced.analysis_card_id).toBeNull()
    expect(snapshotOf(synced)?.as_of).toBe(order)
  })

  it('his undo unlinks the card; the record of what the journal did stays', () => {
    const newest = analysis(10)
    const saved = plan()
    updateCard(temp.db, saved.id, { analysis_card_id: null }, SAVE, BY_OWNER)
    expect(getCard(temp.db, saved.id)?.analysis_card_id).toBeNull()
    expect(snapshotOf(saved)?.auto_analysis_card_id).toBe(newest.id)
  })
})

describe('the pending snapshot and its moment', () => {
  it('a #trade\'s is its entry; a kind with no breakout moment gets none', () => {
    const entry = '2026-10-06T11:41:00+03:30'
    const trade = createCardWithBreakout(temp.db, makeTradeCard(accountId, { occurred_at: entry, created_at: SAVE, updated_at: SAVE }), BY_SYNC)
    expect(snapshotOf(trade)).toMatchObject({ as_of: entry, auto_analysis_card_id: null, brk_computed_at: null })
    const note = createCardWithBreakout(temp.db, makeCard(accountId, { kind: 'ANALYSIS' }), BY_OWNER)
    expect(snapshotOf(note)).toBeUndefined()
  })

  it('a restore writes the card alone — its rows come from the file, never computed again', () => {
    const restored = createCard(temp.db, makeCard(accountId, { kind: 'PLAN', ...POSITION }), AS_RECORDED)
    expect(snapshotOf(restored)).toBeUndefined()
  })
})
