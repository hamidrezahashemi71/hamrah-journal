import { brokerStampIso } from '../../shared/broker-clock.ts'
import type { ConditionVerdict } from '../../shared/executor/cancel-conditions.ts'
import { lotsTextOf, priceTextOf } from '../../shared/executor/protocol.ts'
import type { SendVerdict } from '../../shared/executor/send-gates.ts'
import { plannedRrHundredths, riskPctBpOf } from '../../shared/risk.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { hasTwoParts, secondHalfOf } from '../../shared/schemas/plan-parts.ts'

/**
 * **What the send dialog shows above its rows** (EXEC-1 item 4) — the numbers that will be sent, as text at the
 * instrument's own digits. Moved out of `service.ts` whole when UX-10C's conditions took it past the ~250-line rule.
 */
export interface SendPreview {
  readonly login: number | null
  readonly symbol: string | null
  readonly side: 'BUY' | 'SELL' | null
  readonly entry: string | null
  readonly sl: string | null
  readonly tp: string | null
  readonly lots: string | null
  readonly risk_minor: number | null
  readonly risk_pct_bp: number | null
  readonly rr_hundredths: number | null
  /** His time, resolved on the broker's clock (UX-10C) — today's rule when he chose none; null when it is refused. */
  readonly expires_broker: string | null
  /**
   * **A two-target plan's halves, first then second** (PLAN-PARTS-2, D-1237) — absent on every other plan. `lots` and `risk_minor`
   * above are then their SUM, to the cent; `tp` and `rr_hundredths` are null, since the plan has no one target.
   */
  readonly halves?: readonly [PreviewHalf, PreviewHalf]
}

export interface PreviewHalf {
  readonly tp: string | null
  readonly lots: string | null
  readonly risk_minor: number | null
  readonly rr_hundredths: number | null
}

export function previewOf(
  { plan, account }: { readonly plan: Card; readonly account: Account }, scale: number | undefined, dayStartMinor: number | null,
  verdict: SendVerdict, conditions: ConditionVerdict, risks: readonly [number, number] | null = null,
): SendPreview {
  const price = (scaled: number | null): string | null => (scaled === null || scale === undefined ? null : priceTextOf(scaled, scale))
  const expiry = conditions.expiry_unix
  const rr = (target: number | null): number | null => (plan.entry_price_scaled === null || plan.stop_price_scaled === null || target === null
    ? null : plannedRrHundredths(plan.entry_price_scaled, plan.stop_price_scaled, target))
  const half = (target: number | null, lots: number | null, risk: number | undefined): PreviewHalf => (
    { tp: price(target), lots: lots === null ? null : lotsTextOf(lots), risk_minor: risk ?? null, rr_hundredths: rr(target) })
  const parted = hasTwoParts(plan)
  return {
    login: account.mt5_account_number,
    symbol: plan.symbol,
    side: plan.direction === null ? null : plan.direction === 'LONG' ? 'BUY' : 'SELL',
    entry: price(plan.entry_price_scaled), sl: price(plan.stop_price_scaled), tp: parted ? null : price(plan.target_price_scaled),
    lots: plan.volume_lots_hundredths === null ? null : lotsTextOf(plan.volume_lots_hundredths),
    risk_minor: verdict.risk_minor,
    risk_pct_bp: verdict.risk_minor === null || dayStartMinor === null || dayStartMinor <= 0 ? null : riskPctBpOf(verdict.risk_minor, dayStartMinor),
    rr_hundredths: parted ? null : rr(plan.target_price_scaled),
    expires_broker: expiry === null ? null : brokerStampIso(expiry),
    ...(parted ? { halves: [half(plan.target_price_scaled, plan.part1_lots_hundredths, risks?.[0]), half(plan.target2_price_scaled, secondHalfOf(plan), risks?.[1])] as const } : {}),
  }
}
