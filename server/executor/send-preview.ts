import { brokerStampIso } from '../../shared/broker-clock.ts'
import type { ConditionVerdict } from '../../shared/executor/cancel-conditions.ts'
import { lotsTextOf, priceTextOf } from '../../shared/executor/protocol.ts'
import type { SendVerdict } from '../../shared/executor/send-gates.ts'
import { plannedRrHundredths, riskPctBpOf } from '../../shared/risk.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'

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
}

export function previewOf(
  { plan, account }: { readonly plan: Card; readonly account: Account }, scale: number | undefined, dayStartMinor: number | null,
  verdict: SendVerdict, conditions: ConditionVerdict,
): SendPreview {
  const price = (scaled: number | null): string | null => (scaled === null || scale === undefined ? null : priceTextOf(scaled, scale))
  const expiry = conditions.expiry_unix
  return {
    login: account.mt5_account_number,
    symbol: plan.symbol,
    side: plan.direction === null ? null : plan.direction === 'LONG' ? 'BUY' : 'SELL',
    entry: price(plan.entry_price_scaled), sl: price(plan.stop_price_scaled), tp: price(plan.target_price_scaled),
    lots: plan.volume_lots_hundredths === null ? null : lotsTextOf(plan.volume_lots_hundredths),
    risk_minor: verdict.risk_minor,
    risk_pct_bp: verdict.risk_minor === null || dayStartMinor === null || dayStartMinor <= 0 ? null : riskPctBpOf(verdict.risk_minor, dayStartMinor),
    rr_hundredths: plan.entry_price_scaled === null || plan.stop_price_scaled === null || plan.target_price_scaled === null
      ? null : plannedRrHundredths(plan.entry_price_scaled, plan.stop_price_scaled, plan.target_price_scaled),
    expires_broker: expiry === null ? null : brokerStampIso(expiry),
  }
}
