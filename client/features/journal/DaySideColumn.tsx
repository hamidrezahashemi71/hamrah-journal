import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { AiBox } from '../ai-chat/AiBox.tsx'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { PositionFeed } from '../position-feed/PositionFeed.tsx'
import { SessionsBox } from '../sessions/SessionsBox.tsx'
import { SideColumn } from '../side-column/SideColumn.tsx'
import { WaitBox } from '../wait/WaitBox.tsx'
import type { DayView } from './api.ts'

/**
 * **The day's side column and its boxes, in order** (D-636) — beside the day, when the window leaves room: the sessions
 * now (FIELD-3), the waiting list (WAIT-1), «گفت‌وگو» on today's tab only (AI-1A), today's position events (FIELD-1G,
 * D-624). Moved out of `DayPanel.tsx` whole when the fourth box took that file past its ceiling.
 */
export function DaySideColumn({ accountId, day, today, view, instruments, folds, filter, onPlan, onSaved }: {
  accountId: string
  day: string
  today: string
  view: DayView | null
  instruments: readonly Instrument[]
  folds: CardFolds
  filter: DayFilter
  onPlan?: ((seed: CardSeed) => void) | undefined
  /** A card was written from the column: the day re-reads. */
  onSaved: () => void
}) {
  return (
    <SideColumn>
      <SessionsBox /><WaitBox accountId={accountId} live={day === today} />
      {day === today && <AiBox key={`${accountId}/${day}`} accountId={accountId} day={day} instruments={instruments} onPlan={onPlan} onSaved={onSaved} />}
      <PositionFeed accountId={accountId} day={day} today={today} view={view} instruments={instruments} folds={folds} filter={filter} />
    </SideColumn>
  )
}
