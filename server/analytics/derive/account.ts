import type { GuardSettings } from '../../../shared/schemas/guard-settings.ts'
import type { MoodRow } from '../../../shared/trade-stamps/broker-wall.ts'
import { balanceAtDayEnd, dayLoss, type DayLossInput } from '../../domain/balance.ts'
import { countCell, moneyCell, type Cells } from './cells.ts'

/**
 * **What a day's derived cells need from its whole account, read once per account** (STATS-1A, D-895): the balance's own
 * inputs (the opening balance and every card that moves it — SPEC §4, R-b), every «از دست رفت» that opens the urge
 * window, and his rules as Settings stand at this read. A day's own input (`readDayReviewInput`) holds none of these:
 * a balance depends on everything before the day, and a window can open on the day before. Read by `account-reads.ts`.
 */
export interface AccountReads {
  readonly initialBalanceMinor: number
  readonly balanceCards: readonly DayLossInput[]
  readonly urgeMarks: readonly string[]
  readonly settings: GuardSettings
  /** Every mood of the account (HOUG-1): a close is answered by a mood on its own tab, which may be any day. */
  readonly moods: readonly MoodRow[]
  /** The account's trades whose play was named after they closed (SETUP-BULK-1, D-1187): a plan or a leg 1 may be of any day. */
  readonly namedAfterClose: ReadonlySet<string>
}

/**
 * **The day's balance and the firm's two limits as they stand** (STATS-1A, D-895) — the equity curve's inputs, each
 * from the one function the header and the daily-loss limit read it with (`dayLoss`, `server/domain/balance.ts`):
 *
 *   balance_start = opening + Σ balance effect of the cards filed under an earlier day
 *   pnl_day       = Σ P/L of the cards filed under the day — a deposit is not P/L (D-340)
 *   balance_end   = balance_start + Σ balance effect of the day's own cards (`balanceAtDayEnd`)
 *
 * By the day the cards are filed under, never by their instant (ARCHITECTURE §6's banner). R30/R31 are his Settings at
 * this read; a limit switched off is an empty cell, and its basis or mode still says what it would be judged by. STATS-1B
 * adds two more rules as they stand: his end moods (Q1) and R5's gap after a loss (D-906).
 */
export function dayBalanceCells(account: AccountReads, day: string): Cells {
  const { balance_at_day_start_minor: start, day_net_minor: pnl } = dayLoss(account.initialBalanceMinor, account.balanceCards, day)
  const { settings } = account
  return {
    initial_balance: moneyCell(account.initialBalanceMinor),
    balance_start: moneyCell(start),
    pnl_day: moneyCell(pnl),
    balance_end: moneyCell(balanceAtDayEnd(account.initialBalanceMinor, account.balanceCards, day)),
    r30_limit_bp: countCell(settings.prop_daily_dd_max_bp),
    r30_basis: settings.prop_daily_dd_basis,
    r31_limit_bp: countCell(settings.prop_total_dd_max_bp),
    r31_mode: settings.prop_total_dd_mode,
    end_moods: settings.end_moods.length === 0 ? null : settings.end_moods.join(' '),
    reentry_gap_min: countCell(settings.revenge_minutes),
  }
}
