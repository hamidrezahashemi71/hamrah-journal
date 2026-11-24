/**
 * **A #trade written from a plan's fill, with what its desktop line names** (DESK-NOTIFY-1 part B, D-1098) — the one
 * shape `server/repository/plan-fills.ts` reads and `server/live/fill-voice.ts` says. No money, no price.
 */
export interface PlanFill {
  readonly account_id: string
  /** MetaTrader's `DEAL:…` ticket — with the account, the fill's own key. */
  readonly mt5_ticket: string
  /** When the card was written (ISO with offset). */
  readonly created_at: string
  /** The deal's instant (his clock). */
  readonly occurred_at: string
  /** The broker's wall clock of the deal, no offset; null on a card that has none. */
  readonly mt5_broker_time: string | null
  readonly symbol: string | null
  readonly direction: 'LONG' | 'SHORT' | null
  readonly volume_lots_hundredths: number | null
  /** The plan's reference id; null for a plan from before 0067. */
  readonly plan_ref: string | null
}
