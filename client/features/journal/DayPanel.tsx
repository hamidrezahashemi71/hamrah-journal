import type { ComponentPropsWithRef, ReactNode, Ref } from 'react'

import type { ClockChange } from '../../../shared/clock-history.ts'
import type { DayLimitCheck } from '../../../shared/day-limit.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Resource } from '../../app/useResource.ts'
import { Button } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { FilterControl } from '../card-filter/FilterControl.tsx'
import { FILTER_WORDS } from '../card-filter/locale/index.ts'
import { useCardFilter } from '../card-filter/useCardFilter.ts'
import { CardList } from '../cards/CardList.tsx'
import { DayTagsContext } from '../tags/dayTags.ts'
import { PasteCardButton } from '../cards/copy/PasteCardButton.tsx'
import { DeleteDayCards } from '../cards/deletion/DeleteDayCards.tsx'
import { DeletedCards } from '../cards/deletion/DeletedCards.tsx'
import type { CardDeletion } from '../cards/deletion/useCardDeletion.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import { ClockNotice } from '../clock-notice/ClockNotice.tsx'
import { CarryOver } from '../day-review/CarryOver.tsx'
import { DayReview } from '../day-review/DayReview.tsx'
import type { DayView, MonthView } from './api.ts'
import { DayCaption } from './DayCaption.tsx'
import { DayControls } from './DayControls.tsx'
import { DayLimitNote } from './DayLimitNote.tsx'
import { PlanFromCardContext } from '../live-trade/planFromCard.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { useDaySwipe } from './useDaySwipe.ts'
import { PriceAlerts, PriceAlertsReserved } from '../price-alerts/PriceAlerts.tsx'
import { ChatLauncher } from '../ai-chat/ChatLauncher.tsx'
import { DaySideColumn } from './DaySideColumn.tsx'
import { DayTally } from './DayTally.tsx'
import type { NewsDay } from '../../../shared/news/news-days.ts'
import { newsLines } from '../news-day/newsDay.ts'
import { JOURNAL_WORDS } from './locale/index.ts'
import { monthLabel } from './month.ts'
import styles from './MonthPage.module.css'
import { PlanExecutorScope } from '../plan-executor/PlanExecutorContext.tsx'
import { GoToCardScope } from '../settled-link/SettledTradeLine.tsx'
import { StalePlans } from '../plan-sweep/StalePlans.tsx'
import { useCardVariant } from '../sim/player/twin.ts'
import { TipsAtTop } from '../tips/TipCard.tsx'
import { RoutineReserved, RoutineRow } from '../routine/RoutineRow.tsx'

/**
 * **The selected day's tab panel** — everything inside the panel `DayTabs` labels.
 *
 * Lifted out of `MonthPage` on day 18, which had reached the ~250-line ratchet exactly
 * (`shared/file-length.test.ts`, D-141) and so could not gain a line. This is the seam because it is
 * also where the day sync's preview opens: the day's own content, with the month's navigation left behind.
 *
 * **The render order inside is unchanged, deliberately.** Two of the blocks below are about the
 * *month* rather than the day — the month read's error, and the count shown when no day is selected —
 * and they sit between the day's heading and the day's cards. Moving either while extracting would
 * change the DOM for no reason, and the e2e specs read this panel by position in several places.
 *
 * ## Why it spreads the props it does not name, and why that is not tidiness
 *
 * `DayTabs` renders this through Radix's `Tabs.Content asChild`, which merges the panel's `role`,
 * `aria-label`, `id`, `tabIndex` and `data-state` onto **the single child element**. While this markup
 * was inline in `MonthPage` that child was the `<div>` itself and the merge landed. A function
 * component receives them as props instead, and a component that does not spread them drops them
 * silently: the day's panel keeps its appearance and loses its role and its accessible name.
 *
 * That is exactly what happened on the first cut of this extraction — **18 e2e tests red**, including
 * `day-tabs.spec.ts`'s *"the selected day controls a panel labelled by its tab"* and every spec that
 * finds anything inside the panel by role. The extraction looked inert and was not. So the rest prop
 * is load-bearing, and `ref` with it: Radix's `Slot` forwards one.
 */
interface DayPanelProps extends ComponentPropsWithRef<'div'> {
  /** One day back or forward, from a swipe (WRAP-1 item 7). Absent with no day selected. */
  onStepDay?: ((step: 1 | -1) => void) | undefined
  /** The selected day's news (WRAP-2): a 2 px amber top edge and «خبر» beside the date on a news day. */
  news?: NewsDay | undefined
  accountId: string
  month: string
  /** The selected day, or null when the month is shown without one. */
  day: string | null
  today: string
  /** Cards written in this month, for the line shown when no day is selected. */
  total: number
  view: Resource<MonthView>
  dayView: Resource<DayView | null>
  dayLimit: DayLimitCheck | null
  folds: CardFolds
  /** Where `N` sends focus — the one picker on the page. */
  pickerRef: Ref<HTMLDivElement>
  /** The month header's measured height, so the day's controls stick beneath it (D-247). */
  stickyOffset: number
  currency: string
  instruments: readonly Instrument[]
  /** The plans a trade can be recorded from right now. */
  recordable: ReadonlySet<string>
  deletion: CardDeletion
  onPick: (kind: CardKindId) => void
  onEdit: (card: Card) => void
  onRecord: (source: Card) => void
  /** Re-read after a plan is withdrawn or reopened (23B-5), the guard wrote a card by itself (5L-B), or a card was pasted (UX-4) — the page's `reloadAfterWrite`. */
  onClosureChange: () => void
  /** The day sync's control, handed to the day's bar (23A-2; the only one since SYNC-1). Absent when there is no day. */
  sync?: ReactNode
  /**
   * The broker's clock moved — said once (23B-4), first in the panel, day or no day. It was under the balance until
   * BUG-2 (D-569): a row there only while it is up moved the calendar under the header.
   */
  clockChanges: Resource<readonly ClockChange[]>
  /** «پلن» beside an open #trade's next add (FIELD-1B): the calculator's own path into a seeded #plan. Absent while none can be made. */
  onPlan?: ((seed: CardSeed) => void) | undefined
}

export function DayPanel({
  accountId,
  month,
  day,
  today,
  total,
  view,
  dayView,
  dayLimit,
  folds,
  pickerRef,
  stickyOffset,
  currency,
  instruments,
  recordable,
  deletion,
  onPick,
  onEdit,
  onRecord,
  onClosureChange,
  sync,
  clockChanges,
  onStepDay,
  news,
  onPlan,
  ...panel
}: DayPanelProps) {
  const words = useWords(JOURNAL_WORDS)
  const common = useWords(COMMON_WORDS)
  // A sideways swipe moves one day (WRAP-1 item 7) — the same navigation as ← / →.
  const swipe = useDaySwipe(onStepDay)
  // The day's filter (FIELD-1D, D-598): the account's, across days — a view aid; what is not drawn is still the day's.
  const filter = useCardFilter(accountId, day, dayView.data)
  const variant = useCardVariant(accountId) // the simulator's player's twin draws as the player's (SIM-4)
  const filterWords = useWords(FILTER_WORDS)

  return (
    // A news day's one mark on the view itself: its top edge (WRAP-2 item 2b) — nothing else recoloured.
    <div className={styles.body} {...panel} {...swipe} data-news-day={newsLines(news).length > 0 ? '' : undefined}>
      {/* The day's one read of the guard is `MonthPage`'s since UX-6A (D-809): its strip went up into «وضعیت روز». */}
      <PlanFromCardContext.Provider value={onPlan}>
      {day !== null && <DaySideColumn accountId={accountId} day={day} today={today} view={dayView.data} instruments={instruments} folds={folds} filter={filter} />}
      {/* «گفت‌وگو», today's tab only: a floating button and its panel, at every width (UX-7 item 5, D-850). */}
      {day !== null && day === today && <ChatLauncher accountId={accountId} day={day} instruments={instruments} onPlan={onPlan} />}
      <ClockNotice changes={clockChanges} accountId={accountId} />
      {day !== null && (
        <DayControls
          folds={folds} pickerRef={pickerRef} disabled={dayView.loading} stickyOffset={stickyOffset} onPick={onPick} sync={sync}
          // Keyed by the place, so what one day's paste said is not still showing on the next (UX-4).
          paste={<PasteCardButton key={`${accountId}/${day}`} accountId={accountId} day={day} onPasted={onClosureChange} />}
          filter={<FilterControl filter={filter} tags={dayView.data?.tag_list ?? []} />}
          deleteAll={
            dayView.data !== null && (
              <DeleteDayCards accountId={accountId} day={day} cards={dayView.data.cards} deletion={deletion} />
            )
          }
        />
      )}
      {day !== null && <DayCaption day={day} news={news} watch={dayView.data?.watch} />}{/* the date, and WATCH-1's line under it */}
      {day !== null && <DayLimitNote check={dayLimit} day={day} today={today} />}
      {/* «یک کار برای فردا» from the review before, once (DAY-REVIEW-1) — keyed by the place, like the paste above. */}
      {day !== null && <CarryOver key={`carry-over/${accountId}/${day}`} accountId={accountId} day={day} />}
      {day !== null && (day === today ? <RoutineRow key={`routine/${accountId}/${day}`} accountId={accountId} day={day} currency={currency} news={news} prep={dayView.data?.prep} cards={dayView.data?.cards} instruments={instruments} onPlan={onPlan} /> : <RoutineReserved />)}{/* «آیین پیش‌بازار» (SMB7-C): offered, never opened by itself; its place kept on another day (D-638) */}
      {day !== null && day === today && <TipsAtTop />}{/* the mentor's tips of the day's moments (MENTOR-1B) */}
      {day !== null && <StalePlans accountId={accountId} onDecided={onClosureChange} />}{/* yesterday's open plans (PLAN-SWEEP) */}
      {/* «هشدار قیمت» (5L-D): today's tab only — an alert is about the price from now on; another day keeps its row's place (D-638). */}
      {day !== null && (day === today ? <PriceAlerts key={`price-alerts/${accountId}`} accountId={accountId} instruments={instruments} /> : <PriceAlertsReserved />)}
      {day !== null && dayView.data !== null && <DayTally cards={dayView.data.cards} />}
      {view.error !== null && (
        <p className={styles.error} role="alert">
          {view.error}{' '}
          <Button variant="ghost" size="sm" onClick={view.reload}>
            {common.tryAgain}
          </Button>
        </p>
      )}

      {day === null && !view.loading && (
        <p className={styles.muted}>
          {total === 0 ? words.page.emptyMonth(monthLabel(month)) : words.page.monthCount(total)}
        </p>
      )}

      {day !== null && dayView.error !== null && (
        <p className={styles.error} role="alert">
          {dayView.error}{' '}
          <Button variant="ghost" size="sm" onClick={dayView.reload}>
            {common.tryAgain}
          </Button>
        </p>
      )}

      {day !== null && dayView.loading && <p className={styles.muted}>{common.loading}</p>}

      {day !== null && dayView.data !== null && dayView.data.cards.length > 0 && (
        <DayTagsContext.Provider value={{ list: dayView.data.tag_list ?? [], byCard: dayView.data.tags ?? {}, changed: onClosureChange }}><PlanExecutorScope accountId={accountId} currency={currency} orders={dayView.data.executor_orders} sweeps={dayView.data.plan_sweeps} changed={onClosureChange}><GoToCardScope folds={folds} filter={filter}>
        <CardList
          cards={filter.day === null ? dayView.data.cards : filter.day.shown.map((one) => one.card)}
          kept={new Set(filter.day?.shown.filter((one) => one.kept).map((one) => one.card.id))}
          keptHint={filterWords.kept}
          revisionCounts={dayView.data.revision_counts}
          images={dayView.data.images}
          balances={dayView.data.balances}
          currency={currency}
          instruments={instruments}
          recordable={recordable}
          folds={folds}
          onEdit={onEdit}
          onDelete={deletion.ask}
          onRecord={onRecord}
          closures={dayView.data.closures}
          onClosureChange={onClosureChange}
          planOffers={dayView.data.plan_offers} prepCards={dayView.data.prep}
          planConditions={dayView.data.plan_conditions}
          liveEvents={dayView.data.live_events}
          variant={variant}
        />
        </GoToCardScope></PlanExecutorScope></DayTagsContext.Provider>
      )}

      {/* An empty state says what to do next (UX rule 8) — and the ways to do it are already on
          screen below, so it says it in one line rather than repeating them. */}
      {day !== null && dayView.data !== null && dayView.data.cards.length === 0 && <p className={styles.muted}>{words.page.emptyDay}</p>}
      {/* The day's #review (DAY-REVIEW-1): after the cards and outside their list — it is not one of them. Asked again
          whenever a card of the day changes, which is how «تغییر بعد از مرور» appears after an edit. */}
      {day !== null && dayView.data !== null && (
        <DayReview key={`review/${accountId}/${day}`} accountId={accountId} day={day} today={today} currency={currency} cardsStamp={dayView.data.cards.map((card) => card.updated_at).join('|')} onCardsChanged={dayView.reload} />
      )}
      {day !== null && (
        <DeletedCards key={day} accountId={accountId} day={day} version={deletion.version} currency={currency} instruments={instruments} onRestored={deletion.restored} onDestroyed={deletion.destroyed} />
      )}

      </PlanFromCardContext.Provider>
    </div>
  )
}
