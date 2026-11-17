import { useWords } from '../../../app/locale/useWords.ts'
import { IconButton } from '../../../design/index.ts'
import { CARDS_WORDS } from '../locale/index.ts'
import { setCardOrder, useCardOrder } from './useCardOrder.ts'

/**
 * **The day's order, one press to turn it** (UX-10A item 2, D-1015) — beside the filter in the day's bar. Its name is the
 * order on screen («جدیدترین بالا» / «قدیمی‌ترین بالا»), its tooltip what a press does; remembered by this browser.
 */
export function CardOrderToggle() {
  const words = useWords(CARDS_WORDS).order
  const order = useCardOrder()
  const newest = order === 'newest'
  return (
    <IconButton
      icon={newest ? 'newestFirst' : 'oldestFirst'}
      label={newest ? words.newest : words.oldest}
      hint={newest ? words.toOldest : words.toNewest}
      data-card-order={order}
      onClick={() => { setCardOrder(newest ? 'oldest' : 'newest') }}
    />
  )
}
