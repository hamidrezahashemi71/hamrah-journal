import type { GuardStatus } from '../live-guard/status.ts'

/**
 * **The account line of the prep card — SURVIVE-1's facts as the guard last measured them** (PREP-1 item 2; MARKET_PREP
 * step 0: «بودجهٔ امروز، فاصله تا DD روزانه/کل، آیا قانون نصف‌شدن فعال است»). Pure; the guard's own figures, never a
 * second computation:
 *
 *   budget        B, R9's daily risk budget (`status.budget`), and whether it is half today — the day began in drawdown
 *   daily, total  the prop firm's room to its daily and total drawdown if every open position stops out (R30/R31's
 *                 `room_minor`) — null while a limit is unset or the open risk unknown («—», never 0)
 *   half_risk     R8's 3 %-from-peak halving (`weights.drawdown_active`) — null when it was not measured
 *
 * Null when the guard is not watching this account: the line then says «نامعلوم» (scope-warden: nothing richer).
 */
export interface PrepAccountFacts {
  readonly budget_minor: number | null
  readonly budget_halved: boolean
  readonly daily_room_minor: number | null
  readonly total_room_minor: number | null
  readonly half_risk: boolean | null
}

export function prepAccountOf(status: GuardStatus, accountId: string): PrepAccountFacts | null {
  if (status.state !== 'watching' || status.account_id !== accountId) return null
  return {
    budget_minor: status.budget?.budget_minor ?? null,
    budget_halved: status.budget?.halved ?? false,
    daily_room_minor: status.prop_drawdown?.daily?.ceiling?.room_minor ?? null,
    total_room_minor: status.prop_drawdown?.total?.room_minor ?? null,
    half_risk: status.weights.drawdown_active,
  }
}
