import { Button } from '../../design/index.ts'

/**
 * The edit and delete controls on a card row.
 *
 * Built once by the list and handed to every View, which drops it into its own `CardShell`. The
 * controls are identical for every kind — what differs is only where a kind chooses to put them,
 * which is the kind's business (D-040).
 *
 * `size="sm"` and `variant="ghost"`: a journal is read by scanning (UX rule 9), and two buttons
 * competing with the entry on every row would be the loudest thing on the page.
 */
interface CardActionsProps {
  onEdit: () => void
  onDelete: () => void
}

export function CardActions({ onEdit, onDelete }: CardActionsProps) {
  return (
    <>
      <Button size="sm" variant="ghost" onClick={onEdit}>
        Edit
      </Button>
      <Button size="sm" variant="ghost" onClick={onDelete}>
        Delete
      </Button>
    </>
  )
}
