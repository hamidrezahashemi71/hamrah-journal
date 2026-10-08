import type { ReactNode } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import styles from './CardActions.module.css'
import { CARDS_WORDS } from './locale/index.ts'

/**
 * The edit and delete controls on a card row.
 *
 * Built once by the list and handed to every View, which drops it into its own `CardShell`. The
 * controls are identical for every kind — what differs is only where a kind chooses to put them,
 * which is the kind's business (D-040).
 *
 * `size="sm"` and `variant="ghost"`: a journal is read by scanning (UX rule 9), and two buttons
 * competing with the entry on every row would be the loudest thing on the page.
 *
 * `children` go first, for an action only some rows have — "Record the trade" on an open plan. A
 * slot rather than an `onRecord` prop, so this component stays ignorant of what the extra action is.
 */
interface CardActionsProps {
  /** Null for a kind only a sync writes (23B-4): it has no form, so there is nothing to edit — delete stays. */
  onEdit: (() => void) | null
  onDelete: () => void
  children?: ReactNode
}

export function CardActions({ onEdit, onDelete, children }: CardActionsProps) {
  const words = useWords(CARDS_WORDS).actions

  return (
    <>
      {children}
      {/*
        A kind with no form keeps Edit's *place*, hidden and out of the tab order, so Delete sits in the same corner
        on every card (UX-1 item 1, D-362). Extra actions go before it and grow away from the corner.
      */}
      {onEdit !== null ? (
        <Button size="sm" variant="ghost" onClick={onEdit} data-card-edit>
          {words.edit}
        </Button>
      ) : (
        <span className={styles.editPlace} aria-hidden="true" inert>
          <Button size="sm" variant="ghost" tabIndex={-1}>
            {words.edit}
          </Button>
        </span>
      )}
      <Button size="sm" variant="ghost" onClick={onDelete} data-card-delete>
        {words.delete}
      </Button>
    </>
  )
}
