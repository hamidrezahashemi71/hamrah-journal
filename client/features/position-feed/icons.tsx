import type { ReactNode } from 'react'

import type { FeedEvent } from '../../../shared/position-feed/feed.ts'

/**
 * **One small drawing per kind of line** (FIELD-1G, D-626) — 12 px line drawings in `currentColor`, as the moods' and
 * the bell (D-441, D-615): the app has no icon set. The line's tone colours them; the drawing says which kind it is.
 */
type IconOf = 'fill' | 'partial' | 'close' | 'SL' | 'TP'

const PATHS: Readonly<Record<IconOf, ReactNode>> = {
  // An arrow into a bar: a position opened.
  fill: <><path d="M4 12h12" /><path d="M12 8l4 4-4 4" /><path d="M20 5v14" /></>,
  // A circle half filled: part of it closed.
  partial: <><circle cx="12" cy="12" r="8" /><path d="M12 4v16" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" /></>,
  // A square: closed.
  close: <rect x="6" y="6" width="12" height="12" rx="1" />,
  // A level with a tick below it: the stop.
  SL: <><path d="M4 9h16" /><path d="M12 13v6" /><path d="M9 16l3 3 3-3" /></>,
  // A flag: the target.
  TP: <><path d="M6 21V4" /><path d="M6 4h11l-2 4 2 4H6" /></>,
}

const iconOf = (event: FeedEvent): IconOf => (event.type === 'level' ? event.level : event.type === 'exit' ? 'partial' : event.type)

export function FeedIcon({ event }: { event: FeedEvent }) {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-feed-icon={iconOf(event)}>
      {PATHS[iconOf(event)]}
    </svg>
  )
}
