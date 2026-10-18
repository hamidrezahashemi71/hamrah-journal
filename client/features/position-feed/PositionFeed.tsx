import { useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'

import { definitionFor } from '../../../shared/instrument-definition.ts'
import { feedLines, positionFeed } from '../../../shared/position-feed/feed.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import type { DayView } from '../journal/api.ts'
import { useDayGuard } from '../live-guard/dayGuard.tsx'
import { readFeedOpen, writeFeedOpen } from './feedOpen.ts'
import { FeedLine } from './FeedLine.tsx'
import { FEED_WORDS } from './locale/index.ts'
import styles from './PositionFeed.module.css'
import { useFeedFits } from './useFeedFits.ts'
import { useGoToCard } from './useGoToCard.ts'

/**
 * **Today's MetaTrader position events, beside the day** (FIELD-1G, D-624…D-626) — fills, partial closes, closes and
 * every stop and target move, newest first, from what the day view already read. Fixed beside the column on its
 * inline-end side, drawn only while the window leaves `--feed-room` there; folded to a rail by a press, remembered per
 * browser.
 *
 * **It asks for nothing.** The day read holds the cards and the stored moves; the guard's status — the day's one read
 * (`DayGuardScope`) — says whether anything is watching, and its `moves_at` and `recorded_at` re-read the day when the
 * guard keeps something (D-623). With the guard not watching this account, the box shows what the day knows and says
 * it will not update. On any day but today it says «فقط امروز» and nothing else.
 *
 * In a portal on `body`, so `position: fixed` holds to the window whatever an ancestor of the day panel draws with.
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
  const { fits, room } = useFeedFits()
  const [open, setOpen] = useState(() => readFeedOpen(() => window.localStorage))
  const [older, setOlder] = useState(false)
  const guard = useDayGuard()
  const goTo = useGoToCard(folds, filter)
  if (!fits || room === null) return null

  const isToday = day === today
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

  return createPortal(
    <aside className={styles.box} style={{ '--feed-free': `${String(room)}px` } as CSSProperties} aria-label={words.title} data-position-feed={open ? 'open' : 'folded'}>
      {open ? (
        <>
          <h2 className={styles.head}>
            <span>{words.title}</span>
            <button type="button" className={styles.fold} aria-expanded="true" aria-label={words.close} title={words.close} onClick={() => { toggle(false) }}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          </h2>
          {!isToday ? (
            <p className={styles.muted} data-feed-note="only-today">{words.onlyToday}</p>
          ) : (
            <>
              {unwatched && <p className={styles.muted} data-feed-note="guard-off">{words.guardOff}</p>}
              {events.length === 0 && <p className={styles.muted} data-feed-note="empty">{words.empty}</p>}
              <ol className={styles.list}>
                {[...shown, ...(older ? folded : [])].map((event) => <FeedLine key={event.key} event={event} onGo={goTo} />)}
              </ol>
              {folded.length > 0 && (
                <button type="button" className={styles.older} aria-expanded={older} onClick={() => { setOlder(!older) }} data-feed-older>
                  {older ? words.fewer : words.older(folded.length)}
                </button>
              )}
            </>
          )}
        </>
      ) : (
        <button type="button" className={styles.rail} aria-expanded="false" aria-label={words.open(events.length)} title={words.open(events.length)} onClick={() => { toggle(true) }}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h10" />
          </svg>
          <bdi dir="ltr" data-feed-count>{events.length}</bdi>
        </button>
      )}
    </aside>,
    document.body,
  )
}
