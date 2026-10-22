import styles from './ChipGroup.module.css'

/** One chip: the value it stands for, and its words. */
export interface Chip<Value extends string> {
  readonly value: Value
  readonly label: string
}

/**
 * **One of a few fixed values, or none — as chips** (GREEN-3: a plan's entry type, a result's exit reason). The
 * segmented control of «کانتکست روز» (`ContextToggle`), wrapped onto as many lines as its chips need: the pressed chip
 * is `aria-pressed`, so it is never colour alone. Pressing the pressed chip again clears it — "not said" is a value.
 *
 * Single choice only (scope-warden, GREEN-3): a multi-choice is a different control, and would be its own.
 */
export function ChipGroup<Value extends string>({ name, label, chips, value, onChange, disabled = false }: {
  /** The group's name for the tests and the history — `data-chips`. */
  readonly name: string
  readonly label: string
  readonly chips: readonly Chip<Value>[]
  readonly value: Value | null
  readonly onChange: (value: Value | null) => void
  readonly disabled?: boolean
}) {
  return (
    // `data-value`: what it holds, `''` for none — read by the e2e form reader, as `SelectMenu`'s trigger is (13b-2).
    <div className={styles.group} role="group" aria-label={label} data-chips={name} data-value={value ?? ''}>
      {chips.map((chip) => (
        <button
          key={chip.value} type="button" className={styles.chip} aria-pressed={value === chip.value} disabled={disabled}
          data-chip={chip.value} onClick={() => { onChange(value === chip.value ? null : chip.value) }}
        >
          {chip.label}
        </button>
      ))}
    </div>
  )
}
