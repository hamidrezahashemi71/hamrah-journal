import type { ReactNode } from 'react'

import type { EdgeHealthView } from '../../../shared/edge-health/view.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { SignalReconciliation } from '../../../shared/schemas/edge-health.ts'
import { formatPct } from '../cards/risk/format.ts'
import { signedR } from '../cards/kinds/trade/outcome/excursionText.ts'
import type { EDGE_HEALTH_WORDS } from './locale/index.ts'
import type { Pair } from './pairs.ts'

/**
 * **SIG-C's lines** (D-889). Pure — the components draw what these return, and `edge-health.test.ts` pins each whole
 * line. R as every R in the journal (`signedR`: `+9.80R`, `−0.35R`, a real minus); money the same way, with a sign; the
 * drawdown to two places, as `formatPct` writes every percentage. Nothing to say → null, never a zero.
 *
 * The header's two lines are pairs, each figure drawn in its own isolate (GUARD-BOX-1 C1, D-1139); the #trade's line is
 * a sentence whose figures are isolated in the locale.
 */
type Words = (typeof EDGE_HEALTH_WORDS)['en']

const signedMoney = (minor: number): string => `${minor < 0 ? '−' : minor > 0 ? '+' : ''}${formatMinor(Math.abs(minor))}`

export interface HealthLines {
  readonly health: readonly Pair[]
  /** The whole line receding, «نمونه کم» after it — under 8 trend days. */
  readonly few: boolean
  readonly week: readonly Pair[] | null
}

export function healthLines(view: EdgeHealthView | null, words: Words): HealthLines | null {
  const health = view?.health ?? null
  if (view === null || health === null) return null
  const { week } = view
  return {
    health: words.health(health.days, signedR(health.sum_r_hundredths), health.trend_days, formatPct(health.max_dd_bp)),
    few: health.few_trend_days,
    week: week === null ? null : words.week(signedMoney(week.gap_minor), view.currency, signedR(week.gap_r_hundredths), week.trades),
  }
}

export function tradeGapLine(row: SignalReconciliation | null, currency: string, words: Words): ReactNode {
  if (row === null) return null
  const r = signedR(row.gap_r_hundredths)
  const money = signedMoney(row.gap_minor)
  if (row.bt_outcome === 'UNFILLED' || row.bt_fill_scaled === null || row.bt_exit_scaled === null) return words.tradeUnfilled(r, money, currency)
  return words.trade(formatScaled(row.bt_fill_scaled, row.price_scale), formatScaled(row.bt_exit_scaled, row.price_scale), words.outcome[row.bt_outcome], r, money, currency)
}
