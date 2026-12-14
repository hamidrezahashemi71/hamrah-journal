import { describe, expect, it } from 'vitest'

import type { AttachCard } from '../../../shared/attach/rules.ts'
import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import { decideAttach } from './decide.ts'

/**
 * UX-12 item 7 (D-1115): the decision with no database. Red-proofs, each against this file alone: a parent that is not there
 * allowed; the refusal not asked; the link of an allowed pair dropped; the chain, the day or what is asked not handed on.
 */
const { ANALYSIS, PLAN, TRADE, NOTE, LIVE } = CARD_KINDS
const card = (id: string, kind: AttachCard['kind'], minute: string, more: Partial<AttachCard> = {}): AttachCard => ({
  id, kind, account_id: 'a', day: '2026-12-01', occurred_at: `2026-12-01T10:${minute}:00+03:30`, sort_index: Number(minute),
  deleted_at: null, analysis_card_id: null, from_plan_card_id: null, settles_card_id: null, live_of_card_id: null,
  attached_to_card_id: null, moved_to_at: null, moved_to_index: null, ...more,
})
const decide = (child: AttachCard, parent: AttachCard | null, chain: readonly string[] = parent === null ? [] : [parent.id]) => decideAttach(child, parent, { parentChain: chain, day: [], asked: 'whole' })

describe('decideAttach', () => {
  const trade = card('t', TRADE.id, '00')
  const note = card('n', NOTE.id, '10')

  it('draws a note under anything older, and writes no link with it', () => {
    for (const kind of [TRADE.id, PLAN.id, ANALYSIS.id, NOTE.id, LIVE.id]) expect(decide(note, card('p', kind, '00'))).toEqual({ refusal: null, link: null })
  })

  it('names the link the pair shares, on the card that holds it', () => {
    const plan = card('p', PLAN.id, '00')
    const analysis = card('x', ANALYSIS.id, '10')
    expect(decide(analysis, plan)).toEqual({ refusal: null, link: { cardId: 'p', field: 'drawnFrom', column: 'analysis_card_id', value: 'x' } })
    expect(decide(card('t2', TRADE.id, '10'), plan)).toEqual({ refusal: null, link: { cardId: 't2', field: 'linkedFrom', column: 'from_plan_card_id', value: 'p' } })
    expect(decide(analysis, { ...plan, analysis_card_id: 'x' })).toEqual({ refusal: null, link: null })
    expect(decide(card('p2', PLAN.id, '10'), plan), 'a plan under a plan is narrative').toEqual({ refusal: null, link: null })
  })

  it('refuses, each with its reason, and then names no link', () => {
    expect(decide(note, null)).toEqual({ refusal: 'DELETED' })
    expect(decide(note, { ...trade, deleted_at: '2026-12-01T11:00:00+03:30' })).toEqual({ refusal: 'DELETED' })
    expect(decide(note, note)).toEqual({ refusal: 'SELF' })
    expect(decide(card('l', LIVE.id, '10'), trade)).toEqual({ refusal: 'PLACED_BY_LINK' })
    expect(decide(note, { ...trade, account_id: 'b' })).toEqual({ refusal: 'OTHER_ACCOUNT' })
    expect(decide(note, { ...trade, day: '2026-11-30' })).toEqual({ refusal: 'OTHER_DAY' })
    expect(decide(note, card('later', TRADE.id, '20'))).toEqual({ refusal: 'NOT_ABOVE' })
    expect(decide(note, trade, ['t', 'n'])).toEqual({ refusal: 'CYCLE' })
    expect(decide(card('t2', TRADE.id, '10', { from_plan_card_id: 'other' }), card('p', PLAN.id, '00'))).toEqual({ refusal: 'LINK_ELSEWHERE' })
  })

  // FEED-MOVE-1 (D-1180).
  it('hands on the day, and how much is asked', () => {
    const later = card('later', TRADE.id, '20')
    expect(decideAttach(note, later, { parentChain: ['later'], day: [], asked: 'undo' }), 'the undo of a detach: its parent was re-timed since').toEqual({ refusal: null, link: null })
    const named = card('p', PLAN.id, '00', { analysis_card_id: 'another' })
    expect(decideAttach(card('x', ANALYSIS.id, '10'), named, { parentChain: ['p'], day: [], asked: 'undo' }), 'a link the detach never took out').toEqual({ refusal: null, link: null })
    const moved = card('root', TRADE.id, '00', { moved_to_at: new Date(Date.parse(later.occurred_at)).toISOString(), moved_to_index: 20.5 })
    const under = { ...note, attached_to_card_id: 'root' }
    expect(decideAttach(under, later, { parentChain: ['later'], day: [later, moved, under], asked: 'whole' }), 'drawn after it, under a card he moved').toEqual({ refusal: null, link: null })
  })
})
