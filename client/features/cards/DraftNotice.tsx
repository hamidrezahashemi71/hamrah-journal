import { Button } from '../../design/index.ts'
import { lostImagesNotice } from './draft.ts'
import { clockTime } from './time.ts'
import type { DraftPrompt } from './useCardDraft.ts'
import styles from './DraftNotice.module.css'

/**
 * What the form says about a draft it found.
 *
 * Two sentences at most, and both of them are about something the user cannot see for himself:
 * *when* he stopped typing, and *what did not come back*. Neither is decoration — a restored draft
 * that says nothing is a form that silently disagrees with what he remembers leaving.
 *
 * **The screenshots are the part that matters.** A draft holds text and field values; staged
 * screenshots are `File` objects and cannot be serialised at all. Restoring the words of an entry
 * he had already pasted three charts into, without a word about the charts, is worse than
 * restoring nothing: he finds out after saving, by which time the clipboard has moved on.
 */
interface DraftNoticeProps {
  prompt: DraftPrompt
  /** Use a draft that was offered because the card had changed under it. */
  onAccept: () => void
  /** Hide a notice about a draft already applied. */
  onDismiss: () => void
  /** Throw an offered draft away. */
  onDiscard: () => void
}

export function DraftNotice({ prompt, onAccept, onDismiss, onDiscard }: DraftNoticeProps) {
  if (prompt.state === 'none') return null

  const at = clockTime(prompt.draft.savedAt)
  const lostImages = lostImagesNotice(prompt.draft.pendingImageCount)

  if (prompt.state === 'offered') {
    return (
      <div className={styles.notice} role="status">
        <p className={styles.line}>
          You have an unsaved draft from {at}, written before this card changed somewhere else.
          Showing the saved card.
        </p>
        {lostImages !== null && <p className={styles.lost}>{lostImages}</p>}
        <div className={styles.actions}>
          <Button size="sm" variant="secondary" onClick={onAccept}>
            Use my draft
          </Button>
          <Button size="sm" variant="ghost" onClick={onDiscard}>
            Discard it
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.notice} role="status">
      <p className={styles.line}>Restored what you had unsaved at {at}.</p>
      {lostImages !== null && <p className={styles.lost}>{lostImages}</p>}
      <div className={styles.actions}>
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    </div>
  )
}
