import { formatScaled } from '../../../shared/price.ts'
import type { LevelKind } from '../../../shared/schemas/level-move.ts'
import type { LevelMoveFact } from '../../../shared/schemas/day-review.ts'

/**
 * **A position's stop and target moves, as the AI package writes them** (STOP-HIST-1, D-572) — the v4 facts' own steps,
 * so `day.md`, `trades.csv` and the review cannot disagree. The broker's clock, to the second; a move only the pair at
 * close knows of has no time.
 */
const priceOf = (move: LevelMoveFact): string => (move.price_scaled === null ? 'none' : formatScaled(move.price_scaled, move.price_scale))

/** `trades.csv`: `4148.284@12:31:00;4150.000@?` — `none` for a removal, `?` for an unrecorded move; empty when none. */
export function movesCell(moves: readonly LevelMoveFact[], level: LevelKind): string {
  return moves.filter((move) => move.level === level).map((move) => `${priceOf(move)}@${move.broker_time?.slice(11) ?? '?'}`).join(';')
}

/** `day.md`: `Stop moves (broker time): 4148.284 at 12:31:00 → 4150.000 not recorded`. Null when it never moved. */
export function movesLine(moves: readonly LevelMoveFact[], level: LevelKind): string | null {
  const mine = moves.filter((move) => move.level === level)
  if (mine.length === 0) return null
  const step = (move: LevelMoveFact): string =>
    `${priceOf(move)} ${move.broker_time === null ? 'not recorded' : `at ${move.broker_time.slice(11)}`}${move.widened ? ' (away from entry)' : ''}`
  return `${level === 'SL' ? 'Stop' : 'Target'} moves (broker time): ${mine.map(step).join(' → ')}`
}
