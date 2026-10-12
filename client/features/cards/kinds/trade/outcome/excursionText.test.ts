import { describe, expect, it } from 'vitest'

import type { TradeExcursion } from '../../../../../../shared/excursion.ts'
import { excursionTexts } from './excursionText.ts'

/**
 * **MFE, MAE and the exit efficiency, as text** (EXIT-PRICE part 2). The figures are `shared/excursion.test.ts`'s own,
 * worked by hand there; here, only how each is written.
 */
const BUY: TradeExcursion = { mfe_move_scaled: 768, mae_move_scaled: -307, mfe_r_hundredths: 154, mae_r_hundredths: -61, exit_efficiency_bp: 3906 }

describe('excursionTexts', () => {
  it('writes both in R when the trade has a stop when set, and the efficiency as whole percent', () => {
    expect(excursionTexts(BUY, 100)).toEqual({ mfe: '+1.54R', mae: '−0.61R', efficiency: '39%' })
  })

  it('writes both as price moves, at the instrument’s scale, when there is no R', () => {
    const noStop = { ...BUY, mfe_r_hundredths: null, mae_r_hundredths: null }
    expect(excursionTexts(noStop, 100)).toEqual({ mfe: '+7.68', mae: '−3.07', efficiency: '39%' })
    expect(excursionTexts(noStop, 100_000)).toMatchObject({ mfe: '+0.00768', mae: '−0.00307' })
  })

  it('uses a real minus sign, and no sign on a move of exactly nothing', () => {
    const flat = { ...BUY, mfe_move_scaled: 0, mae_move_scaled: 0, mfe_r_hundredths: 0, mae_r_hundredths: 0, exit_efficiency_bp: null }
    expect(excursionTexts(flat, 100)).toEqual({ mfe: '0.00R', mae: '0.00R', efficiency: null })
    expect(excursionTexts({ ...flat, mfe_r_hundredths: null, mae_r_hundredths: null }, 100)).toMatchObject({ mfe: '0.00', mae: '0.00' })
    expect(excursionTexts(BUY, 100).mae.startsWith('−')).toBe(true)
  })

  it.each([
    [10_000, '100%'],
    [4_500, '45%'],
    [4_550, '46%'], // half away from zero
    [4_549, '45%'],
    [0, '0%'],
    [-49, '0%'], // never −0%
    [-50, '−1%'],
    [-25_000, '−250%'],
  ])('writes %i basis points as %s', (exit_efficiency_bp, text) => {
    expect(excursionTexts({ ...BUY, exit_efficiency_bp }, 100).efficiency).toBe(text)
  })

  it('says nothing of an efficiency when the trade never went his way', () => {
    expect(excursionTexts({ ...BUY, exit_efficiency_bp: null }, 100).efficiency).toBeNull()
  })
})
