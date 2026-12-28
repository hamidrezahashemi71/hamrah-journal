import { describe, expect, it } from 'vitest'

import { type BulkCard, bulkBook, groupsOf } from './groups.ts'
import { mayHoldOrder, type PastedCard, refuseGroup, refusePasted } from './refusal.ts'

/**
 * **What a bulk change never touches** (SETUP-BULK-1, D-1189; the plan's §2.3). Red-proofs, each against this file alone: an open
 * trade let through; the order not asked; the checklist's answers passed over; a plan with no trade moved; that asked of the
 * pasted plans only; a play in the bin left behind.
 */
const card = (ref: string, extra: Partial<BulkCard> = {}): BulkCard => ({
  id: ref, ref, kind: 'TRADE', trade: true, day: '2026-11-23', occurred_at: '2026-11-23T12:55:00+03:30', symbol: 'XAUUSD', direction: 'SHORT',
  setup_id: 'OLD', from_plan_card_id: null, mt5_ticket: null, pyramid_id: null, leg_index: null, binned: false, answers: false, open: false, ...extra,
})
const plan = (ref: string, extra: Partial<BulkCard> = {}): BulkCard => card(ref, { kind: 'PLAN', trade: false, ...extra })
const PAIR = (trade: Partial<BulkCard> = {}, its: Partial<BulkCard> = {}): BulkCard[] => [card('T-1', { from_plan_card_id: 'P-1', ...trade }), plan('P-1', its)]

interface Asked { readonly pasted?: string; readonly twin?: boolean; readonly held?: (planId: string) => boolean }
const refuse = (cards: readonly BulkCard[], { pasted = 'T-1', twin = false, held = () => false }: Asked = {}) => {
  const book = bulkBook(cards)
  const [group] = groupsOf(book, [pasted])
  const reasons = refuseGroup(group ?? [], { book, target: 'NEW', twin, mayHoldOrder: held })
  return reasons === null ? null : Object.fromEntries(reasons)
}

describe('a code he pasted', () => {
  const pasted = (extra: Partial<PastedCard> = {}): PastedCard => ({ ref: 'T-1', card_id: 'T-1', account_id: 'here', account_name: 'Alpari', kind: 'TRADE', binned: false, carries: true, ...extra })

  it('is refused on its own card, in the order its reasons matter', () => {
    expect(refusePasted(undefined, 'here')).toEqual({ code: 'NOT_FOUND' })
    expect(refusePasted(pasted({ account_id: 'there', carries: false, binned: true }), 'here')).toEqual({ code: 'OTHER_ACCOUNT', account: 'Alpari' })
    expect(refusePasted(pasted({ kind: 'RESULT', carries: false, binned: true }), 'here')).toEqual({ code: 'NO_PLAY', kind: 'RESULT' })
    expect(refusePasted(pasted({ binned: true }), 'here')).toEqual({ code: 'BINNED' })
    expect(refusePasted(pasted(), 'here')).toBeNull()
  })
})

describe('a group that may not move', () => {
  it('moves when nothing in it is refused', () => {
    expect(refuse(PAIR())).toBeNull()
  })

  it('an open trade keeps its plan with it — the open one says so, the other names it', () => {
    expect(refuse(PAIR({ open: true }), { pasted: 'P-1' })).toEqual({ 'T-1': { code: 'OPEN' }, 'P-1': { code: 'GROUP', ref: 'T-1' } })
  })

  it('a plan whose order is or may be in MetaTrader keeps its trade', () => {
    expect(refuse(PAIR(), { held: (id) => id === 'P-1' })).toEqual({ 'P-1': { code: 'ORDER' }, 'T-1': { code: 'GROUP', ref: 'P-1' } })
  })

  it('a trade holding its play’s checklist answers — named with that play', () => {
    expect(refuse(PAIR({ answers: true }))).toEqual({ 'T-1': { code: 'CHECKLIST', setup_id: 'OLD' }, 'P-1': { code: 'GROUP', ref: 'T-1' } })
  })

  it('but not when its play does not change: only the plan is moved to where the trade is', () => {
    expect(refuse(PAIR({ answers: true, setup_id: 'NEW' }))).toBeNull()
  })

  it('a plan no trade was made from', () => {
    expect(refuse([plan('P-1')], { pasted: 'P-1' })).toEqual({ 'P-1': { code: 'NO_TRADE' } })
  })

  it('a plan brought along whose only trade is in the bin: open again, and its whole group stays', () => {
    const cards = [
      ...PAIR({ mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1', leg_index: 1 }),
      card('T-2', { from_plan_card_id: 'P-2', mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', leg_index: 2, setup_id: null, binned: true }),
      plan('P-2'),
    ]
    expect(refuse(cards)).toEqual({ 'P-2': { code: 'NO_TRADE' }, 'T-1': { code: 'GROUP', ref: 'P-2' }, 'P-1': { code: 'GROUP', ref: 'P-2' } })
  })

  it('and once he has changed that plan on its own card, the rest moves: it would not change any more', () => {
    const cards = [
      ...PAIR({ mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1', leg_index: 1 }),
      card('T-2', { from_plan_card_id: 'P-2', mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', leg_index: 2, setup_id: null, binned: true }),
      plan('P-2', { setup_id: 'NEW' }),
    ]
    expect(refuse(cards)).toBeNull()
  })

  it('a card in the bin with a play of its own: it would come back on the old one and split its pair', () => {
    expect(refuse(PAIR({}, { binned: true }))).toEqual({ 'T-1': { code: 'BINNED_MEMBER', ref: 'P-1' } })
    // With none it would come back saying nothing beside a trade that says one; the target's already, it comes back whole.
    expect(refuse(PAIR({}, { binned: true, setup_id: null }))).toEqual({ 'T-1': { code: 'BINNED_MEMBER', ref: 'P-1' } })
    expect(refuse(PAIR({}, { binned: true, setup_id: 'NEW' }))).toBeNull()
  })

  it('a leg in the bin with no play: let be while a live leg 1 says it, and never when it is leg 1 itself', () => {
    const legs = (first: Partial<BulkCard>, second: Partial<BulkCard>): BulkCard[] => [
      card('T-1', { mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1', leg_index: 1, ...first }), card('T-2', { mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', leg_index: 2, ...second }),
    ]
    expect(refuse(legs({}, { binned: true, setup_id: null }))).toBeNull()
    expect(refuse(legs({ binned: true, setup_id: null }, { setup_id: null }), { pasted: 'T-2' })).toEqual({ 'T-2': { code: 'BINNED_MEMBER', ref: 'T-1' } })
  })

  it('the mechanical player’s cards', () => {
    expect(refuse(PAIR(), { twin: true })).toEqual({ 'T-1': { code: 'TWIN' }, 'P-1': { code: 'TWIN' } })
  })

  it('says the first reason of the order, and asks MetaTrader nothing once an earlier one stands', () => {
    const asked: string[] = []
    const held = (id: string): boolean => { asked.push(id); return true }
    expect(refuse(PAIR({ open: true, answers: true }), { held, twin: true })).toEqual({ 'T-1': { code: 'OPEN' }, 'P-1': { code: 'GROUP', ref: 'T-1' } })
    expect(refuse([plan('P-1')], { pasted: 'P-1', held })).toEqual({ 'P-1': { code: 'NO_TRADE' } })
    expect(asked).toEqual([])
    expect(refuse(PAIR({ answers: true }), { held })).toMatchObject({ 'P-1': { code: 'ORDER' } })
    expect(asked).toEqual(['P-1'])
  })
})

describe('what S7’s key says of a plan’s orders', () => {
  it('nothing is or may be in MetaTrader: never sent, sent and over, filled, another scenario’s order', () => {
    for (const key of ['no-live', 'resend', 'plan-filled', 'sibling-live', 'sibling-filled', 'sibling-unread', 'sibling-by-hand', 'ticketed', 'by-hand']) expect(mayHoldOrder(key), key).toBe(false)
  })

  it('everything else may be — a live order, one waiting, one unknown, no facts, a key this does not know, no answer at all', () => {
    for (const key of ['plan-live', 'plan-cancelling', 'plan-waiting', 'plan-unknown', 'no-facts', 'settle-read', 'something-new', null]) expect(mayHoldOrder(key), String(key)).toBe(true)
  })
})
