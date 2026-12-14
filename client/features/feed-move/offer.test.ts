import { describe, expect, it } from 'vitest'

import { CARD_KIND_IDS, type CardKindId } from '../../../shared/card-kinds/types.ts'
import { moveHold } from './offer.ts'

/** **What the page offers to move** (FEED-MOVE-1, D-1184) — the server's rule and the filter's. Red-proof, this file alone: the filter not asked. */
const card = (id: string, kind: CardKindId, attached_to_card_id: string | null = null) => ({ id, kind, attached_to_card_id })

describe('moveHold', () => {
  it('lets his own kinds move, and keeps every other at its own time', () => {
    const holds = CARD_KIND_IDS.map((kind) => [kind, moveHold(card('one', kind), [card('one', kind)], 'offered')])
    expect(holds.filter(([, hold]) => hold === null).map(([kind]) => kind)).toEqual(['ANALYSIS', 'PLAN', 'NOTE'])
    expect(holds.filter(([, hold]) => hold !== null).every(([, hold]) => hold === 'NOT_HIS')).toBe(true)
  })

  it('looks under the card at every depth, in the day it was handed, and survives a loop', () => {
    const root = card('root', 'ANALYSIS')
    const under = [card('child', 'PLAN', 'root'), card('deeper', 'NOTE', 'child')]
    expect(moveHold(root, [root, ...under], 'offered')).toBeNull()
    expect(moveHold(root, [root, ...under, card('record', 'TRADE', 'deeper')], 'offered')).toBe('HOLDS_RECORD')
    expect(moveHold(card('child', 'PLAN', 'root'), [root, ...under], 'offered')).toBe('NESTED')
    expect(moveHold(root, [root, card('a', 'NOTE', 'b'), card('b', 'NOTE', 'a'), card('c', 'NOTE', 'root')], 'offered')).toBeNull()
  })

  it('moves nothing while a filter is on — and says the card’s own reason first', () => {
    expect(moveHold(card('one', 'PLAN'), [card('one', 'PLAN')], 'filtered')).toBe('FILTERED')
    expect(moveHold(card('one', 'PLAN', 'x'), [], 'filtered')).toBe('NESTED')
  })
})
