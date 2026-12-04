import { TIP_ANSWER_WORDS } from '../../../../shared/tips/words.ts'

/**
 * The mentor's tips (MENTOR-1B) — `FARSI_COPY_REVIEW.md` §112, APPROVED 2026-11-03. A reason's name is `TIP_REASON_LABELS`'
 * (`shared/tips/reasons.ts`), and the two answers and the close are `TIP_ANSWER_WORDS`', the window's too — not here.
 */
const en = {
  /** The tip's name for a screen reader: an aside, the mentor's voice. */
  label: "The mentor's tip",
  /** Spec §5's line under a tip: why it is shown now. */
  why: (reason: string): string => `Why now: ${reason}`,
  useful: TIP_ANSWER_WORDS.en.useful,
  notNow: TIP_ANSWER_WORDS.en.notNow,
  /** A tip answered — spec §5: it collapses to one line. */
  answered: 'Noted',
  /** Spec §5's link to the library. */
  allLessons: 'All lessons',
  answerError: 'The answer was not saved',
  /** The side column's box: the day's tips he marked useful (SMB7 item 3). */
  liked: {
    title: "Today's useful tips",
    close: "Fold today's useful tips",
    rail: "Today's useful tips",
    empty: 'None yet — a tip you mark useful collects here for the day.',
  },
  /** Settings → «ژورنال» → «نکته‌ها». */
  settings: {
    title: 'Tips',
    maxPerDay: 'Most tips a day',
    maxPerDayHint: '0 turns them off. «End-of-day mood» and «Second loss today» always come.',
    repeatGap: 'Days before a lesson repeats',
    windowSeconds: "Seconds the tip's window stays",
    desktop: "The mentor's tip in a window in the screen's corner",
    desktopHint: 'At random times, after you first open the journal that day; never while a dialog of the journal is open.',
    /** Its speaker's tooltip, on and off (DESK-NOTIFY-1B, §150 row 11, D-1137). */
    desktopOn: 'On — the mentor’s window comes at its times. Press to turn it off.',
    desktopOff: 'Off — no window. Press to turn it on.',
    machine: "These are this computer's settings — not in a backup. Tips are never sent to Telegram.",
    loadError: 'The tips’ settings were not read.',
    saveError: 'The tips’ settings were not saved',
    error: (min: number, max: number): string => `A whole number from ${String(min)} to ${String(max)}.`,
  },
  /** The frozen review block — spec §5. */
  review: {
    title: "Today's tips",
    none: 'No tip was shown that day.',
    answers: { USEFUL: TIP_ANSWER_WORDS.en.useful, NOT_NOW: TIP_ANSWER_WORDS.en.notNow, none: 'not answered' },
  },
  /** «درس‌ها»'s counts (R3) and the wait for T2 (R2). */
  lessons: {
    week: (shown: number, useful: number, notNow: number): string => `This week: ${String(shown)} tips · ${String(useful)} useful · ${String(notNow)} not now`,
    row: (shown: number, useful: number): string => `shown ${String(shown)} · useful ${String(useful)}`,
    waiting: 'Tips begin once T2 is active — «Do not look at your P&L during an active trade».',
  },
}

export default en
