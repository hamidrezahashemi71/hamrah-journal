import { createContext, useContext, type ReactNode } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import { useDayCards } from '../cards/dayCards.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import { clockTime } from '../cards/time.ts'
import { useGoToCard } from '../position-feed/useGoToCard.ts'
import { SETTLED_WORDS } from './locale/index.ts'
import { settledTradeOf } from './pairs.ts'
import styles from './SettledTradeLine.module.css'

/** The day list's «go to a card» — null outside it (the bin, a test): the line then says the time and offers no press. */
export const GoToCardContext = createContext<((cardId: string) => void) | null>(null)

/** Around the day's list, where its folds and filter live: the press unfolds the trade and clears a filter hiding it. */
export function GoToCardScope({ folds, filter, children }: { folds: CardFolds; filter: DayFilter; children: ReactNode }) {
  return <GoToCardContext value={useGoToCard(folds, filter)}>{children}</GoToCardContext>
}

/**
 * **«از معاملهٔ 10:55 · رفتن به معامله»** (UX-8 B4, D-980) — one quiet line on a #result naming the #trade it closed,
 * and a press that goes to it, unfolded and flashed (`useGoToCard`, FIELD-1G). Nothing when the trade is not on this
 * day's page. No reordering and no attach: the two cards stay where their times put them.
 */
export function SettledTradeLine({ card }: { card: Pick<Card, 'id' | 'day' | 'deleted_at' | 'settles_card_id'> }) {
  const words = useWords(SETTLED_WORDS)
  const goTo = useContext(GoToCardContext)
  const trade = settledTradeOf(card, useDayCards())
  if (trade === null) return null
  return (
    <p className={styles.line} data-settled-link={trade.id}>
      <span dir="auto">{words.line(clockTime(trade.occurred_at))}</span>
      {goTo !== null && <Button size="sm" variant="ghost" onClick={() => { goTo(trade.id) }} data-settled-go>{words.go}</Button>}
    </p>
  )
}
