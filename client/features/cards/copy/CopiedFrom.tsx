import type { Card } from '../../../../shared/schemas/card.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { COPY_WORDS } from './locale/index.ts'
import styles from './Copy.module.css'

/**
 * **"Copied from FTMO 100k · 2026-10-09"** — the quiet line under a pasted card's text (UX-4, D-468). Nothing on a
 * card he wrote here. What it says is what the row holds: the account's name as it was, and the source's day.
 */
export function CopiedFrom({ card }: { card: Pick<Card, 'copied_from_account' | 'copied_from_day'> }) {
  const words = useWords(COPY_WORDS)
  if (card.copied_from_account === null || card.copied_from_day === null) return null

  return (
    <p className={styles.from} data-copied-from>
      {words.from(card.copied_from_account, card.copied_from_day)}
    </p>
  )
}
