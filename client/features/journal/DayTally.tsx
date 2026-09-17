import { dayTally } from '../../../shared/day-tally.ts'
import type { CardKindId } from '../../../shared/card-kinds/index.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { JOURNAL_WORDS } from './locale/index.ts'
import styles from './DayTally.module.css'

/**
 * **"2 trades · 1 result"** under a day whose counts differ (14f, D-221) — the same line today and on a past day,
 * in the plain register of "not checked" (D-220): no tone, no border, no `role="status"`. It is information,
 * not a finding; the app cannot tell an overnight position from a forgotten result, and does not pretend to.
 */
export function DayTally({ cards }: { cards: readonly { readonly kind: CardKindId }[] }) {
  const words = useWords(JOURNAL_WORDS)
  const tally = dayTally(cards.map((card) => card.kind))
  return tally === null ? null : <p className={styles.tally}>{words.tally(tally.opened, tally.settled)}</p>
}
