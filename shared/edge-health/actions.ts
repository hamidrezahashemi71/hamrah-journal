import type { Direction } from '../schemas/primitives.ts'
import { M1_SECONDS } from '../sp2l/bars.ts'
import { e1Window, matchTrades, type MatchSignal } from './match.ts'
import { SIGNAL1_PYRAMID, type Signal1Pyramid } from './params.ts'

/**
 * **What he did with each shadow signal — derived on every read from records, nothing stored, nothing typed** (SIG-HIST-1
 * item 2, D-1074). Pure. In this order, the first that holds:
 *
 * 1. `TAKEN` — the #plan made from the signal (`signal_plans`, 0080) has a live #trade recorded from it, or its executor
 *    order FILLED; else a stored reconciliation names his trade (`signal_reconciliations`, the weekly pass's bar-exact
 *    match, D-887); else **the window rule** — `matchTrades`, the reconciliation's own: his #trade of the signal's account,
 *    symbol and side whose MetaTrader entry is in `[key bar's close, close of the 6th bar after it)`. With no bars at a
 *    read, the six bars are the six minutes after the key bar (`e1Window` over minutes) — the by-row window whenever
 *    those minutes are bars, as they are inside the detector's hours.
 * 2. `SENT_UNFILLED` — that plan reached MetaTrader (an executor order sent, placed, removed or expired; his «دستی گذاشتم»
 *    hold; its ticket from the sync) and nothing filled.
 * 3. `PLAN_MADE` — a plan made from it (in the bin too), never sent.
 * 4. `LET_PASS` — none of these, and his MetaTrader is known recorded past the signal's window (`knownThrough`);
 *    otherwise `UNKNOWN` — never «let pass» asserted while a trade of his may simply not be in the journal yet
 *    (data-integrity-reviewer on the design).
 *
 * **Two signals, one trade:** a trade recorded from a signal's plan, or named by a stored reconciliation, belongs to that
 * signal and leaves the pool first; the rest go by `matchTrades` — signals in minute order, each keeping the earliest
 * trade in its window not already kept. One trade ↔ one signal.
 */
export type SignalAction = 'TAKEN' | 'SENT_UNFILLED' | 'PLAN_MADE' | 'LET_PASS' | 'UNKNOWN'

export interface ActionSignal {
  readonly id: string
  readonly symbol: string
  readonly side: Direction
  /** The signal bar's minute, broker clock. */
  readonly signal_time: number
  readonly broker_day: string
}

/** The plan made from a signal, as the records hold it. */
export interface ActionPlan {
  readonly card_id: string
  /** It reached MetaTrader: an executor order sent, placed, removed or expired, his hold, or the sync's ticket. */
  readonly sent: boolean
  /** Its executor order filled — a trade, recorded or not yet. */
  readonly filled: boolean
}

/** One of his live #trades the read holds: by its plan link, or by its MetaTrader entry. */
export interface ActionTrade {
  readonly id: string
  readonly symbol: string
  readonly side: Direction
  /** The opening deal's broker time, whole seconds — null for a trade MetaTrader never held (no window matches it). */
  readonly entry_time: number | null
  readonly from_plan_card_id: string | null
}

export interface ActionFacts {
  readonly plans: ReadonlyMap<string, ActionPlan>
  /** Signal → his trade, by a stored reconciliation. */
  readonly reconciled: ReadonlyMap<string, string>
  readonly trades: readonly ActionTrade[]
  /** Broker seconds until which his MetaTrader is known recorded on that broker day, or null when nothing says so. */
  readonly knownThrough: (brokerDay: string) => number | null
}

export interface SignalDid {
  readonly action: SignalAction
  readonly plan_card_id: string | null
  readonly trade_card_id: string | null
}

/** The signal's E1 window by minutes: the key bar's close to the close of the `e1WaitBars`-th minute after it. */
export function windowOf(signal: Pick<ActionSignal, 'signal_time'>, rules: Signal1Pyramid = SIGNAL1_PYRAMID): { readonly window_from: number; readonly window_to: number } {
  const key = signal.signal_time + M1_SECONDS
  return e1Window(key, Array.from({ length: rules.e1WaitBars }, (_, index) => key + (index + 1) * M1_SECONDS))
}

export function actionsOf(signals: readonly ActionSignal[], facts: ActionFacts, rules: Signal1Pyramid = SIGNAL1_PYRAMID): ReadonlyMap<string, SignalDid> {
  const did = new Map<string, SignalDid>()
  const claimed = new Set<string>()
  const ordered = [...signals].sort((a, b) => a.signal_time - b.signal_time || a.id.localeCompare(b.id))
  const take = (signal: ActionSignal, trade: string | null): void => {
    if (trade !== null) claimed.add(trade)
    did.set(signal.id, { action: 'TAKEN', plan_card_id: facts.plans.get(signal.id)?.card_id ?? null, trade_card_id: trade })
  }
  // 1a. The records that name the signal — its plan's trade or filled order first, then a stored reconciliation.
  for (const signal of ordered) {
    const plan = facts.plans.get(signal.id)
    const trade = plan === undefined ? undefined : facts.trades.find((one) => one.from_plan_card_id === plan.card_id)
    // Every trade of the plan is this signal's, the first one named: a two-target plan's second half is no other signal's (D-1244).
    for (const one of facts.trades) if (plan !== undefined && one.from_plan_card_id === plan.card_id) claimed.add(one.id)
    if (trade !== undefined) take(signal, trade.id)
    else if (plan?.filled === true) take(signal, null)
  }
  // A reconciled trade counts only while it is one of his live trades: one in the bin, or destroyed, names nothing here
  // and the signal goes on to the window rule (data-integrity-reviewer on the finished code, MINOR 1).
  const live = new Set(facts.trades.map((trade) => trade.id))
  for (const signal of ordered) {
    const reconciled = facts.reconciled.get(signal.id)
    if (!did.has(signal.id) && reconciled !== undefined && live.has(reconciled) && !claimed.has(reconciled)) take(signal, reconciled)
  }
  // 1b. The window rule over what is left: matchTrades, the reconciliation's own.
  const open = ordered.filter((signal) => !did.has(signal.id))
  const windows: MatchSignal[] = open.map((signal) => ({ id: signal.id, symbol: signal.symbol, side: signal.side, signal_time: signal.signal_time, ...windowOf(signal, rules) }))
  const pool = facts.trades.flatMap((trade) => (trade.entry_time === null || claimed.has(trade.id) ? [] : [{ id: trade.id, symbol: trade.symbol, side: trade.side, entry_time: trade.entry_time }]))
  const matched = matchTrades(windows, pool)
  // 2–4. What the plan's records and the recording say.
  for (const signal of open) {
    const plan = facts.plans.get(signal.id)
    const trade = matched.get(signal.id)
    const plan_card_id = plan?.card_id ?? null
    if (trade !== undefined) did.set(signal.id, { action: 'TAKEN', plan_card_id, trade_card_id: trade })
    else if (plan !== undefined) did.set(signal.id, { action: plan.sent ? 'SENT_UNFILLED' : 'PLAN_MADE', plan_card_id, trade_card_id: null })
    else {
      const known = facts.knownThrough(signal.broker_day)
      did.set(signal.id, { action: known !== null && known >= windowOf(signal, rules).window_to ? 'LET_PASS' : 'UNKNOWN', plan_card_id: null, trade_card_id: null })
    }
  }
  return did
}
