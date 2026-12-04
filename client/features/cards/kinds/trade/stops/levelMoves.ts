import { createContext, useContext } from 'react'

import type { LevelMovesByPosition, TimelineMove } from '../../../../../../shared/level-moves/timeline.ts'

/**
 * **Each position's stop and target moves** (STOP-HIST-1, D-571) — the day read's `level_moves`, keyed by the
 * position's ticket. A context, as the settlements are: the page that holds the day's read provides it (`DayRead`), and
 * with no provider a card shows no history.
 */
export const NO_MOVES: LevelMovesByPosition = {}
const NONE: readonly TimelineMove[] = []

export const LevelMovesContext = createContext<LevelMovesByPosition>(NO_MOVES)

/** This position's moves in time order; empty for a card with no position, or before the day is read. */
export function useLevelMoves(positionTicket: string | null): readonly TimelineMove[] {
  const moves = useContext(LevelMovesContext)
  return positionTicket === null ? NONE : (moves[positionTicket] ?? NONE)
}

/** Every position's moves in the day read — for a reader of the whole day (the last change from MetaTrader, D-1143). */
export function useDayLevelMoves(): LevelMovesByPosition {
  return useContext(LevelMovesContext)
}
