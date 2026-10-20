/**
 * The trading sessions beside the day, and on a narrow screen under the header (FIELD-3) — `FARSI_COPY_REVIEW.md` §76,
 * PROPOSED. Figures are Latin in both languages; a countdown is built from integers, never through a locale.
 */
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

const en = {
  title: 'Trading sessions',
  names: {
    sydney: 'Sydney',
    tokyo: 'Tokyo',
    london: 'London',
    new_york: 'New York',
    london_new_york: 'London/New York overlap',
  },
  /** An active session's time left: «2 h 17 min», or «17 min» under an hour. */
  left: (hours: number, minutes: number): string => (hours > 0 ? `${String(hours)} h ${String(minutes)} min` : `${String(minutes)} min`),
  /** An upcoming session's start on his clock; a weekday before it when it is more than a day away. */
  starts: (time: string, weekday: number | null): string => (weekday === null ? `starts ${time}` : `starts ${WEEKDAYS[weekday] ?? ''} ${time}`),
  closed: 'Market closed',
  close: 'Fold the trading sessions',
  rail: (active: number): string => `Trading sessions — ${String(active)} open. Press to open.`,
  /** Settings → «سشن‌ها»: one line per session, shown in its line's tooltip. */
  settings: {
    title: 'Sessions',
    intro: 'A short note for each session — shown when you point at its line beside the day.',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved.',
    saveError: 'Not saved.',
    loadError: 'The notes could not be read.',
  },
}

export default en
