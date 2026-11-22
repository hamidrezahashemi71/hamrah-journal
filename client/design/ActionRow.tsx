import type { ReactNode } from 'react'

import styles from './ActionRow.module.css'

/**
 * **A form's action row, always in reach** (UX-11 item 23, D-1066) — the one shared piece the card forms
 * (`CardFormFrame`), `Dialog`'s `standard` footer and the day review's buttons stand in.
 *
 * - **Sticky to the foot of what scrolls** — a standard modal's `<dialog>`, the window for a form in the page — so a
 *   long plan, trade, result or review is saved or left without scrolling to its end. **Sticky, never fixed**: the row
 *   keeps its own place at the form's end, so scrolled to the end the last field ends above it and nothing is hidden
 *   (no padding to keep in step with its height). Where nothing scrolls (the #note's editor, UX-9) it simply stays put.
 * - **On its host's own ground**, a hairline above, so what scrolls under it never shows through — `ground` names the
 *   host (rule 12): `dialog`, a modal's `--bg-surface`; `page`, `--bg-page`.
 * - **`message`**: the line that belongs to the buttons — the form's refusal — is drawn with them, above them, so it
 *   stays in view with what it is about.
 * - **One line at any width**: the buttons never wrap (each keeps its words on one line, `Button.module.css`).
 * - **`align`**: the buttons at the inline end, as every dialog's; `start` where a form always had them there (the day
 *   review, scope-warden's ruling of 2026-11-22).
 * - Order, focus and keys stay the caller's: the row only places what it is handed.
 */
export function ActionRow({ ground, align = 'end', message, className, children }: {
  readonly ground: 'dialog' | 'page'
  readonly align?: 'end' | 'start' | undefined
  readonly message?: ReactNode
  /** The host's placement only — a grid area (the #note editor's layout, `CardFormFrame.module.css`). */
  readonly className?: string | undefined
  readonly children: ReactNode
}) {
  return (
    <div className={className === undefined ? styles.row : `${styles.row} ${className}`} data-action-row="" data-ground={ground} data-align={align}>
      {message}
      <div className={styles.buttons}>{children}</div>
    </div>
  )
}
