import type { CardPlanOffer } from '../../../shared/plan-build/offer.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { LiveEvent } from '../../../shared/schemas/live-event.ts'
import type { PlanClosure } from '../../../shared/schemas/plan-closure.ts'
import type { PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'
import type { DayMoves } from '../feed-move/index.ts'
import type { CardFolds } from './fold/useCardFolds.ts'

/**
 * **What the day's list is handed** — moved out of `CardList.tsx` unchanged when the day's tacks would have taken it past its
 * ~250 lines (DAY-PIN-1, `cardShellTypes.ts`' precedent). Whose cards they are (`variant`) and a module's part (`prepCards`) stay there, each with its one import.
 */
export interface CardListRows {
  cards: Card[]
  /** Whether his cards may be moved in this list (FEED-MOVE-1): not while a filter is on — two rows on screen may hide others between them. */
  moves: DayMoves
  /** The day's tacked cards in tack order (DAY-PIN-1), drawn above the list — every one, whatever the filter leaves of `cards`. */
  tacked: readonly Card[]
  /** Every card's images, keyed by card id — one query for the whole day, not one per card. */
  images: Record<string, CardImage[]>
  balances: Record<string, number>
  currency: string
  /**
   * Passed through untouched to every View. Deliberately the whole list rather than the row for
   * this card's symbol: resolving it here would mean reading `card.symbol`, a column only two of
   * the five kinds carry, in the one file that must never know which kinds are which.
   */
  instruments: readonly Instrument[]
  /**
   * The ids of cards a new card may be recorded from right now — the open plans, which the server
   * derives from `linkedFrom` (D-107). Membership is the whole test: this file still reads no kind,
   * and a plan that already has its trade is simply not in the set, so it offers no second one.
   * Empty while the list is loading or the balance is unknown, so the button never appears early.
   */
  recordable: ReadonlySet<string>
  /**
   * Which cards are folded — **held by `MonthPage` since day 17 §4**, because the controls that change it now sit
   * in the sticky header, above this list. Still this view's state and still never stored (14c, D-209).
   */
  folds: CardFolds
  onEdit: (card: Card) => void
  onDelete: (card: Card) => void
  onRecord: (card: Card) => void
  /** The day's closures (23B-5), and what to re-read after a withdrawal or a reopen — the same as after any write. */
  closures: readonly PlanClosure[]
  onClosureChange: () => void
  /**
   * Cards the day's filter would hide, drawn only because he changed them in this view (FIELD-1D, plan dialog Q3) — faint,
   * and saying why, until the day or the filter changes. The filter decides; this list only draws what it was handed.
   */
  kept?: ReadonlySet<string> | undefined
  /** Said on a kept card's row. */
  keptHint?: string | undefined
  /** How many saves changed each card after its creation (FIELD-1E) — a card with none draws no history. */
  revisionCounts?: Readonly<Record<string, number>> | undefined
  /** What each saved answer's card offers «ساخت #plan» (PLAN-3, D-839), keyed by card id. */
  planOffers?: Readonly<Record<string, CardPlanOffer>> | undefined
  /** The day's plans' rules that fired (SIG-A engine, D-860) — one calm line each on the plan's card. */
  planConditions?: readonly PlanConditionEvent[] | undefined
  /** What each #live was born from (LIVE-1) — its event's lines on its card; data decides, no kind named. */
  liveEvents?: Readonly<Record<string, LiveEvent>> | undefined
}
