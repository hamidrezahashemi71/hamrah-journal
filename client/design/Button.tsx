import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'

import styles from './Button.module.css'
import { Icon, type IconName } from './icons/index.ts'

/**
 * Explicit variants, not boolean-prop soup (CLAUDE.md rule 12).
 *
 * `<Button variant="danger" size="sm">` cannot contradict itself; `primary + danger + small`
 * as three booleans can, and every place that consumes them then has to decide which wins.
 *
 * `icon` draws one of the pack's icons (`./icons`, ICON-1) before the words (UX-11A2 item 7, D-1035: the rocket beside «متاتریدر») — the
 * words still name the button; the glyph is `aria-hidden`.
 *
 * `line` (UX-11 items 12 and 20, D-1081) — a press in its line's own type and ink, no box of its own: for a `ghost` that
 * sits inside a sentence and must not outweigh it (the automatic link's «برداشتن», the routine's quiet «شروع آیین»).
 */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'line'

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: IconName
  /** A plain prop in React 19 (`react19-no-forwardref`), spread onto the element with the rest. */
  ref?: Ref<HTMLButtonElement>
  children: ReactNode
}

export function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  icon,
  children,
  ...props
}: ButtonProps) {
  return (
    <button {...props} type={type} className={`${styles.button} ${styles[variant]} ${styles[size]}`}>
      {icon !== undefined && <Icon name={icon} size="glyph" />}
      {children}
    </button>
  )
}
