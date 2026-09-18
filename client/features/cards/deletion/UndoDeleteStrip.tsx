import { getCardKind } from '../../../../shared/card-kinds/index.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Button } from '../../../design/index.ts'
import { clockTime } from '../time.ts'
import { DELETION_WORDS } from './locale/index.ts'
import type { PendingDeletion } from './useCardDeletion.ts'
import styles from './UndoDeleteStrip.module.css'

/**
 * **The fifteen seconds between a delete and a deletion** (day 17 §2) — what was 14e's undo strip, now carrying a
 * visible countdown, because this is the only thing standing between a mis-click and a permanent loss. Prominent,
 * not a toast: the number is readable, and Undo is the primary control.
 *
 * It **shows** the window; it does not own it. The timer is in `useCardDeletion`, so dismissing this strip stops
 * nothing and several deletes are one strip with one Undo (*"3 cards"*), not three stacked timers.
 *
 * **Nothing here pauses the clock.** 14e's strip paused while it was pointed at or focused, which was kind when
 * expiry only hid it. Now expiry destroys, and a countdown that stops while it is being read is a countdown that
 * lies — the number on screen must be the number of seconds he actually has.
 */
export function UndoDeleteStrip({
  pending,
  onUndo,
  onDismiss,
}: {
  pending: PendingDeletion
  onUndo: () => void
  onDismiss: () => void
}) {
  const words = useWords(DELETION_WORDS).strip
  const [first] = pending.cards
  if (first === undefined) return null

  return (
    <div className={styles.strip} data-undo-strip>
      <p className={styles.text} role="status">
        {pending.cards.length === 1
          ? words.oneDeleted(getCardKind(first.kind).hashtag, clockTime(first.occurred_at), pending.secondsLeft)
          : words.manyDeleted(pending.cards.length, pending.secondsLeft)}
      </p>
      <Button variant="primary" size="sm" onClick={onUndo}>
        {words.undo}
      </Button>
      <Button variant="ghost" size="sm" aria-label={words.dismiss} onClick={onDismiss}>
        ×
      </Button>
    </div>
  )
}
