import { describe, expect, it } from 'vitest'

import { planLinkRefusal, type LinkingCard } from './link.ts'

/**
 * D-091, as a table. The DDL already refuses a link to a card that does not exist and a link on any
 * kind but TRADE; what it cannot see is the row on the other end. These are the two facts about that
 * row that matter — its kind and its account — plus the cases a caller could get wrong.
 */

const ACCOUNT = 'acc-1'

const trade = (overrides: Partial<LinkingCard> = {}): LinkingCard => ({
  id: 'trade-1',
  kind: 'TRADE',
  account_id: ACCOUNT,
  from_plan_card_id: 'plan-1',
  ...overrides,
})

describe('planLinkRefusal', () => {
  it('allows a trade recorded from a plan in the same account', () => {
    expect(planLinkRefusal(trade(), { kind: 'PLAN', account_id: ACCOUNT })).toBeNull()
  })

  it('allows a trade with no link at all — most were never planned in the app', () => {
    expect(planLinkRefusal(trade({ from_plan_card_id: null }), null)).toBeNull()
  })

  /** Never a note, an analysis, a result — or another trade. Only an intention can be compared with. */
  it.each(['ANALYSIS', 'TRADE', 'RESULT', 'NOTE'] as const)('refuses a trade recorded from a %s', (kind) => {
    const refusal = planLinkRefusal(trade(), { kind, account_id: ACCOUNT })
    expect(refusal).toBe(`a trade can only be recorded from a plan, and plan-1 is a ${kind.toLowerCase()}`)
  })

  /** One account's plan in another's journal would make the later comparison answer a different question. */
  it('refuses a plan that belongs to another account', () => {
    expect(planLinkRefusal(trade(), { kind: 'PLAN', account_id: 'acc-2' })).toBe(
      'the plan plan-1 belongs to a different account',
    )
  })

  it('refuses a link to a card that does not exist, and says which', () => {
    expect(planLinkRefusal(trade(), null)).toBe(
      'the plan this trade was recorded from (plan-1) does not exist',
    )
  })

  it('refuses a card linking to itself', () => {
    expect(planLinkRefusal(trade({ from_plan_card_id: 'trade-1' }), { kind: 'PLAN', account_id: ACCOUNT })).toBe(
      'a trade cannot be recorded from itself',
    )
  })

  /** D-015 already forces this NULL at the row schema; the rule is correct without relying on it. */
  it.each(['ANALYSIS', 'PLAN', 'RESULT', 'NOTE'] as const)('refuses any link on a %s', (kind) => {
    expect(planLinkRefusal(trade({ kind }), { kind: 'PLAN', account_id: ACCOUNT })).toMatch(
      /is not recorded from another card$/,
    )
  })
})
