import { describe, expect, it } from 'vitest'

import { CARD_KIND_IDS } from '../../../../shared/card-kinds/types.ts'
import { CARD_KIND_UI, getCardKindUi } from './index.ts'

/**
 * The client half of the §3 recipe, made mechanically true.
 *
 * `Record<CardKindId, CardKindUi>` already makes a missing registration a compile error. This
 * catches the other half: a registration that exists but is not wired to anything renderable —
 * which would be a silently blank row rather than an error, and would only be noticed by
 * scrolling past the card that failed to draw.
 */
describe('every card kind has a View on the client', () => {
  it.each([...CARD_KIND_IDS])('%s is registered and renderable', (id) => {
    const ui = getCardKindUi(id)
    expect(ui, `${id} has no entry in CARD_KIND_UI`).toBeDefined()
    expect(typeof ui.View, `${id}'s View is not a component`).toBe('function')
  })

  it('registers exactly the kinds the shared registry declares, and no extras', () => {
    expect(Object.keys(CARD_KIND_UI).sort()).toEqual([...CARD_KIND_IDS].sort())
  })
})
