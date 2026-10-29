import { Children, type ReactNode } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { IconButton } from '../../design/index.ts'
import styles from './CardActions.module.css'
import { CARDS_WORDS } from './locale/index.ts'

/**
 * The edit and delete controls on a card row.
 *
 * Built once by the list and handed to every View, which drops it into its own `CardShell`. The
 * controls are identical for every kind — what differs is only where a kind chooses to put them,
 * which is the kind's business (D-040).
 *
 * Icons since UX-6A (D-813) — a pencil and a trash, named «ویرایش» / «حذف» by `aria-label` and tooltip: a journal is
 * read by scanning (UX rule 9), and two words competing with the entry on every row were the loudest thing on the page.
 * The «…» menu names them by the same `aria-label` (`cardOverflow.tsx`).
 *
 * `children` go first, for an action only some rows have — "Record the trade" on an open plan. A
 * slot rather than an `onRecord` prop, so this component stays ignorant of what the extra action is.
 */
interface CardActionsProps {
  /** The one action that stays on the header whenever anything fits — «ثبت معامله» on an open plan (D-762). */
  primary?: ReactNode
  /** Null for a kind only a sync writes (23B-4): it has no form, so there is nothing to edit — delete stays. */
  onEdit: (() => void) | null
  onDelete: () => void
  children?: ReactNode
}

/**
 * Each action is one `[data-action-item]` with its priority — what the header's slot measures to decide what stays
 * inline and what goes to «…» (WRAP-3-LIVE item 3, D-762): the primary first, then Edit and Delete, then the rest.
 */
const Item = ({ priority, children }: { priority: 0 | 1 | 2; children: ReactNode }) => (
  <span data-action-item data-action-priority={priority}>{children}</span>
)

export function CardActions({ primary, onEdit, onDelete, children }: CardActionsProps) {
  const words = useWords(CARDS_WORDS).actions

  return (
    <>
      {primary !== undefined && <Item priority={0}>{primary}</Item>}
      {Children.map(children, (child) => <Item priority={2}>{child}</Item>)}
      {/*
        A kind with no form keeps Edit's *place*, hidden and out of the tab order, so Delete sits in the same corner
        on every card (UX-1 item 1, D-362). Extra actions go before it and grow away from the corner.
      */}
      <Item priority={1}>
        {onEdit !== null ? (
          <IconButton icon="edit" label={words.edit} onClick={onEdit} data-card-edit />
        ) : (
          <span className={styles.editPlace} aria-hidden="true" inert>
            <IconButton icon="edit" label={words.edit} tabIndex={-1} />
          </span>
        )}
      </Item>
      <Item priority={1}>
        <IconButton icon="delete" label={words.delete} onClick={onDelete} data-card-delete />
      </Item>
    </>
  )
}
