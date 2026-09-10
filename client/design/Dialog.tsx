import { useEffect, useRef, type ReactNode } from 'react'

import styles from './Dialog.module.css'

/**
 * A modal, on the native `<dialog>` element.
 *
 * `showModal()` brings focus trapping, `Esc` to close, an inert background and the top layer
 * for free — every one of which a hand-rolled modal gets wrong on the first attempt, and three
 * of which are invisible until someone tries to use the app by keyboard. Zero dependencies.
 *
 * The only wiring needed is to keep React's `open` prop and the element's own state in step,
 * and to report the `Esc` key back up as a close.
 */
interface DialogProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}

export function Dialog({ open, title, onClose, children, footer }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = ref.current
    if (element === null) return

    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-label={title}
      // Fires for Esc as well as for close(), so the parent's state cannot drift out of step
      // with the element's.
      onClose={onClose}
      // A click on the backdrop lands on the dialog element itself, never on its contents.
      onClick={(event) => {
        if (event.target === ref.current) onClose()
      }}
    >
      <div className={styles.panel}>
        <h2 className={styles.title}>{title}</h2>
        <div className={styles.body}>{children}</div>
        {footer !== undefined && <div className={styles.footer}>{footer}</div>}
      </div>
    </dialog>
  )
}
