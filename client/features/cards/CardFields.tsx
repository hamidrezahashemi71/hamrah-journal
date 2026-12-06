import { TimeframeSchema, type Timeframe } from '../../../shared/schemas/primitives.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Field, Select, TextArea, TextInput } from '../../design/index.ts'
import { CARDS_WORDS } from './locale/index.ts'

/**
 * Fields a card form is built out of.
 *
 * **None of these knows which kinds use it**, which is the point: a kind's `Form` picks the
 * fields its schema declares, and adding a fifth kind that wants a timeframe is a matter of
 * using `TimeframeField`, not of editing anything here. That keeps the shared pieces genuinely
 * shared rather than turning into a map from kind to field list, which would be the registry
 * leaking (ARCHITECTURE.md §3, D-046).
 */

interface BodyFieldProps {
  value: string
  onChange: (value: string) => void
  error?: string
  /** Absent: the entry's own name, "Entry" (`متن`) — a journal entry, not the entry price (R8). */
  label?: string
  autoFocus?: boolean
}

/**
 * The entry itself. `TextArea` already carries `dir="auto"`, so Farsi and English align
 * correctly in the same box (UX rule 5).
 */
export function BodyField({ value, onChange, error, label, autoFocus = false }: BodyFieldProps) {
  const words = useWords(CARDS_WORDS).fields

  return (
    <Field label={label ?? words.entry} {...(error !== undefined ? { error } : {})}>
      {({ id, describedBy, invalid }) => (
        <TextArea
          id={id}
          aria-describedby={describedBy}
          invalid={invalid}
          value={value}
          rows={5}
          size="grows"
          autoFocus={autoFocus}
          onChange={(event) => { onChange(event.target.value) }}
        />
      )}
    </Field>
  )
}

interface TimeframeFieldProps {
  /** The stored value: one of the eight, or null for "not stated". */
  value: Timeframe | null
  onChange: (value: Timeframe | null) => void
  error?: string
}

/**
 * The eight timeframes, listed from `TimeframeSchema` rather than typed out again — the same
 * enum the DB CHECK and the row schema are built on.
 *
 * The empty option is a real value: a chart reading without a timeframe is allowed by the
 * schema (`TimeframeSchema.nullable()`), so the field offers it rather than forcing a guess.
 */
export function TimeframeField({ value, onChange, error }: TimeframeFieldProps) {
  const words = useWords(CARDS_WORDS).fields

  return (
    <Field label={words.timeframe} {...(error !== undefined ? { error } : {})}>
      {({ id, describedBy, invalid }) => (
        <Select
          id={id}
          aria-describedby={describedBy}
          invalid={invalid}
          value={value ?? ''}
          // Parsed rather than cast: the same enum that generated the options judges what comes
          // back, so the empty option becomes null and nothing else can get through as a string.
          onChange={(event) => {
            const parsed = TimeframeSchema.safeParse(event.target.value)
            onChange(parsed.success ? parsed.data : null)
          }}
        >
          <option value="">—</option>
          {TimeframeSchema.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
      )}
    </Field>
  )
}

interface MoneyFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  autoFocus?: boolean
  /**
   * A line outside the field that also describes it — the result form's one sentence under both boxes saying which
   * figure they want (14f, D-223). Added to the field's own hint and error, never instead of them.
   */
  describedBy?: string
}

/**
 * Money as text, always.
 *
 * A `type="number"` input would hand back a float and put `parseFloat` on the path money takes
 * into the app — the one thing CLAUDE.md rule 1 forbids. What leaves this field is a string, and
 * the only thing that turns it into a number is `parseMoneyToMinor` (D-022).
 *
 * **The hint says what the parser accepts** (11d): whole amounts and up to two decimals. It used to say
 * "Two decimals", under a box that took `20000` — a hint describing a rule the field does not enforce
 * is one more place the screen disagrees with the app.
 */
export function MoneyField({ label, value, onChange, error, autoFocus = false, describedBy: alsoDescribedBy }: MoneyFieldProps) {
  const words = useWords(CARDS_WORDS).fields

  return (
    <Field label={label} hint={words.moneyHint} {...(error !== undefined ? { error } : {})}>
      {({ id, describedBy, invalid }) => (
        <TextInput
          id={id}
          aria-describedby={[describedBy, alsoDescribedBy].filter((part) => part !== undefined).join(' ') || undefined}
          invalid={invalid}
          inputMode="decimal"
          dir="ltr"
          value={value}
          placeholder="0.00"
          autoFocus={autoFocus}
          onChange={(event) => { onChange(event.target.value) }}
        />
      )}
    </Field>
  )
}
