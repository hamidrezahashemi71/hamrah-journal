import { describe, expect, it } from 'vitest'

import { legFor, pyramidColumns, pyramidOptions } from './pyramidChoice.ts'

/**
 * **The pyramid a `#trade`'s form may name** (5L-B2). The form corrects the sync's proposal; it works nothing out.
 *
 * Red-proofs, each run against this file alone (six): a trade typed by hand offered as the first leg of its own
 * pyramid; the other side's trades offered; a deleted card offered; the card's own pyramid dropped when its first leg
 * is on another day; a pyramid written with no leg; a leg of zero taken — each turned a case below red.
 */
const leg = (id: string, ticket: string | null, more: Partial<Parameters<typeof pyramidOptions>[2][number]> = {}) => ({
  id, symbol: 'XAUUSD', direction: 'LONG' as const, mt5_ticket: ticket, pyramid_id: null, occurred_at: `2026-10-06T12:0${id}:00+03:30`, deleted_at: null, ...more,
})
const GOLD_LONG = { symbol: 'XAUUSD', direction: 'LONG' }

describe('the pyramids a trade may name', () => {
  it('offers a filled trade its own deal, as the first leg of a pyramid it begins', () => {
    expect(pyramidOptions({ id: '1', mt5_ticket: 'DEAL:10', pyramid_id: null }, GOLD_LONG, [])).toEqual([{ value: 'DEAL:10', from: 'own', occurred_at: null }])
  })

  it('offers a trade he typed by hand nothing of its own: it has no deal to be named after', () => {
    expect(pyramidOptions({ id: '1', mt5_ticket: null, pyramid_id: null }, GOLD_LONG, [])).toEqual([])
    expect(pyramidOptions(undefined, GOLD_LONG, [])).toEqual([])
  })

  it('offers each other pyramid of the day on the same symbol and side once, named by its first leg', () => {
    const day = [leg('1', 'DEAL:10', { pyramid_id: 'DEAL:10' }), leg('2', 'DEAL:20', { pyramid_id: 'DEAL:10' }), leg('3', 'DEAL:30')]
    expect(pyramidOptions({ id: '9', mt5_ticket: 'DEAL:90', pyramid_id: null }, GOLD_LONG, day)).toEqual([
      { value: 'DEAL:90', from: 'own', occurred_at: null },
      { value: 'DEAL:10', from: 'other', occurred_at: '2026-10-06T12:01:00+03:30' },
      { value: 'DEAL:30', from: 'other', occurred_at: '2026-10-06T12:03:00+03:30' },
    ])
  })

  it('leaves out the card itself, the other side, another symbol, a deleted card, and a card with no deal', () => {
    const day = [
      leg('9', 'DEAL:90'), leg('2', 'DEAL:20', { direction: 'SHORT' }), leg('3', 'DEAL:30', { symbol: 'US30' }),
      leg('4', 'DEAL:40', { deleted_at: '2026-10-06T13:00:00+03:30' }), leg('5', null), leg('6', 'ORDER:60'),
    ]
    expect(pyramidOptions({ id: '9', mt5_ticket: 'DEAL:90', pyramid_id: null }, GOLD_LONG, day).map((option) => option.from)).toEqual(['own'])
    expect(pyramidOptions({ id: '9', mt5_ticket: null, pyramid_id: null }, { symbol: null, direction: null }, [leg('5', 'DEAL:50', { symbol: null, direction: null })])).toEqual([])
  })

  /** Leg 2 of a pyramid whose first leg was written on yesterday's tab: what the card holds is still a choice. */
  it('keeps the pyramid the card already names when no card of the day stands for it', () => {
    expect(pyramidOptions({ id: '2', mt5_ticket: 'DEAL:20', pyramid_id: 'DEAL:10' }, GOLD_LONG, [])).toEqual([
      { value: 'DEAL:20', from: 'own', occurred_at: null }, { value: 'DEAL:10', from: 'kept', occurred_at: null },
    ])
    // Named by the leg that IS on the day, when the first leg is not.
    expect(pyramidOptions({ id: '3', mt5_ticket: null, pyramid_id: 'DEAL:10' }, GOLD_LONG, [leg('2', 'DEAL:20', { pyramid_id: 'DEAL:10' })])).toEqual([
      { value: 'DEAL:10', from: 'other', occurred_at: '2026-10-06T12:02:00+03:30' },
    ])
  })
})

describe('the two boxes as the two columns', () => {
  it('writes both or neither', () => {
    expect(pyramidColumns('', '')).toEqual({ pyramid_id: null, leg_index: null })
    expect(pyramidColumns('', '2')).toEqual({ pyramid_id: null, leg_index: null })
    expect(pyramidColumns('DEAL:10', ' 2 ')).toEqual({ pyramid_id: 'DEAL:10', leg_index: 2 })
    expect(pyramidColumns('DEAL:10', '99')).toEqual({ pyramid_id: 'DEAL:10', leg_index: 99 })
  })

  it.each(['', '0', '100', '1.5', '-1', 'two'])('refuses %o as a leg of a chosen pyramid', (text) => {
    expect(pyramidColumns('DEAL:10', text)).toBeNull()
  })

  it('starts the leg box at 1 for his own pyramid and at 2 for another’s', () => {
    expect([legFor({ value: 'DEAL:10', from: 'own', occurred_at: null }), legFor({ value: 'DEAL:10', from: 'other', occurred_at: null }), legFor(undefined)]).toEqual(['1', '2', ''])
  })
})
