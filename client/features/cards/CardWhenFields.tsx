import { Field, TextInput } from '../../design/index.ts'
import styles from './CardFormFrame.module.css'

/**
 * The two dates and the time every card carries, split out of `CardFormFrame` so that the frame
 * stays about orchestration and this stays about the one thing this codebase has got wrong three
 * times (SPEC.md, "A recurring defect class").
 *
 * **`day` and `occurred_at` are independent.** `day` is the tab a card is filed under; the instant
 * is when it happened, carrying its own offset. They legitimately disagree — an entry written at
 * 00:15 about the New York close belongs on yesterday's tab and still happened after yesterday's
 * 23:30 card. D-024, D-026 and D-045 were each a version of deriving one from the other.
 *
 * Which is why each field says which it is, in its own hint. Without them, "Day" and a time box
 * read as one datetime split in half — and that misreading is the defect.
 */
interface CardWhenFieldsProps {
  day: string
  onDayChange: (day: string) => void
  /**
   * The date of the instant, shown only when editing: a new card's instant is dated by the tab it
   * is written in, which is right by construction, and a third date box on the fast path would be
   * a keystroke charged on every entry the journal exists to make quick (UX rule 9).
   */
  instantDate: string | null
  onInstantDateChange: (date: string) => void
  time: string
  onTimeChange: (time: string) => void
  timeError: string | null
}

export function CardWhenFields({
  day,
  onDayChange,
  instantDate,
  onInstantDateChange,
  time,
  onTimeChange,
  timeError,
}: CardWhenFieldsProps) {
  return (
    <div className={styles.when}>
      <Field label="Day" hint="Which tab it is filed under.">
        {({ id, describedBy }) => (
          <TextInput
            id={id}
            aria-describedby={describedBy}
            type="date"
            value={day}
            required
            onChange={(event) => { onDayChange(event.target.value) }}
          />
        )}
      </Field>

      {instantDate !== null && (
        <Field
          label="Happened on"
          hint="When it actually happened. This is what orders it and moves the balance."
        >
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              type="date"
              value={instantDate}
              required
              onChange={(event) => { onInstantDateChange(event.target.value) }}
            />
          )}
        </Field>
      )}

      <Field label="Time" {...(timeError !== null ? { error: timeError } : {})}>
        {({ id, describedBy, invalid }) => (
          <TextInput
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            type="time"
            value={time}
            required
            onChange={(event) => { onTimeChange(event.target.value) }}
          />
        )}
      </Field>
    </div>
  )
}
