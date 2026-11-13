import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { makeAccount, makeCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount } from './accounts.ts'
import { BY_OWNER } from './card-revisions.ts'
import { tagPlays, textsOf, untaggedOf } from './card-play.ts'
import { createCard, getCard } from './cards.ts'
import { deleteCard } from './deleted-cards.ts'

/**
 * **«تکمیل داده‌ها»'s list and its press, on a real journal** (PLAYS-1B item 1, D-996 … D-998). The list and the write share
 * one predicate (`ownPress`), so every card listed is one the press writes, and none other is.
 *
 * Red-proofs, each against this file alone: `setup_id IS NULL` dropped from the UPDATE (a plan's «بدون پلی» replaced by
 * its trade's press); the leg-1 clause dropped (a later leg with a live leg 1 written on its own); the ride-along run
 * without `withPlan` (today's strip would write a plan).
 */
let temp: TempDb
let account: string
beforeEach(() => {
  temp = makeTempDb()
  account = createAccount(temp.db, makeAccount({ opened_on: '2026-10-01' })).id
})
afterEach(() => { temp.cleanup() })

const AT = '2026-11-13T21:00:00+03:30'
const at = (day: string, hhmm: string): string => `${day}T${hhmm}:00+03:30`
const add = (card: Card): Card => createCard(temp.db, card, { by: 'owner' })
const trade = (day: string, hhmm: string, more: Partial<Card> = {}): Card => add(makeTradeCard(account, { day, occurred_at: at(day, hhmm), ...more }))
const plan = (day: string, hhmm: string, more: Partial<Card> = {}): Card => add(makeCard(account, { kind: 'PLAN', day, occurred_at: at(day, hhmm), body: 'plan', ...POSITION, ...more }))
const press = (cardIds: string[], setupId: string, withPlan = false) => tagPlays(temp.db, { accountId: account, cardIds, setupId, withPlan, at: AT, written: BY_OWNER })
const setupOf = (id: string): string | null | undefined => getCard(temp.db, id)?.setup_id
const revisionsOf = (id: string): number => (temp.db.prepare('SELECT COUNT(*) AS n FROM card_revisions WHERE card_id = ?').get(id) as { n: number }).n
const listed = (from = '2026-10-01', to = '2026-10-31'): string[] => untaggedOf(temp.db, account, from, to).map((card) => card.card_id)

describe('the list', () => {
  it('is every trade and plan of the range naming no play, oldest first; «بدون پلی» and a set play are not in it', () => {
    const late = trade('2026-10-21', '09:00')
    const early = trade('2026-10-20', '15:00')
    const missed = plan('2026-10-20', '10:00', { missed_at: '2026-10-20T07:00:00Z' })
    trade('2026-10-20', '11:00', { setup_id: 'NONE' })
    plan('2026-10-20', '12:00', { setup_id: 'SP2L@1.0' })
    trade('2026-09-30', '09:00') // before the range
    expect(listed()).toEqual([missed.id, early.id, late.id])
    expect(listed('2026-10-21', '2026-10-21')).toEqual([late.id])
  })

  it('leaves out a plan a listed trade was recorded from — it rides that trade’s press — but lists one whose trade has a play', () => {
    const ridden = plan('2026-10-20', '08:30')
    const rider = trade('2026-10-20', '09:00', { from_plan_card_id: ridden.id })
    const alone = plan('2026-10-20', '10:00')
    trade('2026-10-20', '10:30', { from_plan_card_id: alone.id, setup_id: 'NONE' })
    expect(listed()).toEqual([rider.id, alone.id])
    expect(untaggedOf(temp.db, account, '2026-10-01', '2026-10-31')[0]).toEqual({ card_id: rider.id, kind: 'TRADE', day: '2026-10-20', plan_card_id: ridden.id })
  })

  it('lists leg 1, not a later leg with a live leg 1 — and a later leg whose leg 1 is in the bin or was never recorded', () => {
    const leg1 = trade('2026-10-20', '09:00', { mt5_ticket: 'DEAL:1001', pyramid_id: 'DEAL:1001', leg_index: 1 })
    const follows = trade('2026-10-20', '09:20', { mt5_ticket: 'DEAL:1002', pyramid_id: 'DEAL:1001', leg_index: 2 })
    const binnedLeg1 = trade('2026-10-20', '10:00', { mt5_ticket: 'DEAL:2001', pyramid_id: 'DEAL:2001', leg_index: 1 })
    const orphan = trade('2026-10-20', '10:20', { mt5_ticket: 'DEAL:2002', pyramid_id: 'DEAL:2001', leg_index: 2 })
    deleteCard(temp.db, binnedLeg1.id, AT)
    const neverRecorded = trade('2026-10-20', '11:20', { mt5_ticket: 'DEAL:3002', pyramid_id: 'DEAL:3001', leg_index: 2 })
    expect(listed()).toEqual([leg1.id, orphan.id, neverRecorded.id])
    expect(listed()).not.toContain(follows.id)
  })

  it('lists a leg 1 filed before the range when a later leg in it names no play — its press settles both (reviewer, finding 2)', () => {
    const leg1 = trade('2026-10-19', '23:50', { mt5_ticket: 'DEAL:1001', pyramid_id: 'DEAL:1001', leg_index: 1 })
    trade('2026-10-20', '00:10', { mt5_ticket: 'DEAL:1002', pyramid_id: 'DEAL:1001', leg_index: 2 })
    expect(untaggedOf(temp.db, account, '2026-10-20', '2026-10-31')).toEqual([{ card_id: leg1.id, kind: 'TRADE', day: '2026-10-19', plan_card_id: null }])
    // Not when the leg in the range has a play of its own, or is in the bin: nothing in the range is left to settle.
    const named = trade('2026-10-18', '23:00', { mt5_ticket: 'DEAL:2001', pyramid_id: 'DEAL:2001', leg_index: 1 })
    trade('2026-10-20', '01:00', { mt5_ticket: 'DEAL:2002', pyramid_id: 'DEAL:2001', leg_index: 2, setup_id: 'NONE' })
    const binnedLeg = trade('2026-10-18', '22:00', { mt5_ticket: 'DEAL:3001', pyramid_id: 'DEAL:3001', leg_index: 1 })
    deleteCard(temp.db, trade('2026-10-20', '02:00', { mt5_ticket: 'DEAL:3002', pyramid_id: 'DEAL:3001', leg_index: 2 }).id, AT)
    expect(listed('2026-10-20', '2026-10-31')).toEqual([leg1.id])
    expect(listed('2026-10-20', '2026-10-31')).not.toContain(named.id)
    expect(listed('2026-10-20', '2026-10-31')).not.toContain(binnedLeg.id)
    press([leg1.id], 'NONE')
    expect(listed('2026-10-20', '2026-10-31')).toEqual([])
  })
})

describe('the press', () => {
  it('writes every listed card and nothing else: what is listed is what a press can write', () => {
    const leg1 = trade('2026-10-20', '09:00', { mt5_ticket: 'DEAL:1001', pyramid_id: 'DEAL:1001', leg_index: 1 })
    const follows = trade('2026-10-20', '09:20', { mt5_ticket: 'DEAL:1002', pyramid_id: 'DEAL:1001', leg_index: 2 })
    const orphan = trade('2026-10-20', '10:20', { mt5_ticket: 'DEAL:2002', pyramid_id: 'DEAL:2001', leg_index: 2 })
    const missed = plan('2026-10-20', '11:00', { missed_at: '2026-10-20T07:30:00Z' })
    const all = listed()
    expect(press([...all, follows.id], 'NONE')).toEqual({ tagged: [leg1.id, orphan.id, missed.id], skipped: [follows.id] })
    expect([setupOf(leg1.id), setupOf(follows.id), setupOf(orphan.id), setupOf(missed.id)]).toEqual(['NONE', null, 'NONE', 'NONE'])
    expect(listed()).toEqual([])
  })

  it('takes the trade’s blank plan along only when asked (the screen), each card its own history row', () => {
    const ridden = plan('2026-10-20', '08:30')
    const rider = trade('2026-10-20', '09:00', { from_plan_card_id: ridden.id })
    const before = [revisionsOf(rider.id), revisionsOf(ridden.id)]
    expect(press([rider.id], 'SP2L@1.0', true)).toEqual({ tagged: [rider.id, ridden.id], skipped: [] })
    expect([setupOf(rider.id), setupOf(ridden.id)]).toEqual(['SP2L@1.0', 'SP2L@1.0'])
    expect([revisionsOf(rider.id), revisionsOf(ridden.id)]).toEqual([(before[0] ?? 0) + 1, (before[1] ?? 0) + 1])

    // Today's strip never asks: the plan stays as it was, and is then listed on its own.
    const strip = plan('2026-10-21', '08:30')
    const fromStrip = trade('2026-10-21', '09:00', { from_plan_card_id: strip.id })
    expect(press([fromStrip.id], 'NONE')).toEqual({ tagged: [fromStrip.id], skipped: [] })
    expect(setupOf(strip.id)).toBeNull()
    expect(listed()).toEqual([strip.id])
  })

  it('never replaces the plan’s play, «بدون پلی» included — and writes a plan named again in the same list once', () => {
    const decided = plan('2026-10-20', '08:30', { setup_id: 'NONE' })
    const rider = trade('2026-10-20', '09:00', { from_plan_card_id: decided.id })
    expect(press([rider.id], 'SP2L@1.0', true)).toEqual({ tagged: [rider.id], skipped: [] })
    expect(setupOf(decided.id)).toBe('NONE')

    const blank = plan('2026-10-21', '08:30')
    const second = trade('2026-10-21', '09:00', { from_plan_card_id: blank.id })
    expect(press([second.id, blank.id], 'NONE', true)).toEqual({ tagged: [second.id, blank.id], skipped: [] })
    expect(revisionsOf(blank.id)).toBe(2) // its creation, and the one press
  })

  it('leaves a plan in the bin as it was', () => {
    const binned = plan('2026-10-20', '08:30')
    const rider = trade('2026-10-20', '09:00', { from_plan_card_id: binned.id })
    deleteCard(temp.db, binned.id, AT)
    expect(press([rider.id], 'NONE', true)).toEqual({ tagged: [rider.id], skipped: [] })
    expect(temp.db.prepare('SELECT setup_id FROM cards WHERE id = ?').get(binned.id)).toEqual({ setup_id: null }) // cards-visibility: the binned row read on purpose
  })
})

describe('the texts', () => {
  it('are the live cards’ own, by id — a card in the bin says nothing', () => {
    const one = plan('2026-10-20', '08:30', { body: 'buy the pullback' })
    const binned = plan('2026-10-20', '09:30', { body: 'gone' })
    deleteCard(temp.db, binned.id, AT)
    expect([...textsOf(temp.db, [one.id, binned.id, one.id])]).toEqual([[one.id, 'buy the pullback']])
    expect(textsOf(temp.db, []).size).toBe(0)
  })
})
