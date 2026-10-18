import { useId } from 'react'

import type { ReminderRepeat } from '../../../shared/schemas/reminder.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Field, TextInput } from '../../design/index.ts'
import { normaliseTimeInput } from '../cards/time.ts'
import type { DraftProblem, ReminderDraft } from './draft.ts'
import { REMINDER_WORDS } from './locale/index.ts'
import type { Permission } from './notifier.ts'
import styles from './Reminders.module.css'

const REPEATS: readonly ReminderRepeat[] = ['none', 'daily', 'weekdays']

/**
 * **«یادآور»'s fields** (FIELD-1C) — in a #note's form and in the card's reminder dialog alike. A date and a 24-hour
 * time on his own clock (a text box, as the card's own time is, so no AM/PM ever shows), how often, and where it
 * rings: the browser, Telegram, or both — both by default.
 *
 * `toggle` is the form's variant: there the reminder is off until he ticks «یادآوری شود», and the rest shows once he
 * does. The dialog has no tick: opening it is the choice.
 */
export function ReminderFields({ draft, onChange, problem, permission, toggle }: {
  draft: ReminderDraft
  onChange: (next: ReminderDraft) => void
  problem: DraftProblem | null
  /** The browser's answer so far — a denied one is said under the channel. */
  permission: Permission
  toggle: 'shown' | 'none'
}) {
  const words = useWords(REMINDER_WORDS)
  // Every tick and choice named by its own label (`htmlFor`), as the card form's other fields are.
  const id = useId()
  const change = (next: Partial<ReminderDraft>): void => { onChange({ ...draft, ...next }) }

  return (
    <fieldset className={styles.fields} data-reminder-fields>
      {toggle === 'shown' && (
        <span className={styles.tick}>
          <input id={`${id}-on`} type="checkbox" checked={draft.on} data-reminder-on onChange={(event) => { change({ on: event.target.checked }) }} />
          <label htmlFor={`${id}-on`}>{words.on}</label>
        </span>
      )}
      {(toggle === 'none' || draft.on) && (
        <>
          <div className={styles.when}>
            <Field label={words.date}>
              {({ id }) => (
                <TextInput id={id} type="date" dir="ltr" value={draft.date} data-reminder-date onChange={(event) => { change({ date: event.target.value }) }} />
              )}
            </Field>
            <Field label={words.time} hint={words.timeHint}>
              {({ id, describedBy }) => (
                <TextInput id={id} aria-describedby={describedBy} type="text" inputMode="numeric" dir="ltr" autoComplete="off" value={draft.time} data-reminder-time
                  onChange={(event) => { change({ time: event.target.value }) }} onBlur={(event) => { change({ time: normaliseTimeInput(event.target.value) }) }} />
              )}
            </Field>
          </div>
          <fieldset className={styles.choices}>
            <legend>{words.repeat}</legend>
            {REPEATS.map((repeat) => (
              <span key={repeat} className={styles.tick}>
                <input id={`${id}-${repeat}`} type="radio" name={`${id}-repeat`} value={repeat} checked={draft.repeat === repeat} data-reminder-repeat={repeat} onChange={() => { change({ repeat }) }} />
                <label htmlFor={`${id}-${repeat}`}>{words.repeats[repeat]}</label>
              </span>
            ))}
          </fieldset>
          <fieldset className={styles.choices}>
            <legend>{words.channels}</legend>
            <span className={styles.tick}>
              <input id={`${id}-browser`} type="checkbox" checked={draft.browser} data-reminder-browser onChange={(event) => { change({ browser: event.target.checked }) }} />
              <label htmlFor={`${id}-browser`}>{words.browser}</label>
            </span>
            <span className={styles.tick}>
              <input id={`${id}-telegram`} type="checkbox" checked={draft.telegram} data-reminder-telegram onChange={(event) => { change({ telegram: event.target.checked }) }} />
              <label htmlFor={`${id}-telegram`}>{words.telegram}</label>
            </span>
          </fieldset>
          {draft.browser && (
            <p className={styles.note} data-reminder-browser-note={permission}>{permission === 'denied' || permission === 'unsupported' ? words.browserDenied : words.browserNote}</p>
          )}
          {problem !== null && <p className={styles.problem} role="alert" data-reminder-problem={problem}>{words.problem[problem]}</p>}
        </>
      )}
    </fieldset>
  )
}
