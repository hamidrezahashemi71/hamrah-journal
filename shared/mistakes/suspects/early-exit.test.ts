import { describe, expect, it } from 'vitest'

import { earlyExitOf, type EarlyExitClose, type EarlyExitInput } from './early-exit.ts'

/**
 * **EARLY_EXIT** (SMB7-A, D-927; mistake #6's first half, tagged EXITED_EARLY): a manual last close short of the plan's
 * aim, and the plan's BRK-2 stamp showing the move reached it after he was out. A LONG XAUUSD plan first saved at
 * 4176.60, stop 4175.10 (1R = 1.50), target 4180.00 — 2.27R rounded up; the best price while he held was 4178.00, he
 * closed by hand at 10:30, and the plan's 1.5R mark came at 10:32.
 *
 * Red-proofs, each run against this file alone: no margin after the exit (`>= 0`); 60 s for 120 s (the reviewer's m2);
 * the aim's R rounded down; the last close taken as the first; an unparseable instant passing as "later"; the plan's
 * symbol not compared (M1); the average exit read for the best price (m1) — each turned a case below red.
 */
const close = (more: Partial<EarlyExitClose> = {}): EarlyExitClose => ({ id: 'result-1', occurred_at: '2026-11-03T10:30:00+03:30', exit_reason: 'OTHER', exit_why: null, ...more })
const PLAN = { symbol: 'XAUUSD', direction: 'LONG', entry_scaled: 417_660, stop_scaled: 417_510, target_scaled: 418_000, target2_scaled: null } as const
const STAMP = { brk_outcome: 'FOLLOWED', brk_outcome_at: '2026-11-03T10:32:00+03:30', brk_mfe_r_hundredths: 227 } as const
const held = (best: number | null, direction: 'LONG' | 'SHORT' | null = 'LONG') => ({ direction, symbol: 'XAUUSD', mfe_price_scaled: best, order_part: null })
const base: EarlyExitInput = { trade: held(417_800), closes: [close()], plan: PLAN, stamp: STAMP }
const at = (more: Partial<EarlyExitInput>): EarlyExitInput => ({ ...base, ...more })
const FIRES = { rule: 'EARLY_EXIT', aim: 'TARGET', aim_r_hundredths: 227 }

describe('earlyExitOf', () => {
  it('a manual close short of the target, the plan reaching it after he was out: the aim in R on the stamp’s basis', () => {
    expect(earlyExitOf(base)).toEqual(FIRES)
  })

  /**
   * PLAN-PARTS-2 (D-1244). Red-proofs, this file alone: the second half held to the first target; a trade whose half is not known
   * held to the first; a second half with no second target at the first save aimed at the 1.5R mark.
   */
  it('a half of a two-target plan is held to its own target, and an unknown half accuses nothing', () => {
    const two = { ...PLAN, target2_scaled: 418_200 } // 3.60R
    const half = (order_part: 1 | 2 | null, best: number) => ({ ...held(best), order_part })
    const far = { ...STAMP, brk_mfe_r_hundredths: 360 }
    expect(earlyExitOf(at({ plan: two, trade: half(1, 417_800) }))).toEqual(FIRES)
    expect(earlyExitOf(at({ plan: two, trade: half(2, 417_800) }))).toBeNull() // the move reached 2.27R, short of the second target
    expect(earlyExitOf(at({ plan: two, trade: half(2, 418_100), stamp: far }))).toEqual({ ...FIRES, aim_r_hundredths: 360 })
    expect(earlyExitOf(at({ plan: two, trade: half(null, 417_800), stamp: far }))).toBeNull()
    expect(earlyExitOf(at({ trade: half(2, 417_800), stamp: far }))).toBeNull()
  })

  it('the 1.5R mark two whole minutes after the close fires; 119 seconds after does not', () => {
    expect(earlyExitOf(at({ closes: [close({ occurred_at: '2026-11-03T10:30:00+03:30' })] }))).toEqual(FIRES)
    expect(earlyExitOf(at({ closes: [close({ occurred_at: '2026-11-03T10:30:01+03:30' })] }))).toBeNull()
    expect(earlyExitOf(at({ closes: [close({ occurred_at: '2026-11-03T10:31:00+03:30' })] }))).toBeNull()
    expect(earlyExitOf(at({ closes: [close({ occurred_at: '2026-11-03T10:33:00+03:30' })] }))).toBeNull()
  })

  it('the plan’s best move exactly at the aim fires; one hundredth under does not', () => {
    expect(earlyExitOf(at({ stamp: { ...STAMP, brk_mfe_r_hundredths: 227 } }))).toEqual(FIRES)
    expect(earlyExitOf(at({ stamp: { ...STAMP, brk_mfe_r_hundredths: 226 } }))).toBeNull()
  })

  it('a move that reached the aim while he held is not "later" — whatever his average exit (m1)', () => {
    expect(earlyExitOf(at({ trade: held(417_999) }))).toEqual(FIRES)
    expect(earlyExitOf(at({ trade: held(418_000) }))).toBeNull()
    expect(earlyExitOf(at({ trade: held(418_200) }))).toBeNull()
    // Half closed by hand near the entry, the rest by hand at the target: the average is short, the best price is not.
    const halves = [close({ id: 'result-0', occurred_at: '2026-11-03T10:10:00+03:30' }), close()]
    expect(earlyExitOf(at({ trade: held(418_000), closes: halves }))).toBeNull()
  })

  it('manual means MetaTrader’s OTHER or his FEAR; his rule reason, a stop, a target or an unread reason never fire', () => {
    expect(earlyExitOf(at({ closes: [close({ exit_why: 'FEAR' })] }))).toEqual(FIRES)
    expect(earlyExitOf(at({ closes: [close({ exit_reason: null, exit_why: 'OTHER' })] }))).toEqual(FIRES)
    for (const exit_why of ['RULE_SIGNAL', 'TIME_STOP', 'BE_STOP', 'NEWS', 'PARTIAL', 'TARGET', 'STOP'] as const) {
      expect(earlyExitOf(at({ closes: [close({ exit_why })] })), exit_why).toBeNull()
    }
    expect(earlyExitOf(at({ closes: [close({ exit_reason: 'STOP' })] }))).toBeNull()
    expect(earlyExitOf(at({ closes: [close({ exit_reason: 'TARGET' })] }))).toBeNull()
    expect(earlyExitOf(at({ closes: [close({ exit_reason: null })] }))).toBeNull()
  })

  it('the last close decides — a part taken by rule earlier, the rest closed by hand, fires; the reverse does not', () => {
    const partByRule = close({ id: 'result-0', occurred_at: '2026-11-03T10:10:00+03:30', exit_why: 'RULE_SIGNAL' })
    expect(earlyExitOf(at({ closes: [close(), partByRule] }))).toEqual(FIRES)
    const handFirst = close({ id: 'result-0', occurred_at: '2026-11-03T10:10:00+03:30' })
    expect(earlyExitOf(at({ closes: [handFirst, close({ exit_why: 'RULE_SIGNAL' })] }))).toBeNull()
    expect(earlyExitOf(at({ closes: [] }))).toBeNull()
  })

  it('only a FOLLOWED stamp says when the move came; FAILED, STOPPED, NO_TRIGGER or none says nothing', () => {
    for (const brk_outcome of ['FAILED', 'STOPPED', 'NO_TRIGGER'] as const) expect(earlyExitOf(at({ stamp: { ...STAMP, brk_outcome } })), brk_outcome).toBeNull()
    expect(earlyExitOf(at({ stamp: null }))).toBeNull()
    expect(earlyExitOf(at({ stamp: { brk_outcome: null, brk_outcome_at: null, brk_mfe_r_hundredths: null } }))).toBeNull()
  })

  it('a plan with no target as first saved is aimed at BRK-2’s own 1.5R mark — 4177.85 here', () => {
    const noTarget = { ...PLAN, target_scaled: null }
    expect(earlyExitOf(at({ plan: noTarget }))).toEqual({ rule: 'EARLY_EXIT', aim: 'FOLLOW_MARK', aim_r_hundredths: 150 })
    expect(earlyExitOf(at({ plan: noTarget, trade: held(417_884) }))).toEqual({ rule: 'EARLY_EXIT', aim: 'FOLLOW_MARK', aim_r_hundredths: 150 })
    expect(earlyExitOf(at({ plan: noTarget, trade: held(417_885) }))).toBeNull()
    // A target on the losing side is no aim: the mark stands in.
    expect(earlyExitOf(at({ plan: { ...noTarget, target_scaled: 417_000 } }))).toEqual({ rule: 'EARLY_EXIT', aim: 'FOLLOW_MARK', aim_r_hundredths: 150 })
  })

  it('mirrors for a sell', () => {
    const short: EarlyExitInput = {
      trade: held(417_500, 'SHORT'), closes: [close()],
      plan: { symbol: 'XAUUSD', direction: 'SHORT', entry_scaled: 417_660, stop_scaled: 417_810, target_scaled: 417_300, target2_scaled: null },
      stamp: { ...STAMP, brk_mfe_r_hundredths: 240 },
    }
    expect(earlyExitOf(short)).toEqual({ rule: 'EARLY_EXIT', aim: 'TARGET', aim_r_hundredths: 240 })
    expect(earlyExitOf({ ...short, trade: held(417_300, 'SHORT') })).toBeNull()
  })

  it('a plan of another symbol is not the plan he took — its prices say nothing of his trade (M1)', () => {
    expect(earlyExitOf(at({ plan: { ...PLAN, symbol: 'EURUSD' } }))).toBeNull()
    expect(earlyExitOf(at({ plan: { ...PLAN, symbol: null } }))).toBeNull()
    expect(earlyExitOf(at({ trade: { ...held(417_800), symbol: null } }))).toBeNull()
  })

  it('cannot be judged, so says nothing: no revision 0, no excursion read, another side, a stop not on its side, an unreadable instant', () => {
    expect(earlyExitOf(at({ plan: null }))).toBeNull()
    expect(earlyExitOf(at({ trade: held(null) }))).toBeNull()
    expect(earlyExitOf(at({ trade: held(417_800, 'SHORT') }))).toBeNull()
    expect(earlyExitOf(at({ trade: held(417_800, null) }))).toBeNull()
    expect(earlyExitOf(at({ plan: { ...PLAN, stop_scaled: 417_700 } }))).toBeNull()
    expect(earlyExitOf(at({ plan: { ...PLAN, entry_scaled: null } }))).toBeNull()
    expect(earlyExitOf(at({ plan: { ...PLAN, stop_scaled: null } }))).toBeNull()
    expect(earlyExitOf(at({ closes: [close({ occurred_at: 'later' })] }))).toBeNull()
    expect(earlyExitOf(at({ stamp: { ...STAMP, brk_outcome_at: 'soon' } }))).toBeNull()
  })
})
