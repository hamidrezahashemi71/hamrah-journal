import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'

import styles from './Button.module.css'

/**
 * Explicit variants, not boolean-prop soup (CLAUDE.md rule 12).
 *
 * `<Button variant="danger" size="sm">` cannot contradict itself; `primary + danger + small`
 * as three booleans can, and every place that consumes them then has to decide which wins.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md'

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** A plain prop in React 19 (`react19-no-forwardref`), spread onto the element with the rest. */
  ref?: Ref<HTMLButtonElement>
  children: ReactNode
}

export function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button {...props} type={type} className={`${styles.button} ${styles[variant]} ${styles[size]}`} />
  )
}
