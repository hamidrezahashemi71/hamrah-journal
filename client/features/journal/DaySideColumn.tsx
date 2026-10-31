import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import { PositionFeed } from '../position-feed/PositionFeed.tsx'
import { SessionsBox } from '../sessions/SessionsBox.tsx'
import { SideColumn } from '../side-column/SideColumn.tsx'
import { WaitBox } from '../wait/WaitBox.tsx'
import type { DayView } from './api.ts'

/**
 * **The day's side column and its boxes, in order** (D-636) — beside the day, when the window leaves room: the sessions
 * now (FIELD-3), the waiting list (WAIT-1), today's position events (FIELD-1G, D-624). Moved out of `DayPanel.tsx` whole
 * when a fourth box took that file past its ceiling; «گفت‌وگو» left it for its own floating button (UX-7 item 5, D-850).
 */
export function DaySideColumn({ accountId, day, today, view, instruments, folds, filter }: {
  accountId: string
  day: string
  today: string
  view: DayView | null
  instruments: readonly Instrument[]
  folds: CardFolds
  filter: DayFilter
}) {
  return (
    <SideColumn>
      <SessionsBox /><WaitBox accountId={accountId} live={day === today} />
      <PositionFeed accountId={accountId} day={day} today={today} view={view} instruments={instruments} folds={folds} filter={filter} />
    </SideColumn>
  )
}
