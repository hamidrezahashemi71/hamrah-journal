import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import { PositionFeed } from '../position-feed/PositionFeed.tsx'
import { SessionsBox } from '../sessions/SessionsBox.tsx'
import { SideColumn } from '../side-column/SideColumn.tsx'
import { useSignals } from '../signals/api.ts'
import { SignalsBox } from '../signals/SignalsBox.tsx'
import { LikedTipsBox } from '../tips/LikedTips.tsx'
import { useTips } from '../tips/TipsProvider.tsx'
import { WaitBox } from '../wait/WaitBox.tsx'
import type { DayView } from './api.ts'

/**
 * **The day's side column and its boxes, in order** (D-636) — beside the day, when the window leaves room: the sessions
 * now (FIELD-3), the waiting list (WAIT-1), today's position events (FIELD-1G, D-624), and today's shadow signals (SIG-A,
 * D-856 — today only, as its title says), and today's useful tips (MENTOR-1B, SMB7 item 3). Moved out of `DayPanel.tsx` whole when a fourth box took that file past its
 * ceiling; «گفت‌وگو» left it for its own floating button (UX-7 item 5, D-850).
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
  // Read here, outside the column, so a drawn column asks for nothing a narrow window does not (SIG-A, D-857).
  const signals = useSignals(accountId, day, day === today)
  const tips = useTips() // today's look, held by the app (MENTOR-1B) — the column reads nothing of its own
  return (
    <SideColumn>
      <SessionsBox /><WaitBox accountId={accountId} live={day === today} />
      <PositionFeed accountId={accountId} day={day} today={today} view={view} instruments={instruments} folds={folds} filter={filter} />
      {day === today && <SignalsBox view={signals.data} />}
      {day === today && tips !== null && tips.day !== null && <LikedTipsBox tips={tips.tips} />}
    </SideColumn>
  )
}
