import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Button, Field, TextInput } from '../../design/index.ts'
import { CARDS_WORDS } from './locale/index.ts'
import { openingOf, useTextFirst, whenPairs, whenShown, type WhenOpening } from './smallWindow.ts'
import { clockNowOn, normaliseTimeInput } from './time.ts'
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
 * read as one datetime split in half — and that misreading is the defect. In Farsi "Happened on" is
 * `زمان وقوع`, an instant, never `تاریخ` — the owner's correction, for exactly this reason (D-162).
 *
 * All three boxes are `dir="ltr"`: a date and a clock time are figures, and in a right-to-left page an
 * `auto` box starts empty on the right and jumps left on the first digit (PHASE3 spec §3, D-155).
 *
 * **In a small window, a form whose text comes first folds them to ONE line** (UX-13 item 11-1, his Q2 = B; D-1172) —
 * `WhenLine`: each as a labelled value, «Happened on» beside Day whenever the card has an instant (so the line never hides
 * what the boxes would show), and one press that opens the boxes in place. A refused time opens them by itself; opened,
 * they stay open for the rest of the form's life (`openingOf`) — and no hidden `required` box can stand between him and a
 * save. `data-small-order` tells the form's stylesheet which order it is in, folded or open, so the layout holds while he
 * edits.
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
  /**
   * What **Now** (14c, D-211) needs and nothing else reads: the date the instant carries (the tab on a new card, the
   * Happened-on box on an edit) and the card's stored instant, whose offset an edit keeps. The button is offered only
   * while both agree with this machine's now — see `clockNowOn` — and it writes the time box alone, never a date.
   */
  clock: { date: string; previous: string | undefined }
}

export function CardWhenFields({
  day,
  onDayChange,
  instantDate,
  onInstantDateChange,
  time,
  onTimeChange,
  timeError,
  clock,
}: CardWhenFieldsProps) {
  const words = useWords(CARDS_WORDS).when
  const textFirst = useTextFirst()
  const [opened, setOpened] = useState<WhenOpening>(null)
  const opening = openingOf(opened, timeError)
  // Latched while rendering, as React adjusts state to a prop — no effect, no folded frame drawn first.
  if (opening !== opened) setOpened(opening)
  // Asked again at the press, so a form left open across midnight syncs nothing.
  const syncTime = (): void => {
    const now = clockNowOn(clock.date, clock.previous)
    if (now !== null) onTimeChange(now)
  }

  if (whenShown(textFirst, opening) === 'folded') {
    return <WhenLine day={day} instantDate={instantDate} time={time} onOpen={() => { setOpened('press') }} />
  }

  return (
    <div className={styles.when} data-when data-small-order={textFirst ? 'text-first' : undefined}>
      <Field label={words.day} hint={words.dayHint}>
        {({ id, describedBy }) => (
          <TextInput
            id={id}
            aria-describedby={describedBy}
            type="date"
            dir="ltr"
            value={day}
            required
            // Opened by his press: the first box takes the focus, as a press that opens a part of a form gives it.
            autoFocus={opening === 'press'}
            onChange={(event) => { onDayChange(event.target.value) }}
          />
        )}
      </Field>

      {instantDate !== null && (
        <Field label={words.happenedOn} hint={words.happenedOnHint}>
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              type="date"
              dir="ltr"
              value={instantDate}
              required
              onChange={(event) => { onInstantDateChange(event.target.value) }}
            />
          )}
        </Field>
      )}

      {/*
        **24-hour, and therefore a text input rather than `type="time"`** (Part 2 §12).

        `<input type="time">` takes its 12-/24-hour display from the browser's UI *locale*; there is
        no attribute that overrides it, and `lang` does not reliably reach it either. So on an en-US
        machine it renders an AM/PM control, which the specification forbids outright — and a journal
        whose times read `2:30 PM` is a journal whose times have to be translated before they can be
        compared to a chart.

        What the native control was doing for us is replaced, not dropped: `normaliseTimeInput`
        accepts `9:30` and `1430` and turns both into `HH:MM`, on blur so the correction is visible.

        **There is deliberately no `pattern`.** The first version had one, and driving the field in a
        browser showed what it cost: `7:5` failed the pattern, so Chrome refused the submit with its
        own *"Please match the requested format"* bubble and our handler never ran — replacing
        `Enter a time as HH:MM — got "7:5"` with a sentence that does not say what was wrong or what
        to type. Two refusal paths, and the less useful one won every time.

        Dropping it loses nothing: `composeOccurredAt` refuses the same values synchronously, before
        any request, and names them. `required` still covers the empty case, where the native message
        is perfectly good.
      */}
      <Field label={words.time} hint={words.timeHint} {...(timeError !== null ? { error: timeError } : {})}>
        {({ id, describedBy, invalid }) => (
          <div className={styles.timeRow}>
            <TextInput
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              type="text"
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              placeholder={words.timePlaceholder}
              value={time}
              required
              // Opened by a refusal: the box the refusal is about takes the focus.
              autoFocus={opening === 'refusal'}
              onChange={(event) => { onTimeChange(event.target.value) }}
              // Normalising on change would fight the typist: `143`, on the way to `1430`, is itself a
              // complete `BARE_DIGITS` match, so it would be rewritten to `01:43` under the caret.
              onBlur={(event) => { onTimeChange(normaliseTimeInput(event.target.value)) }}
            />
            {/* Its own words and no `aria-label`: the box's label stays the only thing named "Time". */}
            {clockNowOn(clock.date, clock.previous) !== null && (
              <Button variant="ghost" size="sm" onClick={syncTime}>
                {words.now}
              </Button>
            )}
          </div>
        )}
      </Field>
    </div>
  )
}

/**
 * **The day and time, folded** (D-1172): one line of labelled values — a `dl`, each name its `dt`, each value its `dd`, the
 * values left to right as their boxes are — and «Change the day and time», a quiet press that opens the boxes in place.
 */
export function WhenLine({ day, instantDate, time, onOpen }: { day: string; instantDate: string | null; time: string; onOpen: () => void }) {
  const words = useWords(CARDS_WORDS).when
  return (
    <div className={styles.when} data-when data-when-folded data-small-order="text-first">
      <dl className={styles.whenLine}>
        {whenPairs(words, day, instantDate, time).map(([name, value]) => (
          <div key={name} className={styles.whenPair}>
            <dt>{name}</dt>
            <dd dir="ltr">{value}</dd>
          </div>
        ))}
      </dl>
      <Button variant="ghost" size="sm" data-when-change onClick={onOpen}>{words.change}</Button>
    </div>
  )
}
