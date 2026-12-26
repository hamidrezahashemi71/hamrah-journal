import { createElement, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Ceiling } from '../../../../shared/live-guard/ceiling.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { DEFAULT_RISK_PCT_BP, followDefault, initialDraft, opensAtDefault, planRiskDefault, riskDefaultOf, sizedByHim, type RiskDefault } from './defaultRisk.ts'
import type { CardSeed } from '../kinds/types.ts'
import { usePositionForm, type PositionForm } from './PositionForm.tsx'
import { blankRiskError, positionPayload } from './positionRules.ts'

/**
 * **The percent a new plan starts at, and when an untouched draft follows it** (RISK-FRAME-1, D-1207; the plan's §2.2,
 * Q1 = A). Written before the hook reads them, one case per transition (scope-warden's condition). The figures are test
 * numbers, not his (C14).
 *
 * Red-proofs, each against this file alone: the default above the account's limit; a draft he touched following; a saved
 * plan's own percent moved. SIZE-CEIL-1 (D-1255): the ceiling's default recorded as typed; a NO_PLAN state still filling the lots.
 */
const at = (bp: number): RiskDefault => ({ bp, fromSymbol: false })

describe('the default', () => {
  it('is the symbol’s figure where he framed one, never above the account’s limit — and says it came from the symbol', () => {
    expect(riskDefaultOf(50, 200)).toEqual({ bp: 50, fromSymbol: true })
    expect(riskDefaultOf(150, 100)).toEqual({ bp: 100, fromSymbol: true })
    expect(riskDefaultOf(75, null)).toEqual({ bp: 75, fromSymbol: true })
  })

  it('is 1.00 % with no frame, never above the account’s limit either, and no label (Q1 = A)', () => {
    expect(riskDefaultOf(null, 200)).toEqual({ bp: DEFAULT_RISK_PCT_BP, fromSymbol: false })
    expect(riskDefaultOf(null, 60)).toEqual({ bp: 60, fromSymbol: false })
    expect(riskDefaultOf(null, null)).toEqual({ bp: 100, fromSymbol: false })
  })

  it('is where a fresh draft starts', () => {
    expect(initialDraft('SHORT', 50)).toMatchObject({ direction: 'SHORT', riskPctBp: 50, riskInputMode: 'PERCENT', volumeLotsHundredths: null })
    expect(initialDraft().riskPctBp).toBe(100)
  })
})

describe('a draft follows its default only while it still reads it', () => {
  const fresh = initialDraft('LONG', 100)

  it('null → symbol: a symbol picked after the form opened moves the untouched 1.00 % to its 0.50 %', () => {
    expect(followDefault(fresh, at(100), at(50))).toEqual({ startedAt: at(50), moves: true })
  })

  it('A → B after reset: the draft reset at A’s 0.50 % moves to B’s 0.75 %', () => {
    expect(followDefault(initialDraft('LONG', 50), at(50), at(75))).toEqual({ startedAt: at(75), moves: true })
  })

  it('a late account: the account’s 0.80 % arriving after the form opened lowers the untouched 1.00 %', () => {
    expect(followDefault(fresh, riskDefaultOf(null, null), riskDefaultOf(null, 80))).toEqual({ startedAt: at(80), moves: true })
  })

  it('a saved plan keeps its own percent: it never started at a default', () => {
    const saved = { id: 'card-1', risk_pct_bp: 120, volume_lots_hundredths: 5 } as const satisfies Partial<Card>
    expect(opensAtDefault(saved)).toBe(false)
    expect(followDefault({ ...fresh, riskPctBp: 120 }, null, at(50))).toEqual({ startedAt: null, moves: false })
  })

  it('a percent he typed, or a size typed as money, stops the following for good', () => {
    expect(followDefault({ ...fresh, riskPctBp: 125 }, at(100), at(50))).toEqual({ startedAt: null, moves: false })
    expect(followDefault({ ...fresh, riskInputMode: 'MONEY' }, at(100), at(50))).toEqual({ startedAt: null, moves: false })
  })

  it('moves nothing while the default is the one it started at', () => {
    expect(followDefault(fresh, at(100), at(100))).toEqual({ startedAt: at(100), moves: false })
  })

  it('a new card and an empty seed open at the default; a seed with its own size or percent does not', () => {
    expect(opensAtDefault(undefined)).toBe(true)
    const seeds: readonly CardSeed[] = [
      { symbol: 'XAUUSD', direction: 'SHORT' },
      { symbol: 'XAUUSD', volume_lots_hundredths: 5 },
      { symbol: 'XAUUSD', risk_pct_bp: 80 },
    ]
    expect(seeds.map(opensAtDefault)).toEqual([true, false, false])
  })
})

const sized = (money_minor: number): Pick<Ceiling, 'state' | 'money_minor'> => ({ state: 'SIZED', money_minor })
const NO_PLAN = { state: 'NO_PLAN', money_minor: 400 } as const
const UNKNOWN = { state: 'UNKNOWN', money_minor: null } as const

describe('a new plan starts at the ceiling (SIZE-CEIL-1, D-1255)', () => {
  const today = riskDefaultOf(50, 100)

  it('is the ceiling’s money over the balance NOW, floored, and keeps the money the lots are floored from', () => {
    // 30.00 was 0.50 % of the 6,000.00 the day started with; of 5,900.00 it is 0.508 %, stored as 0.50 — never 0.51.
    expect(planRiskDefault(today, sized(3_000), 'XAUUSD', 590_000)).toEqual({ bp: 50, fromSymbol: false, symbol: 'XAUUSD', ceiling: { budgetMinor: 3_000 } })
    expect(planRiskDefault(today, sized(3_000), 'XAUUSD', 610_000).bp).toBe(49)
  })

  it('proposes no percent for a ceiling under one basis point: never a stored 0 % nobody chose', () => {
    expect(planRiskDefault(today, sized(40), 'XAUUSD', 590_000)).toMatchObject({ bp: null, ceiling: { budgetMinor: null } })
  })

  it('lots he types over the proposed ones take the proposal’s percent away with them; over his own percent, or another form’s default, they do not', () => {
    const from = planRiskDefault(today, sized(3_000), 'XAUUSD', 590_000)
    expect(sizedByHim(initialDraft('LONG', 50), from).riskPctBp).toBeNull()
    expect(sizedByHim(initialDraft('LONG', 50), null).riskPctBp).toBe(50)
    expect(sizedByHim(initialDraft('LONG', 50), at(50)).riskPctBp).toBe(50)
  })

  it('proposes nothing when there is no new plan, whatever the ceiling’s money', () => {
    expect(planRiskDefault(today, NO_PLAN, 'XAUUSD', 590_000)).toEqual({ bp: null, fromSymbol: false, symbol: 'XAUUSD', ceiling: { budgetMinor: null } })
  })

  it('is today’s default when the ceiling is not known, absent, or there is no balance or symbol to put it on', () => {
    expect(planRiskDefault(today, UNKNOWN, 'XAUUSD', 590_000)).toEqual({ ...today, symbol: 'XAUUSD' })
    expect(planRiskDefault(today, null, 'XAUUSD', 590_000)).toEqual({ ...today, symbol: 'XAUUSD' })
    expect(planRiskDefault(today, sized(3_000), 'XAUUSD', null)).toEqual({ ...today, symbol: 'XAUUSD' })
    expect(planRiskDefault(today, sized(3_000), 'XAUUSD', 0)).toEqual({ ...today, symbol: 'XAUUSD' })
    expect(planRiskDefault(today, sized(3_000), null, 590_000)).toBe(today)
  })

  it('an untouched draft follows the ceiling as it moves — to no plan, and by money alone at the same percent', () => {
    const [from, lower, none] = [3_000, 2_990].map((money) => planRiskDefault(today, sized(money), 'XAUUSD', 590_000)).concat(planRiskDefault(today, NO_PLAN, 'XAUUSD', 590_000)) as [RiskDefault, RiskDefault, RiskDefault]
    const draft = initialDraft('LONG', from.bp)
    expect(lower.bp).toBe(from.bp)
    expect(followDefault(draft, from, lower)).toEqual({ startedAt: lower, moves: true })
    expect(followDefault(draft, from, none)).toEqual({ startedAt: none, moves: true })
    expect(followDefault(initialDraft('LONG', null), none, from)).toEqual({ startedAt: from, moves: true })
  })

  it('stays where it was when the ceiling of that symbol can no longer be read — never lifted to 1.00 % — and leaves it for another symbol', () => {
    const from = planRiskDefault(riskDefaultOf(null, null), sized(3_000), 'XAUUSD', 590_000)
    const lost = planRiskDefault(riskDefaultOf(null, null), UNKNOWN, 'XAUUSD', 590_000)
    const other = planRiskDefault(riskDefaultOf(null, null), UNKNOWN, 'SPX500', 590_000)
    const draft = initialDraft('LONG', from.bp)
    expect(followDefault(draft, from, lost)).toEqual({ startedAt: from, moves: false })
    expect(followDefault(draft, from, other)).toEqual({ startedAt: other, moves: true })
  })
})

/** The form as it opens on a seed, for one ceiling: what a save would send. The balance 5,900.00; one lot of gold moves 100.00 a unit. */
const GOLD = { symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, risk_per_trade_bp: 50 } as unknown as Instrument
const PRICES: CardSeed = { symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_500 }

function opened(seed: CardSeed, ceiling: Pick<Ceiling, 'state' | 'money_minor'> | null, card?: Card): PositionForm {
  const seen: PositionForm[] = []
  const Probe = (): null => {
    seen.push(usePositionForm({ card, seed, instruments: [GOLD], balanceMinor: 590_000, accountRiskBp: 100, ceilingOf: card === undefined ? () => ceiling : undefined }))
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  const last = seen.at(-1)
  if (last === undefined) throw new Error('the form was not drawn')
  return last
}

/** A new form given a kept draft on its first draw, as `useCardFormSave` gives it back. */
function restored(values: Record<string, string>, ceiling: Pick<Ceiling, 'state' | 'money_minor'> | null, picks?: string): PositionForm {
  const seen: PositionForm[] = []
  const Probe = (): null => {
    const form = usePositionForm({ card: undefined, instruments: [GOLD], balanceMinor: 590_000, accountRiskBp: 100, ceilingOf: () => ceiling })
    const [done, setDone] = useState(false)
    if (!done) {
      setDone(true)
      form.restoreFromDraft(values)
      if (picks !== undefined) form.setSymbol(picks)
    }
    seen.push(form)
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  const last = seen.at(-1)
  if (last === undefined) throw new Error('the form was not drawn')
  return last
}

describe('the plan form as it opens', () => {
  it('SIZED: the lots are floored from the ceiling’s money, the percent is of the balance now, and nothing says he typed it', () => {
    // 30.05 over a 5.00 stop is 0.0601 lot → 0.06; the percent alone, 0.50 % of 5,900.00 = 29.50, would give 0.05.
    expect(positionPayload(opened(PRICES, sized(3_005)))).toMatchObject({ volume_lots_hundredths: 6, risk_pct_bp: 50, risk_input_mode: 'PERCENT' })
  })

  it('NO_PLAN: no lots and no percent, stored as none — and the ceiling refuses no save', () => {
    const form = opened(PRICES, NO_PLAN)
    expect(form.texts).toMatchObject({ volume: '', riskPct: '', riskMoney: '' })
    expect(positionPayload(form)).toMatchObject({ entry_price_scaled: 415_000, volume_lots_hundredths: null, risk_pct_bp: null, risk_input_mode: null })
    expect(blankRiskError(form)).toEqual({})
    expect(form.derived?.refusal).toBeNull() // the stop is not to blame
    expect(form.draftValues).toMatchObject({ unasked: '1' })
  })

  it('keeps in its draft whose lots they are: the ceiling’s, for this symbol — or his', () => {
    expect(opened(PRICES, sized(3_005)).draftValues).toMatchObject({ proposed: 'XAUUSD' })
    expect(opened({ ...PRICES, volume_lots_hundredths: 20 }, sized(3_005)).draftValues).not.toHaveProperty('proposed')
  })

  it('brings the ceiling’s lots back at the ceiling as it is NOW, and his own as they were', () => {
    const kept = opened(PRICES, sized(3_005)).draftValues
    expect(positionPayload(restored(kept, sized(1_500)))).toMatchObject({ entry_price_scaled: 415_000, volume_lots_hundredths: 3, risk_pct_bp: 25 })
    expect(positionPayload(restored(kept, NO_PLAN))).toMatchObject({ entry_price_scaled: 415_000, volume_lots_hundredths: null, risk_pct_bp: null })
    expect(positionPayload(restored(kept, null))).toMatchObject({ volume_lots_hundredths: 6, risk_pct_bp: 50 }) // not read yet: as it was
    expect(positionPayload(restored(opened(PRICES, NO_PLAN).draftValues, sized(3_005)))).toMatchObject({ volume_lots_hundredths: 6, risk_pct_bp: 50 })
    const his = opened({ ...PRICES, volume_lots_hundredths: 20 }, sized(3_005)).draftValues
    expect(positionPayload(restored(his, NO_PLAN))).toMatchObject({ volume_lots_hundredths: 20, risk_pct_bp: 169 })
  })

  it('a saved position with his lots and no percent says what they risk, and saves what it says', () => {
    const saved = { ...PRICES, id: 'card-1', risk_pct_bp: null, volume_lots_hundredths: 10, stop_price_scaled: 414_500, balance_at_plan_minor: 590_000 } as unknown as Card
    const form = opened(PRICES, null, saved)
    expect(form.texts.riskPct).toBe('0.85')
    expect(positionPayload(form)).toMatchObject({ volume_lots_hundredths: 10, risk_pct_bp: 85, risk_input_mode: 'PERCENT' })
  })

  it('a size at 1.00 % he never typed is not his either: it comes back at the ceiling — with a symbol, and before one was picked', () => {
    const kept = opened(PRICES, UNKNOWN).draftValues
    expect(kept).toMatchObject({ proposed: 'XAUUSD' })
    expect(positionPayload(restored(kept, sized(1_500)))).toMatchObject({ entry_price_scaled: 415_000, volume_lots_hundredths: 3, risk_pct_bp: 25 })
    expect(positionPayload(restored(kept, NO_PLAN))).toMatchObject({ volume_lots_hundredths: null, risk_pct_bp: null })
    expect(restored({ symbol: '', direction: 'SHORT', riskPct: '1.00', proposed: '-' }, sized(1_500), 'XAUUSD').draft).toMatchObject({ direction: 'SHORT', riskPctBp: 25 })
    expect(restored({ symbol: '', direction: 'SHORT', riskPct: '1.00' }, sized(1_500), 'XAUUSD').draft).toMatchObject({ riskPctBp: 100 }) // his own 1.00 %
  })

  it('goes to the ceiling this form reads, and nowhere when it reads none', () => {
    expect(opened(PRICES, UNKNOWN).toCeiling()).toBe(false)
    expect(opened(PRICES, null).toCeiling()).toBe(false)
  })

  it('lots he typed with no percent asked: the box and the save both say what they risk, worked out after the draft', () => {
    const form = restored({ ...opened(PRICES, NO_PLAN).draftValues, volume: '0.10' }, NO_PLAN)
    expect(form.draftValues).toMatchObject({ unasked: '1' }) // none asked still: the percent is only said
    expect(form.texts.riskPct).toBe('0.85')
    expect(positionPayload(form)).toMatchObject({ volume_lots_hundredths: 10, risk_pct_bp: 85, risk_input_mode: 'PERCENT' })
  })

  it('UNKNOWN or absent: today’s default — his symbol’s 0.50 % — with no lots invented', () => {
    for (const ceiling of [UNKNOWN, null]) {
      const form = opened(PRICES, ceiling)
      expect(positionPayload(form)).toMatchObject({ volume_lots_hundredths: null, risk_pct_bp: 50 })
      expect(form.riskFromSymbol).toBe(true)
    }
  })

  it('a size he brought stays his, above the ceiling or under «پلن تازه نه»', () => {
    for (const ceiling of [sized(3_005), NO_PLAN]) {
      expect(positionPayload(opened({ ...PRICES, volume_lots_hundredths: 20 }, ceiling))).toMatchObject({ volume_lots_hundredths: 20, risk_pct_bp: 169 })
    }
  })

  it('a saved plan with no percent asked opens with none, and keeps none', () => {
    const saved = { ...PRICES, id: 'card-1', risk_pct_bp: null, risk_input_mode: null, volume_lots_hundredths: null, balance_at_plan_minor: 590_000 } as unknown as Card
    expect(positionPayload(opened(PRICES, null, saved))).toMatchObject({ volume_lots_hundredths: null, risk_pct_bp: null, risk_input_mode: null })
  })
})
