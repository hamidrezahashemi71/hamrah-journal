import { describe, expect, it } from 'vitest'

import { CARD_KIND_IDS, type CardKindId } from '../card-kinds/types.ts'
import { moveRefusal } from './rules.ts'

/**
 * **What he may move, and why not** (FEED-MOVE-1, D-1181) — the rule the page offers by and the server refuses by. Red-proofs,
 * each against this file alone: the kind not asked; the nesting not asked; the record looked for directly under it only.
 */
const card = (kind: CardKindId, attached_to_card_id: string | null = null) => ({ kind, attached_to_card_id })

describe('moveRefusal', () => {
  it('lets his own analysis, plan and note move, and nothing MetaTrader or the journal wrote', () => {
    expect(CARD_KIND_IDS.map((kind) => [kind, moveRefusal(card(kind), [])])).toEqual([
      ['ANALYSIS', null], ['PLAN', null], ['TRADE', 'NOT_HIS'], ['RESULT', 'NOT_HIS'], ['NOTE', null], ['BALANCE', 'NOT_HIS'], ['LIVE', 'NOT_HIS'],
    ])
  })

  it('a card drawn under another is taken out first — whatever it carries', () => {
    expect([moveRefusal(card('NOTE', 'x'), []), moveRefusal(card('NOTE', 'x'), ['TRADE'])]).toEqual(['NESTED', 'NESTED'])
  })

  it('its own cards travel with it; one record among them, at any depth, keeps it where it is', () => {
    expect(moveRefusal(card('ANALYSIS'), ['PLAN', 'NOTE', 'PLAN'])).toBeNull()
    for (const record of ['TRADE', 'RESULT', 'LIVE', 'BALANCE'] as const) expect(moveRefusal(card('ANALYSIS'), ['PLAN', 'NOTE', record]), record).toBe('HOLDS_RECORD')
  })
})
