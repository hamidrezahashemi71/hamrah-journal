import { useState } from 'react'

import { EXPECTANCY_MIN_N, type Expectancy } from '../../../shared/schemas/stats-expectancy.ts'
import type { StatsMoney } from './statsMoney.tsx'

/**
 * **The charts' unit — dollars first** (STATS-1C, the owner's Q1, D-986). The page opens in the account's money; R is one
 * press away, and remembered in this browser only (a convenience: a page with no storage opens in money, as it should).
 */
export type StatsUnit = 'money' | 'r'

/** R's symbol on the chip and the axis — a unit like the currency code, the same in both languages (as `signedR` draws it). */
export const R_SYMBOL = 'R'

const KEY = 'hamrah.statsUnit'

/** What the browser remembered, as a unit: R only when R was chosen — nothing, or anything else, is money. */
export const unitOf = (stored: string | null): StatsUnit => (stored === 'r' ? 'r' : 'money')

function storedUnit(): StatsUnit {
  try {
    return unitOf(window.localStorage.getItem(KEY))
  } catch {
    return 'money' // no storage (a private window, a test render): dollars, the default
  }
}

/**
 * **The unit a chart is drawn in** (STATS-HIDE-1, D-1150): his choice — or R while the page's money is veiled, whatever he
 * chose: a chart with an R is never drawn in money behind the veil. His choice is kept, and comes back with the money.
 */
export const drawnUnit = (unit: StatsUnit, money: StatsMoney): StatsUnit => (money === 'veiled' ? 'r' : unit)

export function useStatsUnit(): readonly [StatsUnit, (unit: StatsUnit) => void] {
  const [unit, setUnit] = useState<StatsUnit>(storedUnit)
  const choose = (next: StatsUnit): void => {
    setUnit(next)
    try {
      window.localStorage.setItem(KEY, next)
    } catch {
      // not remembered — the choice still holds for this page
    }
  }
  return [unit, choose]
}

/**
 * **«نمونه کم است»** (his A1, Q2): below `EXPECTANCY_MIN_N` the expectancy stays, marked. The R is judged by its own n;
 * with no R at all, the money by n.
 */
export const isSmallSample = (figure: Pick<Expectancy, 'n' | 'r_n'>): boolean => (figure.r_n === 0 ? figure.n : figure.r_n) < EXPECTANCY_MIN_N
