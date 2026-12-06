import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { isPlayedClock } from '../../app/clockKind.ts'
import type { Resource } from '../../app/useResource.ts'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import type { ClockNoticeAnswer } from '../clock-notice/index.ts'
import { DayClockColumn } from '../day-clock/index.ts'
import { DayResultsBox, dayResultsPlace, openPositionsOf } from '../day-results/index.ts'
import { useDayRules } from '../day-rules/index.ts'
import { GuardBox, GuardWord, todaysStatus, useDayGuard } from '../live-guard/index.ts'
import { MistakesBox } from '../mistakes-box/MistakesBox.tsx'
import { MtReadBox } from '../mt-read/index.ts'
import { useGoToCard } from '../position-feed/index.ts'
import { PositionFeed } from '../position-feed/PositionFeed.tsx'
import { SessionsBox } from '../sessions/SessionsBox.tsx'
import { SideColumn, StartColumn } from '../side-column/index.ts'
import { SignalsBox, useSignals } from '../signals/index.ts'
import { LikedTipsBox } from '../tips/LikedTips.tsx'
import { useTips } from '../tips/TipsProvider.tsx'
import { WaitBox } from '../wait/WaitBox.tsx'
import type { DayView } from './api.ts'

/**
 * **The day's side column and its boxes, in order** (D-636) — beside the day, when the window leaves room: first the
 * day's trades that carry one of Holden's seven mistakes (SMB7-A, R4, D-928 — only when one does) with today's useful
 * tips directly under it (MENTOR-1B, SMB7 item 3, as ruled); then the sessions now (FIELD-3), the guard's now — today only
 * (GUARD-BOX-1, D-1141: under «سشن‌ها», ruled 2026-11-23 15:33) — the waiting list (WAIT-1),
 * in the position events' slot either today's events (FIELD-1G, D-624 — while today is live) or «کارنامهٔ روز», the day's own
 * results (DAY-STATS-1, D-1158 — a past day, or today once ended and flat: `dayResultsPlace`), and the day's shadow signals
 * (SIG-A, D-856; on every day since SIG-HIST-1, D-1075 — folded on a past day).
 * On the other side of the day, the start column, on every day: the day's clock at its top (CLOCK-1, D-1168), then
 * «آخرین خواندن از متاتریدر» directly under it — today only, nothing while the guard is off (GUARD-BOX-1 C5, D-1143).
 * Moved out of `DayPanel.tsx` whole when a fourth box took that file past its ceiling; «گفت‌وگو» left it for its own
 * floating button (UX-7 item 5, D-850).
 */
export function DaySideColumn({ accountId, day, today, currency, view, instruments, folds, filter, clockNotice }: {
  accountId: string
  day: string
  today: string
  currency: string
  view: DayView | null
  instruments: readonly Instrument[]
  folds: CardFolds
  filter: DayFilter
  /** The day view's clock-notice read (`useMonthData`) — its answer carries the broker's clock now (CLOCK-1 C1). */
  clockNotice: Resource<ClockNoticeAnswer>
}) {
  // Read here, outside the column, so a drawn column asks for nothing a narrow window does not (SIG-A, D-857).
  const signals = useSignals(accountId, day, true) // every day (SIG-HIST-1, D-1075): the day's list, folded on a past day
  const tips = useTips() // today's look, held by the app (MENTOR-1B) — the column reads nothing of its own
  const goTo = useGoToCard(folds, filter)
  const rules = useDayRules(accountId)
  const openPositions = openPositionsOf(todaysStatus(useDayGuard()), accountId)
  const place = dayResultsPlace({ day, localToday: today, rules, openPositions, playedClock: isPlayedClock() })
  return (
    <>
    <StartColumn>
      <DayClockColumn accountId={accountId} notice={clockNotice} lastRead={day === today ? <MtReadBox quiet={<GuardWord accountId={accountId} />} onGo={goTo} /> : null} />
    </StartColumn>
    <SideColumn>
      {view !== null && <MistakesBox cards={view.cards} folds={folds} filter={filter} />}
      {day === today && tips !== null && tips.day !== null && <LikedTipsBox tips={tips.tips} />}
      <SessionsBox />
      {day === today && <GuardBox accountId={accountId} today={today} currency={currency} />}
      <WaitBox accountId={accountId} live={day === today} />
      {place === 'feed' && <PositionFeed accountId={accountId} day={day} view={view} instruments={instruments} folds={folds} filter={filter} />}
      {(place === 'past' || place === 'ended') && <DayResultsBox key={`${accountId}:${day}`} accountId={accountId} day={day} onGo={goTo} />}
      <SignalsBox key={day} view={signals.data} accountId={accountId} instruments={instruments} today={day === today} />
    </SideColumn>
    </>
  )
}

