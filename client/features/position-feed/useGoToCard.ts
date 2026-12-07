import { useEffect, useState } from 'react'

import { EMPTY_FILTER } from '../card-filter/filter.ts'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'

/** How long the flash may stay when no animation ends it — reduced motion draws a still ring. */
const FLASH_MS = 1200

/**
 * **One flash on what the next render draws** (FIELD-1G, D-626; shared since SEARCH-1 commit 4, D-1178 — a lesson's row
 * is flashed the same way): the element `[attribute="id"]` centred and ringed once; nothing when it is not drawn. The
 * scroll waits for the render that draws it, since an unfold or a cleared filter is state of its own.
 */
export function useFlashTarget(attribute: 'data-card-id' | 'data-lesson-id'): (id: string) => void {
  const [target, setTarget] = useState<string | null>(null)

  useEffect(() => {
    if (target === null) return
    const element = document.querySelector(`[${attribute}="${CSS.escape(target)}"]`)
    setTarget(null)
    if (element === null) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
    element.removeAttribute('data-flash')
    element.setAttribute('data-flash', '')
    const done = (): void => { element.removeAttribute('data-flash') }
    element.addEventListener('animationend', done, { once: true })
    window.setTimeout(done, FLASH_MS)
  }, [attribute, target])

  return setTarget
}

/**
 * **A feed line's press: to its card, unfolded, flashed once** (FIELD-1G, D-626). A card the day's filter hides is
 * reached too: the press clears the filter first (owner's answer 6 — one press, no dead line).
 */
export function useGoToCard(folds: CardFolds, filter: DayFilter): (cardId: string) => void {
  const flash = useFlashTarget('data-card-id')
  return (cardId) => {
    const hidden = filter.day !== null && !filter.day.shown.some((one) => one.card.id === cardId)
    if (hidden) filter.change(EMPTY_FILTER)
    folds.setFolded(cardId, false)
    flash(cardId)
  }
}
