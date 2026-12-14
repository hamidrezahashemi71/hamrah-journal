import { useCallback } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { dayLandingOf } from '../../app/useLanding.ts'
import { useRoute } from '../../app/useRoute.ts'
import { FILTER_WORDS } from '../card-filter/locale/index.ts'
import type { useCardFilter } from '../card-filter/useCardFilter.ts'
import { CardList } from '../cards/CardList.tsx'
import type { CardDeletion } from '../cards/deletion/useCardDeletion.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import { tackedOf } from '../day-tack/index.ts'
import { DayPausesScope } from '../day-pause/index.ts'
import { PlanExecutorScope } from '../plan-executor/PlanExecutorContext.tsx'
import { GoToCardScope } from '../settled-link/SettledTradeLine.tsx'
import { useCardVariant } from '../sim/player/twin.ts'
import { DayTagsContext } from '../tags/dayTags.ts'
import { readDay, type DayView } from './api.ts'

/**
 * **The day's cards, inside the three scopes they read** — lifted out of `DayPanel` by UX-10B (D-1018), which had reached
 * the ~250-line ratchet. The DOM is unchanged: the scopes draw nothing of their own.
 */
export function DayCards({ accountId, view, filter, folds, currency, instruments, recordable, deletion, onEdit, onRecord, onClosureChange }: {
  accountId: string
  view: DayView
  filter: ReturnType<typeof useCardFilter>
  folds: CardFolds
  currency: string
  instruments: readonly Instrument[]
  recordable: ReadonlySet<string>
  deletion: CardDeletion
  onEdit: (card: Card) => void
  onRecord: (source: Card) => void
  onClosureChange: () => void
}) {
  const variant = useCardVariant(accountId) // the simulator's player's twin draws as the player's (SIM-4)
  const filterWords = useWords(FILTER_WORDS)
  // The one read the day's orders are watched by (ORDER-END-1): the day's own, whatever the density and however many are open.
  const readOrders = useCallback((signal: AbortSignal) => readDay(accountId, view.day, signal).then((read) => read.executor_orders ?? []), [accountId, view.day])
  // A search's row lands on a card of this day (SEARCH-1 commit 4, D-1178): the address names it; the scope goes to it once.
  const landing = dayLandingOf(useRoute(), view.day)
  return (
    <DayTagsContext.Provider value={{ list: view.tag_list ?? [], byCard: view.tags ?? {}, changed: onClosureChange }}><PlanExecutorScope accountId={accountId} currency={currency} orders={view.executor_orders} sweeps={view.plan_sweeps} holds={view.hand_holds} readOrders={readOrders} changed={onClosureChange} plans={view.cards}><GoToCardScope folds={folds} filter={filter} landing={landing === null ? null : { ...landing, cards: view.cards }}><DayPausesScope accountId={accountId} day={view.day}>
      <CardList
        cards={filter.day === null ? view.cards : filter.day.shown.map((one) => one.card)}
        moves={filter.on ? 'filtered' : 'offered'}
        tacked={tackedOf(view.cards)} // whatever the filter leaves of them (DAY-PIN-1)
        kept={new Set(filter.day?.shown.filter((one) => one.kept).map((one) => one.card.id))}
        keptHint={filterWords.kept}
        revisionCounts={view.revision_counts}
        images={view.images}
        balances={view.balances}
        currency={currency}
        instruments={instruments}
        recordable={recordable}
        folds={folds}
        onEdit={onEdit}
        onDelete={deletion.ask}
        onRecord={onRecord}
        closures={view.closures}
        onClosureChange={onClosureChange}
        planOffers={view.plan_offers} prepCards={view.prep}
        planConditions={view.plan_conditions}
        liveEvents={view.live_events}
        variant={variant}
      />
    </DayPausesScope></GoToCardScope></PlanExecutorScope></DayTagsContext.Provider>
  )
}
