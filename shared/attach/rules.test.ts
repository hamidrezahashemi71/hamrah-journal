import { describe, expect, it } from 'vitest'

import type { CardKindId } from '../card-kinds/types.ts'
import { attachLinkWrite, attachRefusal as ruleOf, detachLinkClear, type AttachCard, type AttachFacts } from './rules.ts'

/**
 * **One card drawn under an older one: when, and what the drop writes** (LIVE-1 AMENDMENT A, rulings 2 and 5a) — every
 * refusal and every pair by hand. Red-proofs, each against this file alone: the comparison flipped (the downward case
 * red); the cycle check dropped (its case red); `settles` treated as his to set (the result's case red). FEED-MOVE-1's: the
 * direction by the card's own time, or by `feedKey` alone; `undo` asked the direction, or asked nothing.
 */
/** The rule as a drop asks it. `day` is what the list holds: it matters only once a card was moved, or the pair hangs from one. */
const attachRefusal = (child: AttachCard, parent: AttachCard, parentChain: readonly string[], day: readonly AttachCard[] = [], asked: AttachFacts['asked'] = 'whole') =>
  ruleOf(child, parent, { parentChain, day, asked })
let next = 0
function card(kind: CardKindId, time: string, more: Partial<AttachCard> = {}): AttachCard {
  next += 1
  return {
    id: `card-${String(next)}`, kind, account_id: 'acc', day: '2026-11-02', occurred_at: `2026-11-02T${time}:00+03:30`, sort_index: next,
    deleted_at: null, analysis_card_id: null, from_plan_card_id: null, settles_card_id: null, live_of_card_id: null,
    attached_to_card_id: null, moved_to_at: null, moved_to_index: null, ...more,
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

// FEED-MOVE-1 (D-1180; his ruling of 2026-11-30 13:40): "above" stays "older in the list" once he moves a card.
describe('attachRefusal — older in the list, not only by the clock', () => {
  const [buy, sell] = [card('PLAN', '13:16'), card('PLAN', '13:16')]
  const analysis = card('ANALYSIS', '13:20')
  const utc = (time: string): string => new Date(Date.parse(`2026-11-02T${time}:00+03:30`)).toISOString()

  it('an analysis moved before two older plans takes them, and goes under neither any more', () => {
    const moved = { ...analysis, moved_to_at: utc('13:16'), moved_to_index: buy.sort_index - 0.5 }
    const day = [buy, sell, moved]
    for (const plan of [buy, sell]) {
      expect([attachRefusal(plan, analysis, [analysis.id], [buy, sell, analysis]), attachRefusal(analysis, plan, [plan.id], [buy, sell, analysis])], 'before the move').toEqual(['NOT_ABOVE', null])
      expect([attachRefusal(plan, moved, [moved.id], day), attachRefusal(moved, plan, [plan.id], day)], 'after it').toEqual([null, 'NOT_ABOVE'])
    }
  })

  it('reads a nested card where the list draws it: under a card moved later, it is later too', () => {
    const moved = { ...buy, moved_to_at: utc('15:00'), moved_to_index: 0.5 }
    const under = card('NOTE', '13:17', { attached_to_card_id: moved.id })
    const day = [moved, under, analysis]
    expect(attachRefusal(analysis, under, [under.id, moved.id], day)).toBe('NOT_ABOVE')
    expect(attachRefusal(under, analysis, [analysis.id], day)).toBeNull()
    expect(attachRefusal(analysis, under, [under.id, moved.id], [under, analysis]), 'a parent in the bin or on another day draws nothing').toBeNull()
  })
})

describe('the undo of a detach — asked everything but the direction (D-1180)', () => {
  const child = card('TRADE', '10:00')
  const parent = card('PLAN', '11:00') // its time edited since, or moved

  it('goes back under a parent that is no longer older', () => {
    expect(attachRefusal(child, parent, [parent.id], [child, parent])).toBe('NOT_ABOVE')
    expect(attachRefusal(child, parent, [parent.id], [child, parent], 'undo')).toBeNull()
  })

  // Detach, move, undo: each allowed alone, together they would carry a trade past a newer one (data-integrity-reviewer, D-1181).
  it('of a card that is, or carries, a record: the direction is asked after all, whatever made its parent the later one', () => {
    const under = (one: AttachCard, carriesRecord: boolean) => ruleOf(child, one, { parentChain: [one.id], day: [child, one], asked: 'undo', carriesRecord })
    expect([under(parent, true), under(parent, false)]).toEqual(['NOT_ABOVE', null])
    expect(under(card('PLAN', '09:30'), true), 'and it goes back under one that is still older').toBeNull()
  })

  it('sets the link the detach cleared, and leaves one that names another card by now: it was never taken out', () => {
    const [plan, analysis] = [card('PLAN', '10:00'), card('ANALYSIS', '10:10')]
    expect(attachLinkWrite(analysis, plan, 'undo')).toMatchObject({ cardId: plan.id, value: analysis.id })
    const named = { ...plan, analysis_card_id: 'another' }
    expect(attachLinkWrite(analysis, named, 'undo')).toBeNull()
    expect(attachLinkWrite(analysis, named), 'a drop says which analysis it is from').toMatchObject({ cardId: plan.id, value: analysis.id })
  })

  it('is refused for everything else a drop is', () => {
    const undo = (one: AttachCard, other: AttachCard, chain: readonly string[] = [other.id]) => attachRefusal(one, other, chain, [one, other], 'undo')
    expect(undo(child, child)).toBe('SELF')
    expect(undo(card('LIVE', '10:00'), parent)).toBe('PLACED_BY_LINK')
    expect(undo(child, { ...parent, deleted_at: '2026-11-02T12:00:00+03:30' })).toBe('DELETED')
    expect(undo(child, { ...parent, account_id: 'other' })).toBe('OTHER_ACCOUNT')
    expect(undo(child, { ...parent, day: '2026-11-03' })).toBe('OTHER_DAY')
    expect(undo(child, parent, [parent.id, child.id])).toBe('CYCLE')
    expect(undo({ ...child, from_plan_card_id: 'another' }, parent)).toBe('LINK_ELSEWHERE')
    expect(undo(card('RESULT', '10:00'), card('TRADE', '11:00'))).toBe('LINK_NOT_HIS')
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
