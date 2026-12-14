import { describe, expect, it } from 'vitest'

import { type BulkCard, bulkBook, groupsOf, moveOf } from './groups.ts'

/**
 * **What one pasted code moves** (SETUP-BULK-1, D-1189). Red-proofs, each against this file alone: the position not walked; leg 1
 * taken by `leg_index`; the walk stopped at a card in the bin; a later leg that follows leg 1 written.
 */
const card = (ref: string, extra: Partial<BulkCard> = {}): BulkCard => ({
  id: ref, ref, kind: 'TRADE', trade: true, day: '2026-11-23', occurred_at: '2026-11-23T12:55:00+03:30', symbol: 'XAUUSD', direction: 'SHORT',
  setup_id: 'NONE', from_plan_card_id: null, mt5_ticket: null, pyramid_id: null, leg_index: null, binned: false, answers: false, open: false, ...extra,
})
const plan = (ref: string, extra: Partial<BulkCard> = {}): BulkCard => card(ref, { kind: 'PLAN', trade: false, ...extra })

const groups = (cards: readonly BulkCard[], pasted: readonly string[]) => groupsOf(bulkBook(cards), pasted)
const names = (cards: readonly BulkCard[], pasted: readonly string[]): string[][] => groups(cards, pasted).map((group) => group.map((member) => member.card.ref))

/** A position of three legs, each with its plan — the third leg naming no play of its own, as his T-WC5PW's does. */
const POSITION: readonly BulkCard[] = [
  card('T-1', { from_plan_card_id: 'P-1', mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1', leg_index: 1 }),
  plan('P-1'),
  card('T-2', { from_plan_card_id: 'P-2', mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', leg_index: 2, setup_id: null }),
  plan('P-2'),
  card('T-3', { from_plan_card_id: 'P-3', mt5_ticket: 'DEAL:3', pyramid_id: 'DEAL:1', leg_index: 3, setup_id: null }),
  plan('P-3'),
]

describe('the cards one code brings', () => {
  it('a trade brings its plan, and a plan its trade — the same group either way', () => {
    const cards = [card('T-1', { from_plan_card_id: 'P-1' }), plan('P-1'), card('T-9'), plan('P-9')]
    expect(names(cards, ['T-1'])).toEqual([['T-1', 'P-1']])
    expect(names(cards, ['P-1'])).toEqual([['T-1', 'P-1']])
  })

  it('a plan with several trades moves them all, whichever is pasted', () => {
    const cards = [plan('P-1'), card('T-1', { from_plan_card_id: 'P-1' }), card('T-2', { from_plan_card_id: 'P-1' })]
    expect(names(cards, ['T-2'])).toEqual([['T-2', 'P-1', 'T-1']])
  })

  it('a position is one trade: the leg he did not paste comes along, with its plan, and each says what brought it', () => {
    const [group] = groups(POSITION, ['T-1', 'T-2'])
    expect(group?.map((member) => member.card.ref)).toEqual(['T-1', 'P-1', 'T-2', 'P-2', 'T-3', 'P-3'])
    const said = new Map(group?.map((member) => [member.card.ref, { why: member.why, beside: member.beside }]))
    expect(said.get('T-2')).toEqual({ why: null, beside: false })
    expect(said.get('P-2')).toEqual({ why: { by: 'plan', ref: 'T-2' }, beside: true })
    expect(said.get('T-3')).toEqual({ why: { by: 'leg', ref: 'T-1', leg: 3, follows: true }, beside: false })
    expect(said.get('P-3')).toEqual({ why: { by: 'plan', ref: 'T-3' }, beside: false })
  })

  it('a later leg pasted alone brings leg 1, its own plan and leg 1’s', () => {
    const [group] = groups(POSITION, ['T-3'])
    expect(group?.map((member) => member.card.ref).sort()).toEqual(['P-1', 'P-2', 'P-3', 'T-1', 'T-2', 'T-3'])
    expect(group?.find((member) => member.card.ref === 'T-1')?.why).toEqual({ by: 'leg', ref: 'T-3', leg: 1, follows: false })
  })

  it('two codes of one group are one group; two of two are two, in the order pasted', () => {
    const cards = [...POSITION, card('T-9', { from_plan_card_id: 'P-9' }), plan('P-9')]
    expect(names(cards, ['P-9', 'T-3', 'T-1']).map((group) => group.length)).toEqual([2, 6])
    expect(names(cards, ['T-9', 'T-9'])).toEqual([['T-9', 'P-9']])
  })

  it('walks through a card in the bin: what it ties stays tied, and it is in the group to be judged', () => {
    const cards = POSITION.map((one) => (one.ref === 'T-1' ? { ...one, binned: true } : one))
    expect(names(cards, ['T-2'])[0]).toContain('T-3')
    expect(names(cards, ['T-2'])[0]).toContain('T-1')
    // Reached by nothing but the plan in the bin, it still says what brought it: never as if he had pasted it.
    const pair = [card('T-1', { from_plan_card_id: 'P-1' }), plan('P-1', { binned: true }), card('T-2', { from_plan_card_id: 'P-1' })]
    expect(groups(pair, ['T-1'])[0]?.map((member) => [member.card.ref, member.why])).toEqual([['T-1', null], ['P-1', { by: 'plan', ref: 'T-1' }], ['T-2', { by: 'trade', ref: 'P-1' }]])
  })

  it('two trades with no ticket share nothing, and a code of no card here starts no group', () => {
    expect(names([card('T-1'), card('T-2')], ['T-1', 'X-1'])).toEqual([['T-1']])
  })

  it('reaches the end of a chain of 500 cards once', () => {
    // A chain no journal holds: each trade is a later leg of the position before it, and leg 1 of the next.
    const chain = Array.from({ length: 250 }, (_, at) => [
      plan(`P-${String(at)}`),
      card(`T-${String(at)}`, { from_plan_card_id: `P-${String(at)}`, mt5_ticket: `DEAL:${String(at)}`, pyramid_id: at === 0 ? null : `DEAL:${String(at - 1)}`, leg_index: at === 0 ? null : 2 }),
    ]).flat()
    for (const pasted of [['T-0'], ['T-249'], ['T-120', 'P-3']]) {
      const [group, ...more] = groups(chain, pasted)
      expect(more).toEqual([])
      expect(group).toHaveLength(500)
      expect(new Set(group?.map((member) => member.card.id)).size).toBe(500)
    }
  })
})

describe('what the move writes, and what changes in effect', () => {
  const moves = (cards: readonly BulkCard[], target = 'NEW') => {
    const book = bulkBook(cards)
    return Object.fromEntries(cards.map((one) => [one.ref, moveOf(book, one, target)]))
  }

  it('writes leg 1 and the plans; the legs that follow leg 1 change and are not written (D-412)', () => {
    const said = moves(POSITION)
    expect(said['T-1']).toEqual({ from: 'NONE', written: true, changes: true })
    expect(said['P-3']).toEqual({ from: 'NONE', written: true, changes: true })
    expect(said['T-2']).toEqual({ from: 'NONE', written: false, changes: true })
    expect(said['T-3']).toEqual({ from: 'NONE', written: false, changes: true })
  })

  it('writes a later leg with a play of its own, and leaves one that has the target already', () => {
    const own = (setup_id: string) => moves(POSITION.map((one) => (one.ref === 'T-2' ? { ...one, setup_id } : one)))['T-2']
    expect(own('OLD')).toEqual({ from: 'OLD', written: true, changes: true })
    expect(own('NEW')).toEqual({ from: 'NEW', written: false, changes: false })
  })

  it('writes the later legs themselves when no live card is leg 1 — in the bin, or never recorded', () => {
    const binned = moves(POSITION.map((one) => (one.ref === 'T-1' ? { ...one, binned: true } : one)))
    const never = moves(POSITION.filter((one) => one.ref !== 'T-1'))
    for (const said of [binned, never]) expect([said['T-2'], said['T-3']]).toEqual([{ from: null, written: true, changes: true }, { from: null, written: true, changes: true }])
  })

  it('finds leg 1 by its ticket, whatever the leg numbers say', () => {
    // The numbers are the wrong way round: the card holding the position's ticket is leg 1, not the one numbered 1.
    const cards = [
      card('T-A', { mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1', leg_index: 2 }),
      card('T-B', { mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', leg_index: 1, setup_id: null }),
    ]
    expect(moves(cards)).toEqual({ 'T-A': { from: 'NONE', written: true, changes: true }, 'T-B': { from: 'NONE', written: false, changes: true } })
  })

  it('a trade never tagged is written; one on the target is neither written nor changed', () => {
    expect(moves([card('T-1', { setup_id: null }), card('T-2', { setup_id: 'NEW' })])).toEqual({
      'T-1': { from: null, written: true, changes: true }, 'T-2': { from: 'NEW', written: false, changes: false },
    })
  })
})
