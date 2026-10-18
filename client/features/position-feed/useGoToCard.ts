import { useEffect, useState } from 'react'

import { EMPTY_FILTER } from '../card-filter/filter.ts'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'

/** How long the flash may stay when no animation ends it — reduced motion draws a still ring. */
const FLASH_MS = 1200

/**
 * **A feed line's press: to its card, unfolded, flashed once** (FIELD-1G, D-626). A card the day's filter hides is
 * reached too: the press clears the filter first (owner's answer 6 — one press, no dead line). The scroll waits for the
 * render that draws the card, since the unfold and the cleared filter are state of their own.
 */
export function useGoToCard(folds: CardFolds, filter: DayFilter): (cardId: string) => void {
  const [target, setTarget] = useState<string | null>(null)

  useEffect(() => {
    if (target === null) return
    const card = document.querySelector(`[data-card-id="${CSS.escape(target)}"]`)
    setTarget(null)
    if (card === null) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    card.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
    card.removeAttribute('data-flash')
    card.setAttribute('data-flash', '')
    const done = (): void => { card.removeAttribute('data-flash') }
    card.addEventListener('animationend', done, { once: true })
    window.setTimeout(done, FLASH_MS)
  }, [target])

  return (cardId) => {
    const hidden = filter.day !== null && !filter.day.shown.some((one) => one.card.id === cardId)
    if (hidden) filter.change(EMPTY_FILTER)
    folds.setFolded(cardId, false)
    setTarget(cardId)
  }
}
