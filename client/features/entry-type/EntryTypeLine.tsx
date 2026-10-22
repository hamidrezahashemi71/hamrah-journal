import type { Card } from '../../../shared/schemas/card.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { useDayCards } from '../cards/dayCards.ts'
import styles from '../cards/kinds/shared.module.css'
import { entryTypeLabel } from './EntryTypeChips.tsx'
import { ENTRY_TYPE_WORDS } from './locale/index.ts'

/**
 * **A card's entry type, as a line** (GREEN-3 A): a `#plan`'s own, and a `#trade`'s plan's — read through
 * `from_plan_card_id` on every render, never copied onto the trade (owner's brief). Asked of the columns, so no kind is
 * named: a card with neither says nothing. The plan is looked for among the day's cards — a trade recorded from a plan
 * of another day shows none, as the review's own plan line does not reach across days either.
 */
export function EntryTypeLine({ card }: { card: Pick<Card, 'entry_type' | 'from_plan_card_id'> }) {
  const words = useWords(ENTRY_TYPE_WORDS)
  const language = useLanguage()
  const day = useDayCards()
  if (card.entry_type !== null) {
    return <p className={styles.fact} data-entry-type={card.entry_type}>{words.label}: {entryTypeLabel(card.entry_type, language)}</p>
  }
  const plan = card.from_plan_card_id === null ? undefined : day.find((one) => one.id === card.from_plan_card_id)
  if (plan?.entry_type == null) return null
  return <p className={styles.fact} data-entry-type-from-plan={plan.entry_type}>{words.fromPlan}: {entryTypeLabel(plan.entry_type, language)}</p>
}
