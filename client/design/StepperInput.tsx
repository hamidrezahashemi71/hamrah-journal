import { useEffect, useRef, type ComponentProps } from 'react'

import { TextInput } from './Field.tsx'
import { stepText, type StepSource, type StepSpec } from './stepper/stepText.ts'
import styles from './StepperInput.module.css'

/**
 * **A number box with its two step buttons** (UX-3 item 2) — the spinner `type="number"` would have given, for boxes
 * that stay text so no float is ever read from them (`stepper/stepText.ts`).
 *
 * - **The buttons** move the value by one step, within the box's least and most. Out of the tab order: the box itself
 *   is the stop, and two more per box would double the form's length for the keyboard.
 * - **The wheel moves it only while the box holds the focus.** A wheel over a box he is scrolling *past* scrolls the
 *   page, as it always did — the native number input's best-known trap. The listener is the element's own, registered
 *   non-passive: React's `onWheel` is passive, and a passive listener cannot stop the page scrolling under the step.
 * - **An empty box is left empty by the wheel** and started from its usual value by a press (`stepText`).
 *
 * `design/` holds no words, so the two labels arrive from the caller's locale.
 */
type StepperInputProps = Omit<ComponentProps<typeof TextInput>, 'value' | 'ref' | 'step'> & {
  value: string
  /** Ours, not the native attribute of the same name: that one belongs to `type="number"`, which this replaces. */
  step: StepSpec
  labels: { increase: string; decrease: string }
  /** The box's next text. Never called with the text it already shows. */
  onStep: (text: string) => void
}

export function StepperInput({ value, step, labels, onStep, ...props }: StepperInputProps) {
  const input = useRef<HTMLInputElement>(null)

  function move(direction: 1 | -1, source: StepSource): void {
    const next = stepText(value, direction, step, source)
    if (next !== value) onStep(next)
  }

  useEffect(() => {
    const element = input.current
    if (element === null) return

    function onWheel(event: WheelEvent): void {
      // The box's own document: in «پنل پلن‌ها»'s window the journal's `document` never holds the focus (CHART-1).
      if (element === null || element.ownerDocument.activeElement !== element || event.deltaY === 0) return
      event.preventDefault()
      move(event.deltaY < 0 ? 1 : -1, 'wheel')
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => { element.removeEventListener('wheel', onWheel) }
  })

  return (
    <span className={styles.stepper}>
      <TextInput {...props} ref={input} value={value} />
      <span className={styles.buttons}>
        <button type="button" className={styles.button} tabIndex={-1} aria-label={labels.increase} data-step="up" onClick={() => { move(1, 'press') }}>
          <span aria-hidden="true">▲</span>
        </button>
        <button type="button" className={styles.button} tabIndex={-1} aria-label={labels.decrease} data-step="down" onClick={() => { move(-1, 'press') }}>
          <span aria-hidden="true">▼</span>
        </button>
      </span>
    </span>
  )
}
