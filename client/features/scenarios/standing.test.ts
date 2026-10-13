import { describe, expect, it } from 'vitest'

import type { ScenarioMember } from '../../../shared/schemas/scenario.ts'
import { alternativeShown, alternativesOf, isNotTaken } from './standing.ts'

/**
 * **Where a plan stands among its alternatives** (PLAN-1).
 *
 * Red-proofs, each a mutation of `standing.ts` run against this file alone, each red: a plan listed among its own
 * alternatives; another group's plans listed; "not taken" said of a plan that is no longer open (filled itself, or
 * withdrawn); said of one whose alternative was only withdrawn.
 */
const G = '5c3e0000-0000-4000-8000-000000000001'
const H = '5c3e0000-0000-4000-8000-000000000002'
const member = (id: string, state: ScenarioMember['state'], group = G): ScenarioMember => ({
  id, group_id: group, label: id, day: '2026-10-13', occurred_at: '2026-10-13T09:30:00+03:30', state, ticketed: false,
})

describe('alternativesOf', () => {
  const members = [member('sell', 'open'), member('buy', 'open'), member('third', 'closed'), member('other', 'open', H)]

  it('lists the other plans of its own group, in the order given — never itself, never another group’s', () => {
    expect(alternativesOf(members, 'sell').map((one) => one.id)).toEqual(['buy', 'third'])
    expect(alternativesOf(members, 'other')).toEqual([])
  })

  it('lists none for a plan that is in no group', () => {
    expect(alternativesOf(members, 'alone')).toEqual([])
  })
})

describe('isNotTaken', () => {
  it('is true of a plan still open beside an alternative that was filled', () => {
    const members = [member('sell', 'filled'), member('buy', 'open')]
    expect(isNotTaken(members, 'buy')).toBe(true)
    // The one that was taken is not "not taken".
    expect(isNotTaken(members, 'sell')).toBe(false)
  })

  it('is false while neither is filled, and when the other was only withdrawn', () => {
    expect(isNotTaken([member('sell', 'open'), member('buy', 'open')], 'buy')).toBe(false)
    expect(isNotTaken([member('sell', 'closed'), member('buy', 'open')], 'buy')).toBe(false)
  })

  it('is false of a plan that is no longer open: withdrawn, or filled as well', () => {
    expect(isNotTaken([member('sell', 'filled'), member('buy', 'closed')], 'buy')).toBe(false)
    expect(isNotTaken([member('sell', 'filled'), member('buy', 'filled')], 'buy')).toBe(false)
  })

  it('is false across groups, and for a plan in none', () => {
    expect(isNotTaken([member('sell', 'filled', H), member('buy', 'open')], 'buy')).toBe(false)
    expect(isNotTaken([member('sell', 'filled')], 'alone')).toBe(false)
  })
})

describe('alternativeShown', () => {
  it('is the first alternative he wrote, and nothing for a new plan or one that stands alone', () => {
    const members = [member('sell', 'open'), member('buy', 'open'), member('third', 'open')]
    expect(alternativeShown(members, 'third')).toBe('sell')
    expect(alternativeShown(members, 'sell')).toBe('buy')
    expect(alternativeShown(members, undefined)).toBe('')
    expect(alternativeShown(members, 'alone')).toBe('')
  })
})
