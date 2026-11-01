import type { Direction } from '../schemas/primitives.ts'
import { M1_SECONDS } from '../sp2l/bars.ts'

/**
 * **Which of his trades was taken from a shadow signal** — the owner's plan-mode ruling R2 of 2026-11-02 (SIG-C item 2,
 * D-887). Pure.
 *
 * Nothing links a signal to his plan or trade (SIG-B's link was never built), so a trade is matched by when it filled:
 * his #trade on the signal's account, symbol and side whose MetaTrader entry falls inside the signal's own E1 window —
 * from the key bar's close to the close of the sixth bar after it, by row (`e1WaitBars`, the reference's
 * `e1_wait_bars`) — the very bars the backtest's limit waits on. Signals are taken in their order and each keeps the
 * earliest such trade not already kept: one trade ↔ one signal, so two signals a minute apart never share his trade.
 */

export interface MatchSignal {
  readonly id: string
  readonly symbol: string
  readonly side: Direction
  readonly signal_time: number
  /** Broker seconds: the key bar's close, and the close of the last bar the limit waits on. */
  readonly window_from: number
  readonly window_to: number
}

export interface MatchTrade {
  readonly id: string
  readonly symbol: string
  readonly side: Direction
  /** His opening deal's broker time, whole seconds. */
  readonly entry_time: number
}

/** The window of a signal whose key bar opens at `keyTime`, with the open times of the rows after it (as many as read). */
export function e1Window(keyTime: number, waitRowTimes: readonly number[]): { readonly window_from: number; readonly window_to: number } {
  const last = waitRowTimes.at(-1) ?? keyTime
  return { window_from: keyTime + M1_SECONDS, window_to: last + M1_SECONDS }
}

/** Signal id → trade id. A trade inside `[window_from, window_to)` of its symbol and side. */
export function matchTrades(signals: readonly MatchSignal[], trades: readonly MatchTrade[]): ReadonlyMap<string, string> {
  const kept = new Map<string, string>()
  const used = new Set<string>()
  const ordered = [...signals].sort((a, b) => a.signal_time - b.signal_time || a.id.localeCompare(b.id))
  const byEntry = [...trades].sort((a, b) => a.entry_time - b.entry_time || a.id.localeCompare(b.id))
  for (const signal of ordered) {
    const trade = byEntry.find((one) => !used.has(one.id) && one.symbol === signal.symbol && one.side === signal.side
      && one.entry_time >= signal.window_from && one.entry_time < signal.window_to)
    if (trade === undefined) continue
    kept.set(signal.id, trade.id)
    used.add(trade.id)
  }
  return kept
}
