import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

import { InfoHint } from './InfoHint.tsx'
import styles from './Field.module.css'

/**
 * A labelled control with room for a hint, a note and an error.
 *
 * - **`hint`** is help — «حداکثر 20 نویسه» — and since UX-6A (item 6, D-814) it is an (i) beside the label, its text in a
 *   tooltip on hover and focus (`InfoHint`), so no field is a line taller than its neighbours for being explained.
 * - **`note`** is what must be read without asking: a warning, a live figure, a status («ذخیره شد · …1234»). Text under
 *   the control, as hints were.
 * - **`error`** is unchanged: text under the control, announced.
 *
 * `Field` renders the chrome and hands its children the ids they need through a render prop,
 * so the label is always really associated with the control and the error is always really
 * announced — rather than each screen remembering to wire `aria-describedby` by hand.
 */
/** What a field says about itself besides its label: help behind an (i), or a note in plain sight (D-814). */
export type FieldHelp = { readonly hint: string } | { readonly note: ReactNode }

interface FieldProps {
  label: string
  hint?: string
  note?: ReactNode
  error?: string
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode
}

export function Field({ label, hint, note, error, children }: FieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const noteId = `${id}-note`
  const errorId = `${id}-error`

  const describedBy =
    [error !== undefined ? errorId : null, note !== undefined ? noteId : null, hint !== undefined ? hintId : null]
      .filter((value) => value !== null)
      .join(' ') || undefined

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      {/* Its own box, so what sits beside the control in the tree is the control's alone (a stepper's buttons). */}
      <div className={styles.slot}>{children({ id, describedBy, invalid: error !== undefined })}</div>
      {/*
        After the control in the tree, beside the label on the screen (the grid's first row) — `Dialog`'s × reason: the
        native focus step lands on a form's first box, never on its first (i).
      */}
      {hint !== undefined && <span className={styles.info}><InfoHint id={hintId} text={hint} /></span>}
      {note !== undefined && (
        <p className={styles.note} id={noteId} dir="auto">
          {note}
        </p>
      )}
      {/* Field errors quote the user back at himself — `parseMoneyToMinor` throws
          `not a money value: ${input}`, and the input may be Farsi. Known limit: the message is
          prefixed with English, so the echoed text will not flip the line. See D-066. */}
      {error !== undefined && (
        <p className={styles.error} id={errorId} role="alert" dir="auto">
          {error}
        </p>
      )}
    </div>
  )
}

/**
 * Every text control carries `dir="auto"` (UX rule 5) — **except a box that holds a number** (12b, D-155).
 *
 * Putting it here rather than at each call site is the whole point: Farsi and English align
 * correctly in the same field everywhere, and day 9 does not have to find twenty inputs and
 * add it to each one. `spellCheck` is off — trading notes are full of tickers and Farsi, and
 * a red squiggle under every line is noise.
 *
 * `dir="ltr"` is for a price, a volume, a percentage, money, a date or a clock time (PHASE3 spec §3).
 * Digits carry no direction, so `auto` has nothing to decide by: an **empty** box takes the page's
 * direction — in Farsi its placeholder and caret start at the right — and the first digit flips it to
 * the left under the caret, with a leading `-` landing on the wrong side on the way. The choice is only
 * `auto` or `ltr`: nothing in this app is typed right-to-left on purpose, so `rtl` is not offered.
 */
type TextInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'dir'> & {
  invalid?: boolean
  dir?: 'auto' | 'ltr'
  /** A plain prop in React 19, spread onto the element with the rest — `StepperInput` listens for the wheel on it. */
  ref?: Ref<HTMLInputElement>
}

export function TextInput({ invalid = false, dir = 'auto', ...props }: TextInputProps) {
  return (
    <input
      {...props}
      dir={dir}
      spellCheck={false}
      aria-invalid={invalid || undefined}
      className={`${styles.control} ${invalid ? styles.invalid : ''}`}
    />
  )
}

type TextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className' | 'dir'> & {
  invalid?: boolean
  /**
   * `fixed` (the default): `rows` high, the handle his. `grows` (UX-13 item 4, D-1163): a card's text — five lines at rest,
   * growing with what he writes up to 80 % of the window, then scrolling inside; `rows` stays for a browser that cannot
   * size a field by its content.
   */
  size?: 'fixed' | 'grows'
}

export function TextArea({ invalid = false, rows = 3, size = 'fixed', ...props }: TextAreaProps) {
  return (
    <textarea
      {...props}
      rows={rows}
      dir="auto"
      spellCheck={false}
      aria-invalid={invalid || undefined}
      data-size={size}
      className={`${styles.control} ${styles.textarea} ${size === 'grows' ? styles.grows : ''} ${invalid ? styles.invalid : ''}`}
    />
  )
}

type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'> & {
  invalid?: boolean
}

export function Select({ invalid = false, children, ...props }: SelectProps) {
  return (
    <select
      {...props}
      aria-invalid={invalid || undefined}
      className={`${styles.control} ${styles.select} ${invalid ? styles.invalid : ''}`}
    >
      {children}
    </select>
  )
}
