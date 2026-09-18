import { DeleteCardDialog } from '../DeleteCardDialog.tsx'
import { UndoDeleteStrip } from './UndoDeleteStrip.tsx'
import styles from './UndoDeleteStrip.module.css'
import type { CardDeletion } from './useCardDeletion.ts'

/** What floats over the page for a delete: the confirmation while it is asked, and the countdown after (day 17 §2). */
export function CardDeletionLayer({ deletion }: { deletion: CardDeletion }) {
  return (
    <>
      {deletion.deleting !== null && (
        <DeleteCardDialog card={deletion.deleting} onCancel={deletion.cancel} onDeleted={deletion.deleted} />
      )}
      {deletion.pending !== null && (
        <UndoDeleteStrip pending={deletion.pending} onUndo={deletion.undo} onDismiss={deletion.dismiss} />
      )}
      {/* A card that could not be destroyed or restored: said where the strip was, and it outlives the strip. */}
      {deletion.pending === null && deletion.failure !== null && (
        <div className={styles.strip} data-undo-strip>
          <p className={styles.error} role="alert">{deletion.failure}</p>
        </div>
      )}
    </>
  )
}
