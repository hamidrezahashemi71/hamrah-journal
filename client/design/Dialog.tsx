import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'

import styles from './Dialog.module.css'

/**
 * A modal, on the native `<dialog>` element.
 *
 * `showModal()` brings focus trapping, `Esc` to close, an inert background and the top layer
 * for free — every one of which a hand-rolled modal gets wrong on the first attempt, and three
 * of which are invisible until someone tries to use the app by keyboard. Zero dependencies.
 *
 * The only wiring needed is to keep React's `open` prop and the element's own state in step,
 * to report the `Esc` key back up as a close — and, for a modal with boxes, to hold `Esc` while
 * any of them has something in it (`escapeWhen`).
 */
interface DialogProps {
  open: boolean
  /**
   * The heading, as nodes — so a title containing the user's own text can wrap that text in its
   * own `dir="auto"` and nothing else.
   *
   * It was a `string`, which made `Delete ${accountName}?` unfixable: a template string has no
   * element boundary to hang `dir` on, and putting the attribute on the whole heading would have
   * resolved it against the `D` of "Delete" and never reached the name. `Toolbar` already takes a
   * `ReactNode` title for the same reason.
   */
  title: ReactNode
  /**
   * The same title as plain text, for the accessible name.
   *
   * A separate prop rather than one value doing both jobs: an attribute cannot hold elements, and
   * a screen reader needs a string. Callers whose title is already plain text pass nothing.
   */
  label?: string
  onClose: () => void
  /**
   * How this dialog may be dismissed. An explicit variant rather than a boolean prop, per
   * `composition-patterns` — `dismissible={false}` would not say *which* way out it removes.
   *
   * - `backdrop` — a click outside closes it. Right for a confirmation, where the whole content
   *   is a question and clicking away is plainly "no".
   * - `explicit` — only a control inside, or `Esc` when `escapeWhen` allows it. Right for anything
   *   holding work: a stray click beside the card form used to throw away the note he had typed
   *   *and* the screenshots he had pasted, which are the expensive half.
   */
  dismiss?: 'backdrop' | 'explicit'
  /**
   * **Whether `Esc` may close it right now** (owner's ruling, 2026-10-13, D-538 — replacing "Esc is a
   * cancel he meant"). Every modal with boxes passes it: `Esc` closes only while every box is empty, and
   * otherwise does nothing at all — no prompt, no half-close. A reflexive `Esc` — to leave a menu, to
   * dismiss a tooltip — threw away a calculation as surely as the stray click did. Asked at the keypress,
   * so it reads the boxes as they are. Absent: `Esc` closes, as a confirmation's should.
   */
  escapeWhen?: () => boolean
  /**
   * How wide, as an explicit variant (11d).
   *
   * - `standard` — a form or a question, capped at 32rem.
   * - `viewer` — as wide as what it shows, up to the window. A screenshot held to a form's width is a
   *   thumbnail again, which is the one thing the screenshot viewer exists not to be.
   */
  size?: 'standard' | 'viewer'
  /** Keys for the dialog's own content — the viewer's ← and →. `Esc` stays the element's own. */
  onKeyDown?: (event: KeyboardEvent<HTMLDialogElement>) => void
  children: ReactNode
  footer?: ReactNode
}

export function Dialog({
  open,
  title,
  label,
  onClose,
  dismiss = 'backdrop',
  escapeWhen,
  size = 'standard',
  onKeyDown,
  children,
  footer,
}: DialogProps) {
  const escapeHeld = (): boolean => escapeWhen !== undefined && !escapeWhen()
  const ref = useRef<HTMLDialogElement>(null)
  const headingId = useId()

  useEffect(() => {
    const element = ref.current
    if (element === null) return

    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
  }, [open])

  /**
   * **Give focus back to whatever opened this.**
   *
   * `showModal()` moves focus in and the native element restores it on `close()` — but every
   * caller here *unmounts* the dialog instead of closing it, and an open `<dialog>` removed from
   * the DOM restores nothing: focus drops to `<body>`. So saving a card, cancelling one, or
   * deleting anything left the keyboard user at the top of the document, with the toolbar, the
   * month navigation and up to 31 day tabs to tab back through.
   *
   * Runs once per mount, and captures before `showModal()` has moved anything. The
   * `document.contains` guard is load-bearing: after a save the day list re-renders, so the row's
   * Edit button that opened this may no longer exist — focusing a detached node silently does
   * nothing and leaves focus on `<body>` anyway, which is no worse than before but worth not
   * pretending about.
   */
  useEffect(() => {
    const opener = document.activeElement

    return () => {
      if (opener instanceof HTMLElement && document.contains(opener)) opener.focus()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className={`${styles.dialog} ${size === 'viewer' ? styles.viewer : ''}`}
      onKeyDown={(event) => {
        // Held at the key as well as at `cancel` below: Chromium lets a second `Esc` in a row close a dialog whose
        // first `cancel` was refused, and a key that never becomes a close request cannot be counted.
        if (event.key === 'Escape' && escapeHeld()) event.preventDefault()
        onKeyDown?.(event)
      }}
      onCancel={(event) => {
        if (escapeHeld()) event.preventDefault()
      }}
      // Pointing at the heading rather than repeating it: `aria-label` duplicating a visible `<h2>`
      // is announced twice. `label` is the fallback for a title whose nodes have no readable text
      // of their own — no caller needs it today, and having it keeps the escape hatch honest.
      {...(label === undefined
        ? { 'aria-labelledby': headingId }
        : { 'aria-label': label })}
      // Fires for Esc as well as for close(), so the parent's state cannot drift out of step
      // with the element's.
      onClose={onClose}
      // A click on the backdrop lands on the dialog element itself, never on its contents.
      onClick={
        dismiss === 'backdrop'
          ? (event) => {
              if (event.target === ref.current) onClose()
            }
          : undefined
      }
    >
      <div className={styles.panel}>
        <h2 className={styles.title} id={headingId}>
          {title}
        </h2>
        <div className={styles.body}>{children}</div>
        {footer !== undefined && <div className={styles.footer}>{footer}</div>}
      </div>
    </dialog>
  )
}
