import type { EdgeHealthView } from '../../../shared/edge-health/view.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { SignalReconciliation } from '../../../shared/schemas/edge-health.ts'
import { formatPct } from '../cards/risk/format.ts'
import { signedR } from '../cards/kinds/trade/outcome/excursionText.ts'
import type { EDGE_HEALTH_WORDS } from './locale/index.ts'

/**
 * **SIG-C's lines, as text** (D-889). Pure — the components draw what these return, and `edge-health.test.ts` pins
 * each whole line. R as every R in the journal (`signedR`: `+9.80R`, `−0.35R`, a real minus); money the same way, with
 * a sign; the drawdown to two places, as `formatPct` writes every percentage. Nothing to say → null, never a zero.
 */
type Words = (typeof EDGE_HEALTH_WORDS)['en']

const signedMoney = (minor: number): string => `${minor < 0 ? '−' : minor > 0 ? '+' : ''}${formatMinor(Math.abs(minor))}`

export interface HealthLines {
  readonly health: string
  /** The whole line greyed — under 8 trend days. */
  readonly few: boolean
  readonly week: string | null
}

export function healthLines(view: EdgeHealthView | null, words: Words): HealthLines | null {
  const health = view?.health ?? null
  if (view === null || health === null) return null
  const line = words.health(health.days, signedR(health.sum_r_hundredths), health.trend_days, formatPct(health.max_dd_bp))
  const { week } = view
  return {
    health: health.few_trend_days ? `${line} · ${words.few}` : line,
    few: health.few_trend_days,
    week: week === null ? null : words.week(signedMoney(week.gap_minor), view.currency, signedR(week.gap_r_hundredths), week.trades),
  }
}

export function tradeGapLine(row: SignalReconciliation | null, currency: string, words: Words): string | null {
  if (row === null) return null
  const r = signedR(row.gap_r_hundredths)
  const money = signedMoney(row.gap_minor)
  if (row.bt_outcome === 'UNFILLED' || row.bt_fill_scaled === null || row.bt_exit_scaled === null) return words.tradeUnfilled(r, money, currency)
  return words.trade(formatScaled(row.bt_fill_scaled, row.price_scale), formatScaled(row.bt_exit_scaled, row.price_scale), words.outcome[row.bt_outcome], r, money, currency)
}
