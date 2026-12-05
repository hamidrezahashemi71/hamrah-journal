import { formatMinor } from '../../../../shared/money.ts'
import type { MoneyR } from '../../../../shared/schemas/stats.ts'
import { signedR } from '../../cards/index.ts'
import { VEIL } from '../../day-rules/index.ts'
import type { StatsMoney } from '../statsMoney.tsx'
import { drawnUnit, type StatsUnit } from '../unit.ts'

/**
 * **A chart says the column under the pointer** (UX-13 item 5, the plan's §2.9–2.12; D-1154) — the pure half: which column
 * a pointer or a key is on, which side the box goes, and each line's value as text. Every value is formatted from the
 * point's own integers (`formatMinor`, `signedR`), never read back from a projected y.
 */

/** The column nearest `x` (the chart's own units) — a tie goes to the later: the chart reads left to right in time. */
export function nearestColumn(xs: readonly number[], x: number): number {
  let best = 0
  xs.forEach((one, index) => {
    if (Math.abs(one - x) <= Math.abs((xs[best] ?? one) - x)) best = index
  })
  return best
}

/** ← one column earlier, → one later (LTR in both languages); held at the ends. Any other key leaves it where it is. */
export function stepColumn(index: number, key: string, count: number): number {
  if (key === 'ArrowLeft') return Math.max(0, index - 1)
  if (key === 'ArrowRight') return Math.min(count - 1, index + 1)
  return index
}

/** Where the box starts (px from the frame's left): beside the column, on the other side near an edge, never outside. */
export function tooltipStart(x: number, frameWidth: number, boxWidth: number, gap = 8): number {
  const after = x + gap
  const start = after + boxWidth <= frameWidth ? after : x - gap - boxWidth
  return Math.max(0, Math.min(start, frameWidth - boxWidth))
}

/** A change written with its sign (an expectancy, a day's P&L, a running total); a level without (a balance, a floor). */
export type Reading = 'change' | 'level'

const signedMoney = (minor: number): string => `${minor > 0 ? '+' : minor < 0 ? '−' : ''}${formatMinor(Math.abs(minor))}`

/**
 * **A money-and-R point's value, as the chart's unit shows it** (the rolling and the daily charts): money in money, R in
 * R — and **while the page's money is veiled, R whatever the unit** (§2.11, `drawnUnit`): an R not known reads `unknown`,
 * never a money fallback (MINOR 7).
 */
export function pairValue(figure: Pick<MoneyR, 'net_minor' | 'r_hundredths'>, unit: StatsUnit, money: StatsMoney, unknown: string): string {
  if (drawnUnit(unit, money) === 'money') return signedMoney(figure.net_minor)
  return figure.r_hundredths === null ? unknown : signedR(figure.r_hundredths)
}

/** **A money-only point's value** (the equity curve: no R) — its level, or «••••» while the page's money is veiled. */
export function moneyValue(minor: number, reading: Reading, money: StatsMoney): string {
  if (money === 'veiled') return VEIL
  return reading === 'change' ? signedMoney(minor) : formatMinor(minor)
}
