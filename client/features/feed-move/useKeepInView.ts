import { useEffect, useRef } from 'react'

import { placeOf, type FeedCard } from '../../../shared/feed-move/order.ts'
import type { FeedPlace } from '../../../shared/schemas/feed-place.ts'

/**
 * **The keyboard stays on the card he moved, and the card in sight** (FEED-MOVE-1, D-1185). The focus needs nothing here: the
 * menu gives it back to the card's «…» as it closes, and React puts it back on a row it moves. It puts the page's scroll back
 * too — so one row down past a tall card would leave him on a card below the window. Once, by the read that draws the card
 * where the move left it, its «…» is brought to the middle — only if it is not to be seen (outside the window, or under the
 * sticky header), and only while the focus is on it: whatever he has gone to meanwhile is not scrolled away.
 */
export function useKeepInView(day: readonly FeedCard[]): (cardId: string, place: FeedPlace | null) => void {
  const due = useRef<{ readonly cardId: string; readonly place: FeedPlace | null } | null>(null)
  useEffect(() => {
    if (due.current === null) return
    const { cardId, place } = due.current
    const card = day.find((one) => one.id === cardId)
    const now = card === undefined ? null : placeOf(card)
    if (card !== undefined && (now?.at !== place?.at || now?.index !== place?.index)) return // an older read: the move's own is still to come
    due.current = null
    const menu = document.querySelector(`li[data-card-id="${CSS.escape(cardId)}"] [data-card-menu]`)
    if (menu === null || document.activeElement !== menu) return
    const { left, top, width, height } = menu.getBoundingClientRect()
    const seen = document.elementFromPoint(left + width / 2, top + height / 2)
    if (seen === null || !menu.contains(seen)) menu.scrollIntoView({ block: 'center' })
  }, [day])
  return (cardId, place) => { due.current = { cardId, place } }
}
