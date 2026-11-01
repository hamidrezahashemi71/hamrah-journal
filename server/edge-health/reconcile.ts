import { brokerStampIso, brokerUnixOfStamp } from '../../shared/broker-clock.ts'
import { brokerDayOfUnix } from '../../shared/broker-day.ts'
import { gapOf } from '../../shared/edge-health/gap.ts'
import { e1Window, matchTrades, type MatchSignal } from '../../shared/edge-health/match.ts'
import { SIGNAL1_PYRAMID } from '../../shared/edge-health/params.ts'
import { spreadWithoutBars, walkHit } from '../../shared/edge-health/walk.ts'
import type { InstrumentSpec } from '../../shared/risk.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { SignalReconciliation } from '../../shared/schemas/edge-health.ts'
import type { Signal } from '../../shared/schemas/signal.ts'
import type { OhlcBar } from '../../shared/sp2l/bars.ts'
import { tradeOutcome } from '../../shared/trade-outcome.ts'
import type { Db } from '../db/connection.ts'
import { listClosedPositionsBetween } from '../repository/closed-positions.ts'
import { listSettlingCards } from '../repository/settling-cards.ts'
import { reconciledOf } from '../repository/signal-reconciliations.ts'
import { listSignalsOfDays } from '../repository/signals.ts'

/**
 * **The window's taken shadow signals, each beside its backtest** (SIG-C item 2; the owner's rulings R2 and R3 of
 * 2026-11-02, D-887). Reads; writes nothing — the pass writes the rows in its one transaction.
 *
 * For every SHADOW signal of the window not yet reconciled: its E1 window from the read bars (by row, on its own day),
 * his closed position matched in it (`matchTrades`), the backtest's walk of the signal's own E1/SL/TP over the same bars
 * (the system's rule at its own size: leg 1 goes to E1 at +1R), and the gap (`gapOf`, its only author). A signal whose
 * bar is not in the read, a trade not yet closed or whose net cannot be said, a walk the bars end inside, or a signal at
 * another scale than the instrument's: no row — said nothing, never guessed; a later week tries again while the signal
 * is in its window.
 */
export interface ReconcileInput {
  readonly db: Db
  readonly accountId: string
  readonly symbol: string
  readonly instrument: InstrumentSpec
  readonly bars: readonly OhlcBar[]
  readonly from: string
  readonly to: string
  readonly at: string
}

interface Located {
  readonly signal: Signal
  readonly row: number
  readonly match: MatchSignal
}

export function reconciliationsOf({ db, accountId, symbol, instrument, bars, from, to, at }: ReconcileInput): SignalReconciliation[] {
  const done = reconciledOf(db, accountId)
  const rowOf = new Map(bars.map((bar, row) => [bar.time, row]))
  const located: Located[] = []
  for (const signal of listSignalsOfDays(db, accountId, symbol, from, to)) {
    const row = rowOf.get(signal.signal_time)
    const key = row === undefined ? undefined : bars[row + 1]
    if (done.signals.has(signal.id) || row === undefined || key === undefined || signal.price_scale !== instrument.price_scale) continue
    const day = brokerDayOfUnix(signal.signal_time)
    const waits = bars.slice(row + 2, row + 2 + SIGNAL1_PYRAMID.e1WaitBars).filter((bar) => brokerDayOfUnix(bar.time) === day).map((bar) => bar.time)
    located.push({ signal, row, match: { id: signal.id, symbol: signal.symbol, side: signal.side, signal_time: signal.signal_time, ...e1Window(key.time, waits) } })
  }
  const first = located[0]
  if (first === undefined) return []
  const latest = Math.max(...located.map(({ match }) => match.window_to))
  const trades = listClosedPositionsBetween(db, accountId, brokerStampIso(first.match.window_from), brokerStampIso(latest)).filter((card) => !done.trades.has(card.id))
  const byId = new Map(trades.map((card) => [card.id, card]))
  const matched = matchTrades(located.map(({ match }) => match), trades.flatMap((card) => card.direction === null || card.symbol === null || card.mt5_broker_time === null ? [] : [{
    id: card.id, symbol: card.symbol, side: card.direction, entry_time: brokerUnixOfStamp(card.mt5_broker_time),
  }]))

  const rows: SignalReconciliation[] = []
  for (const { signal, row } of located) {
    const card = byId.get(matched.get(signal.id) ?? '')
    const reconciliation = card === undefined ? null : reconcile(db, signal, row, card, instrument, bars, at)
    if (reconciliation !== null) rows.push(reconciliation)
  }
  return rows
}

function reconcile(db: Db, signal: Signal, row: number, card: Card, instrument: InstrumentSpec, bars: readonly OhlcBar[], at: string): SignalReconciliation | null {
  const { entry_price_scaled: fill, avg_exit_price_scaled: exit, volume_lots_hundredths: volume, mt5_broker_time: entered } = card
  if (fill === null || exit === null || volume === null || entered === null) return null
  const settling = listSettlingCards(db, card.account_id, [card.id])
  const outcome = tradeOutcome(card, settling, instrument)
  const closes = settling.flatMap((one) => one.mt5_broker_time === null ? [] : [brokerUnixOfStamp(one.mt5_broker_time)])
  if (outcome.state !== 'closed' || closes.length === 0) return null
  // A close stamped before its own entry is a card to put right, not a trade to measure (data-integrity-reviewer, D-891).
  if (Math.max(...closes) < brokerUnixOfStamp(entered)) return null

  const walk = walkHit(bars, row, signal, true)
  if (walk.state === 'unfinished') return null
  const filled = walk.state === 'done'
  const gap = gapOf({
    instrument, side: signal.side, e1_scaled: signal.e1_scaled, sl_scaled: signal.sl_scaled,
    backtest: filled ? { exit_scaled: walk.exit_scaled } : null,
    real: { fill_scaled: fill, exit_scaled: exit, net_minor: outcome.net_minor, volume_lots_hundredths: volume },
    spread: spreadWithoutBars(instrument),
  })
  return {
    signal_id: signal.id, account_id: signal.account_id, trade_card_id: card.id, price_scale: instrument.price_scale,
    bt_outcome: filled ? walk.outcome : 'UNFILLED',
    bt_fill_time: filled ? (bars[walk.fill] as OhlcBar).time : null,
    bt_fill_scaled: filled ? signal.e1_scaled : null,
    bt_exit_time: filled ? (bars[walk.exit] as OhlcBar).time : null,
    bt_exit_scaled: filled ? walk.exit_scaled : null,
    real_fill_time: brokerUnixOfStamp(entered), real_fill_scaled: fill,
    real_exit_time: Math.max(...closes), real_exit_scaled: exit,
    volume_lots_hundredths: volume, ...gap, reconciled_at: at,
  }
}
