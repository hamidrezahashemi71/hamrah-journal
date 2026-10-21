import { MOOD_LABELS } from '../../../../shared/day-mood/labels.ts'
import type { Mood } from '../../../../shared/schemas/day-mood.ts'

const names = Object.fromEntries(Object.entries(MOOD_LABELS).map(([mood, label]) => [mood, label.en])) as Readonly<Record<Mood, string>>

/**
 * «حال و هوا» in the header (FIELD-1F, D-612…D-615) — `FARSI_COPY_REVIEW.md` §73, **APPROVED by the owner, 2026-10-18** (his rulings, D-620). The eight names are
 * the owner's words and live in `shared/day-mood/labels.ts`, which day.md reads too. Times stay Latin digits; his note
 * is his own words.
 */
const en = {
  title: 'Mood',
  names,
  unset: 'Not recorded',
  /** §79 (GREEN-2): the chip on the day that takes a mood and has none yet. */
  unsetToday: 'Today’s mood not recorded',
  /** §79 (GREEN-2): the one-click picker under a result that closed a position. */
  afterResult: 'How are you now?',
  /** The chip's tooltip and accessible name: the mood in force, and what a press does. */
  chip: (name: string): string => `Mood: ${name} — press to change`,
  chipReadOnly: (name: string): string => `Mood: ${name}`,
  pick: 'How are you feeling right now?',
  note: 'Note (optional) — after typing it, pick your mood',
  /** The owner's words (plan dialog Q3): a note beside the mood already in force is not saved. */
  noteOnlyWithChange: 'A note is saved only when the mood changes',
  pastDay: 'Only the current day’s mood can be set.',
  noClock: 'Not yet: the broker’s clock has not been measured for this account.',
  saveError: 'Not saved — try again.',
}

export default en
