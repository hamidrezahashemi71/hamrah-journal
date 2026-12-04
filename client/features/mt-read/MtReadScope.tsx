import { createContext, useContext, useMemo, type ReactNode } from 'react'

import { definitionFor } from '../../../shared/instrument-definition.ts'
import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { positionFeed } from '../../../shared/position-feed/feed.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useDayCards, useDayLevelMoves } from '../cards/index.ts'
import type { ReadState } from './freshness.ts'
import { dayChangeOf, type DayChange } from './lastChange.ts'
import type { Again } from './readAgain.ts'
import { useFreshness } from './useFreshness.ts'
import { useReadAgain } from './useReadAgain.ts'

/** What «آخرین خواندن از متاتریدر» says, wherever it is drawn: the read, and the last thing that changed today. */
export interface MtRead {
  readonly read: ReadState
  /** Nothing until the day in hand is known to be his (`dayChangeOf`); then its newest event, or none. */
  readonly change: DayChange
  /** «خواندن دوباره» (D-1148): what it says, and the press — null while there is no read of this account to read again. */
  readonly again: Again | null
}

const MtReadContext = createContext<MtRead | null>(null)

/**
 * **The last read from MetaTrader, held once per day panel** (GUARD-BOX-1 C5; D-1143) — inside the day's one guard read
 * (`DayGuardScope` hands it today's status; null on any other day), so the box in the start column and the line in the
 * guard's now read one memory and ONE timer. Its children are handed in, so its step each second re-renders only what
 * reads it.
 *
 * The last change is the newest of the day's position events, from the day read the page already holds (`DayRead`) — the
 * feed's own source; nothing is asked here. Only this account's cards of this day are read, and nothing is said until
 * one of them is in hand (`dayChangeOf`, the review's MINOR 2).
 *
 * And «خواندن دوباره», held here beside the read it makes current (`useReadAgain`, GUARD-READ-1 G2, D-1148): one press for
 * the box and the line, its 20 s measured on the same timer's clock.
 */
export function MtReadScope({ accountId, day, status, instruments, children }: {
  accountId: string
  /** The day on screen: its cards alone are read. */
  day: string | null
  /** Today's status of the guard, or null — a past day, or nothing read yet. */
  status: GuardStatus | null
  instruments: readonly Instrument[]
  children: ReactNode
}) {
  const { read, nowPerf } = useFreshness(accountId, status)
  const again = useReadAgain(accountId, status, read, nowPerf)
  const cards = useDayCards()
  const levelMoves = useDayLevelMoves()
  const change = useMemo(() => dayChangeOf(cards, accountId, day, (mine) => positionFeed({
    cards: mine,
    levelMoves,
    priceScaleOf: (symbol) => (symbol === null ? null : definitionFor(instruments, symbol)?.price_scale ?? null),
  })), [cards, levelMoves, instruments, accountId, day])
  return <MtReadContext value={{ read, change, again }}>{children}</MtReadContext>
}

/** Null outside a day panel. */
export function useMtRead(): MtRead | null {
  return useContext(MtReadContext)
}

/** Exported for the static-markup tests that draw the box or the line with a read in hand (D-034). */
export { MtReadContext }
