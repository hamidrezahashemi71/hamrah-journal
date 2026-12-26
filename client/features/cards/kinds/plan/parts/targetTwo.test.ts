import { describe, expect, it } from 'vitest'

import { evenSplit } from '../../../../../../shared/schemas/plan-parts.ts'
import { CLOSED, columnsOf, draftOf, fromDraft, isOpen, openedOn, openingState, problemsOf, shownOf, type PlanNow, type TargetTwoState } from './targetTwo.ts'

/**
 * **The second target and its halves on the plan form** (PLAN-PARTS-2, D-1236).
 *
 * Red-proofs, this file alone: the second half rounded up; a saved split of his replaced when the total moves; an untouched
 * price sent as text; the symbol not asked (`isOpen`); a closed one sending its columns; `isBeyondFirst` not asked.
 */
const NOW: PlanNow = { symbol: 'XAUUSD', direction: 'LONG', scale: 100, lotStep: 1, targetScaled: 416_000, totalLots: 17 }
const SAVED = { symbol: 'XAUUSD', target2_price_scaled: 417_000, part1_lots_hundredths: 9, volume_lots_hundredths: 17 }
const typed = (over: Partial<TargetTwoState> = {}): TargetTwoState => ({ ...openedOn('XAUUSD'), target2: '4170', ...over })
const NONE = { target2_price_scaled: null, part1_lots_hundredths: null }

describe('the halves a total opens on', () => {
  it.each([[17, 1, 9], [16, 1, 8], [2, 1, 1], [3, 1, 2], [30, 10, 20], [50, 10, 30], [40, 10, 20]])('%i hundredths by a step of %i: the first half is %i', (total, step, first) => {
    expect(evenSplit(total, step)).toBe(first)
  })
  it('is none when the smallest step cannot be parted, or there is no total', () => {
    expect([evenSplit(1, 1), evenSplit(10, 10), evenSplit(null, 1)]).toEqual([null, null, null])
  })
})

describe('what the boxes hold', () => {
  it('the first half follows the total until he types one — then it is his', () => {
    expect(shownOf(typed(), undefined, NOW)).toEqual({ target2: '4170', part1: '0.09', part2: 8 })
    expect(shownOf(typed(), undefined, { ...NOW, totalLots: 30 })).toMatchObject({ part1: '0.15', part2: 15 })
    expect(shownOf(typed({ part1: '0.05' }), undefined, { ...NOW, totalLots: 30 })).toMatchObject({ part1: '0.05', part2: 25 })
  })

  it('a saved split that is the total’s own still follows a new total; one of his does not', () => {
    const open = openingState(SAVED)
    expect(columnsOf(open, SAVED, { ...NOW, totalLots: 20 }).part1_lots_hundredths).toBe(10)
    const his = { ...SAVED, part1_lots_hundredths: 3 }
    expect(columnsOf(openingState(his), his, { ...NOW, totalLots: 20 }).part1_lots_hundredths).toBe(3)
  })

  it('an untouched saved pair is sent as it is held — before the symbol’s scale is known too, and never shown raw', () => {
    const early = { ...NOW, scale: null, lotStep: null }
    expect(shownOf(openingState(SAVED), SAVED, early).target2).toBe('')
    expect(columnsOf(openingState(SAVED), SAVED, early)).toEqual({ target2_price_scaled: 417_000, part1_lots_hundredths: 9 })
    expect(shownOf(openingState(SAVED), SAVED, NOW)).toEqual({ target2: '4170.00', part1: '0.09', part2: 8 })
  })
})

describe('the two columns', () => {
  it('go together, and are both null once closed, on another symbol, or with no position on the card', () => {
    expect(columnsOf(typed(), undefined, NOW)).toEqual({ target2_price_scaled: 417_000, part1_lots_hundredths: 9 })
    expect(columnsOf(CLOSED, SAVED, NOW)).toEqual(NONE)
    expect(columnsOf(openingState(SAVED), SAVED, { ...NOW, symbol: 'US30' })).toEqual(NONE)
    expect(columnsOf(openingState(SAVED), SAVED, { ...NOW, symbol: null })).toEqual(NONE)
    expect(problemsOf(openingState(SAVED), SAVED, { ...NOW, symbol: null })).toEqual({})
    expect([isOpen(CLOSED, NOW), isOpen(openingState(undefined), NOW)]).toEqual([false, false])
  })
})

describe('what refuses the save', () => {
  const says = (state: TargetTwoState, now: Partial<PlanNow> = {}): (string | undefined)[] => {
    const found = problemsOf(state, undefined, { ...NOW, ...now })
    return [found.target2_price_scaled?.key, found.part1_lots_hundredths?.key]
  }
  it.each([
    ['a good pair', typed(), {}, [undefined, undefined]],
    ['an empty second target', typed({ target2: '' }), {}, ['empty', undefined]],
    ['one that is no price', typed({ target2: '41o7' }), {}, ['unreadable', undefined]],
    ['one finer than the symbol', typed({ target2: '4170.123' }), {}, ['unreadable', undefined]],
    ['one at the first', typed({ target2: '4160' }), {}, ['notBeyond', undefined]],
    ['one above, on a SHORT', typed(), { direction: 'SHORT' }, ['notBeyond', undefined]],
    ['no first target', typed(), { targetScaled: null }, ['needsFirst', undefined]],
    ['no total', typed(), { totalLots: null }, [undefined, 'needsTotal']],
    ['a total with no second half in it', typed(), { totalLots: 1 }, [undefined, 'tooSmall']],
    ['a first half of the whole total', typed({ part1: '0.17' }), {}, [undefined, 'range']],
    ['a first half he emptied', typed({ part1: '' }), {}, [undefined, 'emptyHalf']],
    ['a first half that is no volume', typed({ part1: '0.0x' }), {}, [undefined, 'unreadable']],
    ['a first half of zero', typed({ part1: '0' }), {}, [undefined, 'emptyHalf']],
  ] as const)('%s', (_name, state, now, keys) => {
    expect(says(state, now)).toEqual(keys)
  })
})

describe('its draft', () => {
  it('comes back as it was — typed, untouched or closed — and a draft from before it leaves the opening', () => {
    const open = openingState(SAVED)
    for (const state of [typed(), typed({ part1: '0.05' }), open, CLOSED]) expect(fromDraft(draftOf(state), open)).toEqual(state)
    expect(fromDraft({ body: 'x' }, open)).toBe(open)
  })
})
