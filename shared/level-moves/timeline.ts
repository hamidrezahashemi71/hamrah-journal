import { rHundredthsOf } from '../excursion.ts'
import type { LevelKind, LevelMove } from '../schemas/level-move.ts'
import type { Direction } from '../schemas/primitives.ts'

/**
 * **A position's stop or target, step by step, in R** (STOP-HIST-1, D-571). Pure; derived on every read.
 *
 * - **It starts at the #trade's initial value** — the stop when set, the R basis, which never moves (D-312) — and each
 *   stored move that changes the level is a step. A move that only restates the level before is not a step: the first
 *   recorder line of a position is kept whatever it holds (`moves.ts`), and here it drops out when it equals the
 *   initial stop.
 * - **Each step is its level in R**, signed in his favour: `(level − entry) ÷ |entry − initial stop|` for a long, the
 *   other way for a short — `+0.37R` is a stop locking 0.37R. Null with no initial stop to measure by.
 * - **A step away from the entry is `widened`**, and carries how far in R it moved (`−0.20R` for a stop). A removal is
 *   neither: it is R3's alert, and the step says «removed».
 * - **The pair at close has the last word** (the brief's item 3): when the card holds a level at close that is not the
 *   last step's, the recorder missed a move — the EA was off — and one more step says so (`gap`, «ثبت نشده»), with no
 *   time. When the recorder saw every change, the last step IS the level at close.
 * - A move at a scale the card's prices cannot hold exactly is left out, never rounded.
 */
export interface TimelineTrade {
  readonly direction: Direction | null
  readonly entry_price_scaled: number | null
  readonly stop_price_scaled: number | null
  readonly target_price_scaled: number | null
  readonly close_stop_scaled: number | null
  readonly close_target_scaled: number | null
}

export interface LevelStep {
  /** Null: the level was removed. */
  readonly price_scaled: number | null
  /** The broker's clock; null for the initial value and for a gap. */
  readonly broker_time: string | null
  /** The level in hundredths of R, signed in his favour. */
  readonly r_hundredths: number | null
  /** On a step away from the entry: how far it moved, in hundredths of R (negative for a stop). Null otherwise. */
  readonly widened_by_r_hundredths: number | null
  readonly widened: boolean
  readonly initial: boolean
  readonly gap: boolean
}

/** A stored move as the day read hands it to a card: the four columns the timeline reads. */
export type TimelineMove = Pick<LevelMove, 'level' | 'broker_time' | 'price_scale' | 'to_scaled'>

/** The day read's `level_moves`: each position's moves in time order, keyed by its ticket (`POSITION:<n>`). */
export type LevelMovesByPosition = Readonly<Record<string, readonly TimelineMove[]>>

/** Stored rows, in time order, grouped by position — the four columns the timeline reads and nothing else. */
export function movesByPosition(moves: readonly LevelMove[]): LevelMovesByPosition {
  const grouped: Record<string, TimelineMove[]> = {}
  for (const { position_ticket, level, broker_time, price_scale, to_scaled } of moves) {
    ;(grouped[position_ticket] ??= []).push({ level, broker_time, price_scale, to_scaled })
  }
  return grouped
}

/** A price at `from` scale re-said at `to` scale — only when it is exact. */
function atScale(price: number, from: number, to: number): number | 'inexact' {
  if (from === to) return price
  if (to > from) return price * (to / from)
  const factor = from / to
  return price % factor === 0 ? price / factor : 'inexact'
}

export function levelTimeline(input: {
  readonly trade: TimelineTrade
  /** The scale the card's prices are at — its instrument's. */
  readonly priceScale: number
  /** This position's stored moves, in time order. */
  readonly moves: readonly TimelineMove[]
  readonly level: LevelKind
}): LevelStep[] {
  const { trade, level } = input
  const initialStop = trade.stop_price_scaled
  const entry = trade.entry_price_scaled
  const basis = entry === null || initialStop === null ? 0 : Math.abs(entry - initialStop)
  const favour = (price: number): number | null =>
    entry === null || trade.direction === null ? null : trade.direction === 'LONG' ? price - entry : entry - price
  const inR = (price: number | null): number | null => {
    const move = price === null ? null : favour(price)
    return move === null ? null : rHundredthsOf(move, basis)
  }
  const step = (price: number | null, broker_time: string | null, before: number | null, flags: { initial?: boolean; gap?: boolean } = {}): LevelStep => {
    const now = price === null ? null : favour(price)
    const was = before === null ? null : favour(before)
    // Away from the entry: a stop further into his loss, a target further out.
    const away = now !== null && was !== null && (level === 'SL' ? now < was : now > was)
    return {
      price_scaled: price, broker_time, r_hundredths: inR(price),
      widened: !flags.initial && away,
      widened_by_r_hundredths: !flags.initial && away && now !== null && was !== null ? rHundredthsOf(now - was, basis) : null,
      initial: flags.initial === true, gap: flags.gap === true,
    }
  }

  const initial = level === 'SL' ? initialStop : trade.target_price_scaled
  const steps: LevelStep[] = [step(initial, null, null, { initial: true })]
  let last = initial
  for (const move of input.moves) {
    if (move.level !== level) continue
    const price = move.to_scaled === null ? null : atScale(move.to_scaled, move.price_scale, input.priceScale)
    if (price === 'inexact' || price === last) continue
    steps.push(step(price, move.broker_time, last))
    last = price
  }

  const atClose = level === 'SL' ? trade.close_stop_scaled : trade.close_target_scaled
  if (atClose !== null && atClose !== last) steps.push(step(atClose, null, last, { gap: true }))
  return steps
}
