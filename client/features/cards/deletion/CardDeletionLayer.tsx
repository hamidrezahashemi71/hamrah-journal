import { DeleteCardDialog } from '../DeleteCardDialog.tsx'
import { UndoDeleteStrip } from './UndoDeleteStrip.tsx'
import type { CardDeletion } from './useCardDeletion.ts'

/**
 * What floats over the page for a delete: the confirmation while it is asked, and the countdown after (day 17 §2). A
 * card that could not be destroyed or restored is the hook's toast (D-818).
 */
export function CardDeletionLayer({ deletion }: { deletion: CardDeletion }) {
  return (
    <>
      {deletion.deleting !== null && (
        <DeleteCardDialog card={deletion.deleting} onCancel={deletion.cancel} onDeleted={deletion.deleted} />
      )}
      {deletion.pending !== null && (
        <UndoDeleteStrip pending={deletion.pending} onUndo={deletion.undo} onDismiss={deletion.dismiss} />
      )}
    </>
  )
}
