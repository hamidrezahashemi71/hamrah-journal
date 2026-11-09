import { describe, expect, it } from 'vitest'

import { CROSS_CHECK_BP, crossCheckOf, prepDayFactOf, prepPlayOf, prepSideOf, prepTrendOf } from './rules.ts'

describe('whose trend a prep plan follows (R2)', () => {
  it('his call first, then SIG-A’s proposal, then the indicator — an UNKNOWN proposal is no proposal', () => {
    expect(prepTrendOf('DOWN', 'UP', 'UP')).toEqual({ trend: 'DOWN', from: 'CALL' })
    expect(prepTrendOf(null, 'UP', 'RANGE')).toEqual({ trend: 'UP', from: 'PROPOSAL' })
    expect(prepTrendOf(null, 'UNKNOWN', 'DOWN')).toEqual({ trend: 'DOWN', from: 'INDICATOR' })
    expect(prepTrendOf(null, null, 'RANGE')).toEqual({ trend: 'RANGE', from: 'INDICATOR' })
  })
})

describe('the side of a level’s plan (R2)', () => {
  it.each([
    ['UP', ['LONG', 'LONG', 'LONG', 'LONG']],
    ['DOWN', ['SHORT', 'SHORT', 'SHORT', 'SHORT']],
    ['RANGE', ['SHORT', 'LONG', 'SHORT', 'LONG']],
  ] as const)('%s → PDH PDL OR-H OR-L', (trend, sides) => {
    expect((['PDH', 'PDL', 'OR-H', 'OR-L'] as const).map((kind) => prepSideOf(kind, trend))).toEqual(sides)
  })

  it('names PLAY-1 on a trend day and PLAY-2 on a range day', () => {
    expect([prepPlayOf('UP'), prepPlayOf('DOWN'), prepPlayOf('RANGE')]).toEqual(['PLAY_1', 'PLAY_1', 'PLAY_2'])
  })
})

describe('the cross-check — SIG-A’s row of record against the indicator', () => {
  const indicator = { label: 'RANGE', ratio_bp: 4257 } as const
  it('says nothing while SIG-A has no reading', () => {
    expect(crossCheckOf(null, indicator)).toEqual({ state: 'none' })
    expect(crossCheckOf({ label: 'UNKNOWN', ratio_bp: null }, indicator)).toEqual({ state: 'none' })
  })

  it('agrees at exactly 0.01 apart, and differs one ten-thousandth beyond', () => {
    expect(CROSS_CHECK_BP).toBe(100)
    expect(crossCheckOf({ label: 'RANGE', ratio_bp: 4257 }, indicator)).toEqual({ state: 'agree' })
    expect(crossCheckOf({ label: 'RANGE', ratio_bp: 4157 }, indicator)).toEqual({ state: 'agree' })
    expect(crossCheckOf({ label: 'RANGE', ratio_bp: 4357 }, indicator)).toEqual({ state: 'agree' })
    expect(crossCheckOf({ label: 'RANGE', ratio_bp: 4156 }, indicator)).toEqual({ state: 'differ', delta_bp: 101, labels_differ: false })
    expect(crossCheckOf({ label: 'RANGE', ratio_bp: 4358 }, indicator)).toEqual({ state: 'differ', delta_bp: 101, labels_differ: false })
  })

  it('differs on another label even when the ratios agree', () => {
    expect(crossCheckOf({ label: 'UP', ratio_bp: 4257 }, indicator)).toEqual({ state: 'differ', delta_bp: 0, labels_differ: true })
  })
})

describe('the day fact «پرپ انجام شد» — all three, or which is missing', () => {
  it('is done with his press, a context called and a #plan', () => {
    expect(prepDayFactOf({ confirmed: true, contextCalled: true, plans: 1 })).toEqual({ done: true })
  })

  it.each([
    [{ confirmed: false, contextCalled: true, plans: 2 }, ['CONFIRM']],
    [{ confirmed: true, contextCalled: false, plans: 2 }, ['CONTEXT']],
    [{ confirmed: true, contextCalled: true, plans: 0 }, ['PLANS']],
    [{ confirmed: false, contextCalled: false, plans: 0 }, ['CONFIRM', 'CONTEXT', 'PLANS']],
  ])('%o → not done, missing %o', (input, missing) => {
    expect(prepDayFactOf(input)).toEqual({ done: false, missing })
  })
})
