import { describe, expect, it } from 'vitest'

import type { CardKindId } from '../card-kinds/types.ts'
import { attachLinkWrite, attachRefusal, detachLinkClear, type AttachCard } from './rules.ts'

/**
 * **One card drawn under an older one: when, and what the drop writes** (LIVE-1 AMENDMENT A, rulings 2 and 5a) — every
 * refusal and every pair by hand. Red-proofs, each against this file alone: the comparison flipped (the downward case
 * red); the cycle check dropped (its case red); `settles` treated as his to set (the result's case red).
 */
let next = 0
function card(kind: CardKindId, time: string, more: Partial<AttachCard> = {}): AttachCard {
  next += 1
  return {
    id: `card-${String(next)}`, kind, account_id: 'acc', day: '2026-11-02', occurred_at: `2026-11-02T${time}:00+03:30`, sort_index: next,
    deleted_at: null, analysis_card_id: null, from_plan_card_id: null, settles_card_id: null, live_of_card_id: null, ...more,
  }
}

describe('attachRefusal — upward only, and only within one account and one day', () => {
  const older = card('NOTE', '10:00')
  const newer = card('NOTE', '11:00')

  it('takes a card under an older one, and refuses it under a newer one', () => {
    expect(attachRefusal(newer, older, [older.id])).toBeNull()
    expect(attachRefusal(older, newer, [newer.id])).toBe('NOT_ABOVE')
  })

  it('reads "above" as the day draws it: two at one minute go by their place in the day', () => {
    const first = card('NOTE', '12:00')
    const second = card('NOTE', '12:00')
    expect(attachRefusal(second, first, [first.id])).toBeNull()
    expect(attachRefusal(first, second, [second.id])).toBe('NOT_ABOVE')
  })

  it('refuses itself, a card in the bin, another account, another day, and a loop a later time edit could close', () => {
    expect(attachRefusal(newer, newer, [newer.id])).toBe('SELF')
    expect(attachRefusal(newer, { ...older, deleted_at: '2026-11-02T12:00:00+03:30' }, [older.id])).toBe('DELETED')
    expect(attachRefusal(newer, { ...older, account_id: 'other' }, [older.id])).toBe('OTHER_ACCOUNT')
    expect(attachRefusal(newer, { ...older, day: '2026-11-01' }, [older.id])).toBe('OTHER_DAY')
    // `older` is drawn under `newer` already (its chain runs up through it): the drop would make a loop.
    expect(attachRefusal(newer, older, [older.id, newer.id])).toBe('CYCLE')
  })

  it('never moves a #live — its place is its own trade', () => {
    const trade = card('TRADE', '09:00')
    const live = card('LIVE', '14:21', { live_of_card_id: trade.id })
    expect(attachRefusal(live, older, [older.id])).toBe('PLACED_BY_LINK')
  })
})

describe('the pair decides what the drop sets — one gesture, one meaning (ruling 5a)', () => {
  it('sets a plan’s analysis, whichever of the two is dropped on the other', () => {
    const analysis = card('ANALYSIS', '10:00')
    const plan = card('PLAN', '10:30')
    expect(attachRefusal(plan, analysis, [analysis.id])).toBeNull()
    expect(attachLinkWrite(plan, analysis)).toEqual({ cardId: plan.id, field: 'drawnFrom', column: 'analysis_card_id', value: analysis.id })
    const later = card('ANALYSIS', '11:00')
    expect(attachLinkWrite(later, plan)).toEqual({ cardId: plan.id, field: 'drawnFrom', column: 'analysis_card_id', value: later.id })
  })

  it('sets a trade’s plan only while it has none — write-once — and refuses one that already answers another plan', () => {
    const plan = card('PLAN', '10:00')
    const trade = card('TRADE', '10:40')
    expect(attachRefusal(trade, plan, [plan.id])).toBeNull()
    expect(attachLinkWrite(trade, plan)).toEqual({ cardId: trade.id, field: 'linkedFrom', column: 'from_plan_card_id', value: plan.id })
    expect(attachLinkWrite({ ...trade, from_plan_card_id: plan.id }, plan)).toBeNull()
    expect(attachRefusal({ ...trade, from_plan_card_id: 'another-plan' }, plan, [plan.id])).toBe('LINK_ELSEWHERE')
  })

  it('never sets a result’s trade — the sync’s — and takes the drop only where it already names that trade', () => {
    const trade = card('TRADE', '10:00')
    const result = card('RESULT', '11:00')
    expect(attachRefusal(result, trade, [trade.id])).toBe('LINK_NOT_HIS')
    expect(attachRefusal({ ...result, settles_card_id: 'another-trade' }, trade, [trade.id])).toBe('LINK_NOT_HIS')
    expect(attachRefusal({ ...result, settles_card_id: trade.id }, trade, [trade.id])).toBeNull()
    expect(attachLinkWrite({ ...result, settles_card_id: trade.id }, trade)).toBeNull()
  })

  it('sets nothing for a pair with no link — a note under a trade is narrative', () => {
    const trade = card('TRADE', '10:00')
    const note = card('NOTE', '10:05')
    expect(attachRefusal(note, trade, [trade.id])).toBeNull()
    expect(attachLinkWrite(note, trade)).toBeNull()
  })
})

describe('detachLinkClear — a detach undoes the nesting, and a link only his drop may clear', () => {
  it('clears a plan’s analysis while it still names that card, and never a trade’s plan', () => {
    const analysis = card('ANALYSIS', '10:00')
    const plan = card('PLAN', '10:30', { analysis_card_id: analysis.id })
    expect(detachLinkClear(plan, analysis)).toEqual({ cardId: plan.id, field: 'drawnFrom', column: 'analysis_card_id' })
    expect(detachLinkClear({ ...plan, analysis_card_id: 'another' }, analysis)).toBeNull()
    const trade = card('TRADE', '11:00', { from_plan_card_id: plan.id })
    expect(detachLinkClear(trade, plan)).toBeNull()
  })
})
