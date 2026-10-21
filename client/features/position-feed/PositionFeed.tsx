import { useState } from 'react'

import { definitionFor } from '../../../shared/instrument-definition.ts'
import { feedLines, positionFeed } from '../../../shared/position-feed/feed.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import type { DayView } from '../journal/api.ts'
import { useBalanceVeil } from '../day-rules/dayRules.ts'
import { SideBox } from '../side-column/SideBox.tsx'
import { useDayGuard } from '../live-guard/dayGuard.tsx'
import { readFeedOpen, writeFeedOpen } from './feedOpen.ts'
import { FeedLine } from './FeedLine.tsx'
import { FEED_WORDS } from './locale/index.ts'
import styles from './PositionFeed.module.css'
import { useGoToCard } from './useGoToCard.ts'

/**
 * **Today's MetaTrader position events, beside the day** (FIELD-1G, D-624…D-626) — fills, partial closes, closes and
 * every stop and target move, newest first, from what the day view already read. In the side column beside the day
 * (`SideColumn`, under the sessions box since FIELD-3), drawn only while the window leaves `--feed-room` there; folded
 * to a rail by a press, remembered per browser.
 *
 * **It asks for nothing.** The day read holds the cards and the stored moves; the guard's status — the day's one read
 * (`DayGuardScope`) — says whether anything is watching, and its `moves_at` and `recorded_at` re-read the day when the
 * guard keeps something (D-623). With the guard not watching this account, the box shows what the day knows and says
 * it will not update. On any day but today it says «فقط امروز» and nothing else.
 */
export function PositionFeed({ accountId, day, today, view, instruments, folds, filter }: {
  accountId: string
  day: string
  today: string
  view: DayView | null
  instruments: readonly Instrument[]
  folds: CardFolds
  filter: DayFilter
}) {
  const words = useWords(FEED_WORDS)
  const [open, setOpen] = useState(() => readFeedOpen(() => window.localStorage))
  const [older, setOlder] = useState(false)
  const guard = useDayGuard()
  const goTo = useGoToCard(folds, filter)

  const isToday = day === today
  const veiled = useBalanceVeil(accountId).veiled(day) // G8 (D-667): today's nets, while the balance is hidden
  const events = isToday && view !== null && view.day === day
    ? positionFeed({ cards: view.cards, levelMoves: view.level_moves ?? {}, priceScaleOf: (symbol) => (symbol === null ? null : definitionFor(instruments, symbol)?.price_scale ?? null) })
    : []
  const status = guard?.alerts.data?.guard
  // Said once the status is here: before the first answer nothing is known to be off.
  const unwatched = status !== undefined && !(status.state === 'watching' && status.account_id === accountId)
  const { shown, older: folded } = feedLines(events)
  const toggle = (next: boolean): void => {
    writeFeedOpen(() => window.localStorage, next)
    setOpen(next)
  }

  return (
    <SideBox
      marker="data-position-feed"
      title={words.title}
      closeLabel={words.close}
      railLabel={words.open(events.length)}
      railIcon={
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 6h16M4 12h16M4 18h10" />
        </svg>
      }
      railCount={<bdi dir="ltr" data-feed-count>{events.length}</bdi>}
      open={open}
      onToggle={toggle}
    >
      {!isToday ? (
        <p className={styles.muted} data-feed-note="only-today">{words.onlyToday}</p>
      ) : (
        <>
          {unwatched && <p className={styles.muted} data-feed-note="guard-off">{words.guardOff}</p>}
          {events.length === 0 && <p className={styles.muted} data-feed-note="empty">{words.empty}</p>}
          <ol className={styles.list}>
            {[...shown, ...(older ? folded : [])].map((event) => <FeedLine key={event.key} event={event} onGo={goTo} veiled={veiled} />)}
          </ol>
          {folded.length > 0 && (
            <button type="button" className={styles.older} aria-expanded={older} onClick={() => { setOlder(!older) }} data-feed-older>
              {older ? words.fewer : words.older(folded.length)}
            </button>
          )}
        </>
      )}
    </SideBox>
  )
}
