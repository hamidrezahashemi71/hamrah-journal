import { DeleteCardDialog } from '../DeleteCardDialog.tsx'
import { UndoDeleteStrip } from './UndoDeleteStrip.tsx'
import type { CardDeletion } from './useCardDeletion.ts'

/** What floats over the page for a delete: the confirmation while it is asked, the undo strip after (14e, D-218). */
export function CardDeletionLayer({ deletion }: { deletion: CardDeletion }) {
  return (
    <>
      {deletion.deleting !== null && (
        <DeleteCardDialog card={deletion.deleting} onCancel={deletion.cancel} onDeleted={deletion.deleted} />
      )}
      {deletion.justDeleted !== null && (
        <UndoDeleteStrip
          key={deletion.justDeleted.id}
          card={deletion.justDeleted}
          onRestored={deletion.restored}
          onDismiss={deletion.dismiss}
        />
      )}
    </>
  )
}
