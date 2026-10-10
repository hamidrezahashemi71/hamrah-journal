import type { Card } from '../../../../../../shared/schemas/card.ts'
import { secondsWithoutStop, type StopSource } from '../../../../../../shared/stops/stop-evidence.ts'

/**
 * **Which of a `#trade`'s stop lines are drawn, and what each says** (day 23C-2, Addendum A, D-375). Pure.
 *
 * - **"stop when set"**: only when MetaTrader saw it set (`stop_source`). A stop he typed is the position line's, and
 *   carries no such label. Its minutes without a stop are **derived here**, from the two broker stamps, never stored.
 * - **"seen at startup"** and **"stop at close"**: shown under their own labels, and nothing computes risk from them.
 *
 * A line whose columns are all null is not drawn: absent is absent, never a zero nobody read.
 */

export type StopFacts = Pick<
  Card,
  | 'stop_price_scaled' | 'stop_source' | 'stop_set_broker_time' | 'mt5_broker_time'
  | 'startup_stop_scaled' | 'startup_target_scaled' | 'close_stop_scaled' | 'close_target_scaled'
>

export type StopLine =
  | {
      readonly line: 'when-set'; readonly stop: number; readonly source: StopSource; readonly seconds: number | null
      /**
       * The seconds come from his log's wall clock placed on the broker's (D-377), not from two broker stamps — and the
       * offset may have been assumed — so they are read as approximate (`data-integrity-reviewer`, 23C-2).
       */
      readonly approximate: boolean
    }
  | { readonly line: 'startup' | 'close'; readonly stop: number | null; readonly target: number | null }

export function stopLinesOf(card: StopFacts): StopLine[] {
  const lines: StopLine[] = []
  if (card.stop_source !== null && card.stop_price_scaled !== null && card.stop_set_broker_time !== null) {
    const seconds = card.mt5_broker_time === null
      ? null
      : secondsWithoutStop({ source: card.stop_source, broker_time_unix: unixOf(card.stop_set_broker_time) }, unixOf(card.mt5_broker_time))
    lines.push({ line: 'when-set', stop: card.stop_price_scaled, source: card.stop_source, seconds, approximate: card.stop_source === 'TERMINAL_LOG' })
  }
  if (card.startup_stop_scaled !== null || card.startup_target_scaled !== null) {
    lines.push({ line: 'startup', stop: card.startup_stop_scaled, target: card.startup_target_scaled })
  }
  if (card.close_stop_scaled !== null || card.close_target_scaled !== null) {
    lines.push({ line: 'close', stop: card.close_stop_scaled, target: card.close_target_scaled })
  }
  return lines
}

export interface DurationUnits {
  readonly h: string
  readonly min: string
  readonly s: string
}

/** `24 s`, `1 min 53 s`, `2 min`, `1 h 5 min` — whole units, Latin digits, the largest two that are not zero. */
export function durationText(seconds: number, units: DurationUnits): string {
  if (seconds < 60) return `${String(seconds)} ${units.s}`
  if (seconds < 3600) {
    const rest = seconds % 60
    const minutes = `${String(Math.floor(seconds / 60))} ${units.min}`
    return rest === 0 ? minutes : `${minutes} ${String(rest)} ${units.s}`
  }
  const minutes = Math.floor((seconds % 3600) / 60)
  const hours = `${String(Math.floor(seconds / 3600))} ${units.h}`
  return minutes === 0 ? hours : `${hours} ${String(minutes)} ${units.min}`
}

/** A broker stamp carries no offset; read both the same way, and their difference is the broker clock's own. */
function unixOf(brokerStamp: string): number {
  return Date.parse(`${brokerStamp}Z`) / 1000
}
