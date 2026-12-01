import { describe, expect, it } from 'vitest'

import type { AttachCard } from '../../../shared/attach/rules.ts'
import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import { decideAttach } from './decide.ts'

/**
 * UX-12 item 7 (D-1115): the decision with no database. Red-proofs, each against this file alone: a parent that is not there
 * allowed; the refusal not asked; the link of an allowed pair dropped; the chain not handed on.
 */
const { ANALYSIS, PLAN, TRADE, NOTE, LIVE } = CARD_KINDS
const card = (id: string, kind: AttachCard['kind'], minute: string, more: Partial<AttachCard> = {}): AttachCard => ({
  id, kind, account_id: 'a', day: '2026-12-01', occurred_at: `2026-12-01T10:${minute}:00+03:30`, sort_index: Number(minute),
  deleted_at: null, analysis_card_id: null, from_plan_card_id: null, settles_card_id: null, live_of_card_id: null, ...more,
})
const decide = (child: AttachCard, parent: AttachCard | null, chain: readonly string[] = parent === null ? [] : [parent.id]) => decideAttach(child, parent, chain)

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
})
