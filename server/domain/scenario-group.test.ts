import { describe, expect, it } from 'vitest'

import { scenarioWrites, type ScenarioCard } from './scenario-group.ts'

/**
 * **Which either/or group a plan joins, and which rows that writes** (PLAN-1, 0030).
 *
 * Red-proofs, each a mutation of `scenario-group.ts` run against this file alone, each red: the alternative's group
 * overwritten by the plan's own (a third plan left behind); only the plan written when both stood alone (a group of
 * one); "stand alone" writing when there is nothing to clear; a card of another account accepted; a note accepted as
 * an alternative; a plan accepted as its own; a sibling asked for and not found treated as "stand alone".
 */
const ACCOUNT = '11112f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b'
const NEW = '5c3e0000-0000-4000-8000-00000000000a'
const OLD = '5c3e0000-0000-4000-8000-00000000000b'
const OTHER = '5c3e0000-0000-4000-8000-00000000000c'
const plan = (id: string, more: Partial<ScenarioCard> = {}): ScenarioCard => ({ id, kind: 'PLAN', account_id: ACCOUNT, scenario_group_id: null, ...more })
const newId = (): string => NEW
const never = (): string => { throw new Error('no group should have been made') }

describe('joining an either/or group', () => {
  it('gives two plans that both stood alone one new group, together', () => {
    expect(scenarioWrites(plan('sell'), 'buy', plan('buy'), newId)).toEqual({
      ok: true, writes: [{ id: 'sell', scenario_group_id: NEW }, { id: 'buy', scenario_group_id: NEW }],
    })
  })

  it('puts the newcomer in the group its alternative is already in — and writes nothing to the others', () => {
    expect(scenarioWrites(plan('third'), 'buy', plan('buy', { scenario_group_id: OLD }), never)).toEqual({
      ok: true, writes: [{ id: 'third', scenario_group_id: OLD }],
    })
  })

  it('moves a plan from its own group to its alternative’s: the alternative’s is the one kept', () => {
    expect(scenarioWrites(plan('sell', { scenario_group_id: OTHER }), 'buy', plan('buy', { scenario_group_id: OLD }), never)).toEqual({
      ok: true, writes: [{ id: 'sell', scenario_group_id: OLD }],
    })
  })

  it('brings an alternative that stood alone into the plan’s own group, and leaves the plan as it is', () => {
    expect(scenarioWrites(plan('sell', { scenario_group_id: OLD }), 'buy', plan('buy'), never)).toEqual({
      ok: true, writes: [{ id: 'buy', scenario_group_id: OLD }],
    })
  })

  it('writes nothing when the two are already alternatives', () => {
    expect(scenarioWrites(plan('sell', { scenario_group_id: OLD }), 'buy', plan('buy', { scenario_group_id: OLD }), never)).toEqual({ ok: true, writes: [] })
  })
})

describe('standing alone again', () => {
  it('clears this plan’s group and nobody else’s', () => {
    expect(scenarioWrites(plan('sell', { scenario_group_id: OLD }), null, null, never)).toEqual({ ok: true, writes: [{ id: 'sell', scenario_group_id: null }] })
  })

  it('writes nothing for a plan that already stands alone', () => {
    expect(scenarioWrites(plan('sell'), null, null, never)).toEqual({ ok: true, writes: [] })
  })
})

describe('what is refused, in a sentence', () => {
  const refusal = (...args: Parameters<typeof scenarioWrites>): string => {
    const decision = scenarioWrites(...args)
    return decision.ok ? 'allowed' : decision.reason
  }

  it('refuses a card that is not a plan, on either side', () => {
    expect(refusal(plan('note', { kind: 'NOTE' }), 'buy', plan('buy'), never)).toBe('only a plan can be an alternative to another plan')
    expect(refusal(plan('sell'), 'trade', plan('trade', { kind: 'TRADE' }), never)).toBe('trade is not a plan, and only a plan can be an alternative')
    expect(refusal(plan('sell'), 'read', plan('read', { kind: 'ANALYSIS' }), never)).toBe('read is not a plan, and only a plan can be an alternative')
  })

  it('refuses a plan as its own alternative', () => {
    expect(refusal(plan('sell'), 'sell', plan('sell'), never)).toBe('a plan cannot be an alternative to itself')
  })

  it('refuses an alternative that was asked for and is not there — never a silent "stand alone"', () => {
    expect(refusal(plan('sell', { scenario_group_id: OLD }), 'gone', null, never)).toBe('the plan this one is an alternative to (gone) does not exist')
  })

  it('refuses a plan of another account', () => {
    expect(refusal(plan('sell'), 'theirs', plan('theirs', { account_id: 'another' }), never)).toBe('the plan theirs belongs to a different account')
  })
})
