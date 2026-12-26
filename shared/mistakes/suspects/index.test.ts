import { describe, expect, it } from 'vitest'

import type { PlanSources } from '../../schemas/plan-sources.ts'
import { mistakeSuspects, type SuspectsInput, type SuspectTrade } from './index.ts'

/**
 * **Which suspects are offered, on which card** (SMB7-A, D-927). The rules' own boundaries are in their files; this holds
 * what the composer adds — closed trades only, the registry's tag for each rule, nothing a card carries or the guard
 * already offers, and nothing that needs a plan on a trade with none (R2).
 *
 * Red-proofs, each run against this file alone: the guard's offers not read (R16's MOVED_STOP offered twice); a carried
 * tag offered again; an open trade judged — each turned a case below red.
 */
const SOURCES: PlanSources = {
  symbol: 'XAUUSD', direction: 'LONG', atr_scaled: 150, family: 'BLSH',
  level: { source: 'PREV_DAY_LOW', scaled: 417_660 }, structure_scaled: null, stop: null, target: null,
  lots_hundredths: 10, grade: { rule: 'B', reason: 'RANGE' }, proposal: null,
}
const trade = (more: Partial<SuspectTrade> = {}): SuspectTrade => ({
  id: 'trade-1', mistake_tags: null, from_plan_card_id: 'plan-1', mt5_position_ticket: 'POSITION:7',
  direction: 'LONG', symbol: 'XAUUSD', entry_price_scaled: 417_975, stop_price_scaled: 417_475, target_price_scaled: null,
  close_stop_scaled: null, close_target_scaled: null, mfe_price_scaled: 417_800, order_part: null, ...more,
})
const STOPPED = { id: 'result-1', occurred_at: '2026-11-03T10:30:00+03:30', exit_reason: 'STOP' as const, exit_why: null }
const stopped = [STOPPED]
const byHand = [{ ...STOPPED, exit_reason: 'OTHER' as const }]
// The plan as first saved and its stamp: 1.5R first touched two minutes after his close by hand, 2.27R reached (EARLY_EXIT's own fixture).
const followed = {
  firstSaved: { symbol: 'XAUUSD', direction: 'LONG', entry_scaled: 417_660, stop_scaled: 417_510, target_scaled: 418_000, target2_scaled: null },
  stamp: { brk_outcome: 'FOLLOWED', brk_outcome_at: '2026-11-03T10:32:00+03:30', brk_mfe_r_hundredths: 227 },
} as const
const widened = [{ level: 'SL' as const, broker_time: '2026-11-03T10:20:00', price_scale: 100, to_scaled: 417_300 }]
const input = (more: Partial<SuspectsInput> = {}): SuspectsInput => ({
  trades: [trade()], closes: { 'trade-1': stopped }, plans: new Map([['plan-1', { sources: SOURCES, firstSaved: null, stamp: null }]]), kHundredths: 50,
  priceScales: new Map([['XAUUSD', 100]]), moves: { 'POSITION:7': widened }, offered: [], ...more,
})

describe('mistakeSuspects', () => {
  it('a closed trade chased and with its stop widened is offered CHASED and MOVED_STOP, each with its evidence', () => {
    expect(mistakeSuspects(input())).toEqual([
      { card_id: 'trade-1', mistake: 'CHASED', evidence: { rule: 'CHASE', atr_multiple_hundredths: 210, k_hundredths: 50 } },
      { card_id: 'trade-1', mistake: 'MOVED_STOP', evidence: { rule: 'STOP_WIDENED', widened_steps: 1 } },
    ])
  })

  it('closed by hand before the move its plan then made: EXITED_EARLY too, in the registry’s order', () => {
    const plans = new Map([['plan-1', { sources: SOURCES, ...followed }]])
    expect(mistakeSuspects(input({ closes: { 'trade-1': byHand }, plans })).map((one) => [one.mistake, one.evidence.rule])).toEqual([
      ['CHASED', 'CHASE'], ['MOVED_STOP', 'STOP_WIDENED'], ['EXITED_EARLY', 'EARLY_EXIT'],
    ])
    // Stopped out, it was not early.
    expect(mistakeSuspects(input({ plans })).map((one) => one.mistake)).toEqual(['CHASED', 'MOVED_STOP'])
  })

  it('nothing on a trade no card settles yet — it is still open', () => {
    expect(mistakeSuspects(input({ closes: {} }))).toEqual([])
    expect(mistakeSuspects(input({ closes: { 'trade-1': [] } }))).toEqual([])
  })

  it('a trade with no plan, or a plan the journal no longer holds, is judged only by its stop (R2)', () => {
    const only = [{ card_id: 'trade-1', mistake: 'MOVED_STOP', evidence: { rule: 'STOP_WIDENED', widened_steps: 1 } }]
    expect(mistakeSuspects(input({ trades: [trade({ from_plan_card_id: null })] }))).toEqual(only)
    expect(mistakeSuspects(input({ plans: new Map() }))).toEqual(only)
  })

  it('a tag the card already carries is not offered again', () => {
    expect(mistakeSuspects(input({ trades: [trade({ mistake_tags: ['CHASED', 'MOVED_STOP'] })] }))).toEqual([])
  })

  it('a MOVED_STOP the live guard (R16) already offers on the card is dropped — one offer per tag', () => {
    const r16 = [{ card_id: 'trade-1', mistake: 'MOVED_STOP' }]
    expect(mistakeSuspects(input({ offered: r16 })).map((one) => one.mistake)).toEqual(['CHASED'])
    // The guard's offer on another card says nothing about this one.
    expect(mistakeSuspects(input({ offered: [{ card_id: 'trade-2', mistake: 'MOVED_STOP' }] })).map((one) => one.mistake)).toEqual(['CHASED', 'MOVED_STOP'])
  })

  it('no move kept and no scale: nothing from the stop', () => {
    expect(mistakeSuspects(input({ moves: {} })).map((one) => one.mistake)).toEqual(['CHASED'])
    expect(mistakeSuspects(input({ priceScales: new Map() })).map((one) => one.mistake)).toEqual(['CHASED'])
  })
})
