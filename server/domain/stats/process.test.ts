import { describe, expect, it } from 'vitest'

import { PROCESS_CELLS } from '../../../shared/schemas/stats-blocks.ts'
import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'

/**
 * **Jeff's 2×2 takes every closed trade into exactly one cell** (amendment C; D-905). Process right = «بله» AND no panel
 * row at the fill AND the setup on the list AND the fill within K × ATR of its plan's level — each KNOWN to hold; money
 * won = net > 0. Red-proofs, each against this file alone: an unknown condition read as holding (the right cells grow);
 * a breakeven read as won; a pyramid add judged by its own fill (D3).
 */
const D1 = '2026-10-20'
const scope = { account: ACCOUNT, from: D1, to: D1 }
const at = (index: number): string => `${String(Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}`
const reportOf = (trades: readonly Record<string, string | null>[]) => statsOf(tables({ days: [day(D1)], trades }), scope).process

describe('Jeff’s 2×2 — process right or broken × money won or lost', () => {
  it('partitions every combination of known and unknown conditions × won, lost and breakeven — none twice, none dropped', () => {
    const combos = ['YES', 'PARTLY', 'NO', null].flatMap((adherence) => [null, 'Q1'].flatMap((gates) => ['N', 'Y', null].flatMap((outside) =>
      ['N', 'Y', null].flatMap((far) => ['5.00', '-5.00', '0.00'].map((net) => ({ plan_adherence: adherence, gates_at_fill: gates, setup_outside: outside, entry_far: far, net }))))))
    const closed = combos.map((cells, index) => trade(D1, at(index), cells))
    const open = trade(D1, at(combos.length), { state: 'open', closed_at: null, closed_day: null, plan_adherence: 'YES', setup_outside: 'N', entry_far: 'N' })
    const process = reportOf([...closed, open])

    const ids = PROCESS_CELLS.flatMap((cell) => process[cell].trades.map((one) => one.card_id))
    expect(new Set(ids).size).toBe(ids.length)
    expect([...ids].sort()).toEqual(closed.map((one) => one.card_id).sort())
    expect(PROCESS_CELLS.map((cell) => process[cell].amount.n)).toEqual([1, 2, 71, 142])
    expect(process.RIGHT_WON.trades.map((one) => one.figure)).toEqual([{ net_minor: 500, r_hundredths: null, r_n: 0 }])
  })

  it('counts a cell’s money and R over its own trades, in the order they were entered (R5: the R beside its money)', () => {
    const right = { plan_adherence: 'YES', setup_outside: 'N', entry_far: 'N' }
    const process = reportOf([
      trade(D1, '09:30', { ...right, net: '-4.71', r: '-1.00' }),
      trade(D1, '09:00', { ...right, net: '-2.35', r: '-0.50' }),
      trade(D1, '10:00', { net: '9.42', r: '2.00' }),
    ])
    expect(process.RIGHT_LOST.amount).toEqual({ n: 2, sum: { net_minor: -706, r_hundredths: -150, r_n: 2 }, per_trade: { net_minor: -353, r_hundredths: -75, r_n: 2 } })
    expect(process.RIGHT_LOST.trades.map((one) => one.occurred_at.slice(11, 16))).toEqual(['09:00', '09:30'])
    expect(process.BROKEN_WON.amount.sum).toEqual({ net_minor: 942, r_hundredths: 200, r_n: 1 })
  })

  it('judges an add to a two-target plan’s pair by the half that filled first (D-1241)', () => {
    const right = { plan_adherence: 'YES', setup_outside: 'N', net: '3.00', pyramid_id: 'DEAL:1' }
    const process = reportOf([
      trade(D1, '09:00', { ...right, leg_index: '1', entry_far: 'N' }), trade(D1, '09:01', { ...right, leg_index: '1', entry_far: 'Y' }), trade(D1, '09:20', { ...right, leg_index: '2', entry_far: 'Y' }),
    ])
    expect(process.RIGHT_WON.trades.map((one) => one.occurred_at.slice(11, 16))).toEqual(['09:00', '09:20'])
  })

  it('judges a pyramid add by its leg 1’s entry, the add sitting off the level by design (the owner’s ruling D3)', () => {
    const right = { plan_adherence: 'YES', setup_outside: 'N', net: '3.00' }
    const process = reportOf([
      trade(D1, '09:00', { ...right, pyramid_id: 'DEAL:1', leg_index: '1', entry_far: 'N' }),
      trade(D1, '09:20', { ...right, pyramid_id: 'DEAL:1', leg_index: '2', entry_far: 'Y' }),
      trade(D1, '10:00', { ...right, pyramid_id: 'DEAL:2', leg_index: '1', entry_far: 'Y' }),
      trade(D1, '10:20', { ...right, pyramid_id: 'DEAL:2', leg_index: '2', entry_far: 'N' }),
      trade(D1, '11:20', { ...right, pyramid_id: 'DEAL:3', leg_index: '2', entry_far: 'N' }),
    ])
    expect(process.RIGHT_WON.trades.map((one) => one.occurred_at.slice(11, 16))).toEqual(['09:00', '09:20'])
    expect(process.BROKEN_WON.trades.map((one) => one.occurred_at.slice(11, 16))).toEqual(['10:00', '10:20', '11:20'])
  })
})
