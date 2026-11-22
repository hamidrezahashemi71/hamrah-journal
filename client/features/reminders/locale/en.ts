/** «یادآور» on a #note (FIELD-1C) — `FARSI_COPY_REVIEW.md` §70, PROPOSED. */
const en = {
  /** The card's button, and the dialog's title. */
  button: 'Reminder',
  buttonHint: 'Be reminded of this note later — in this browser, on Telegram, or both.',
  title: 'Reminder',
  on: 'Remind me',
  date: 'Date',
  time: 'Time',
  timeHint: '24-hour, like 14:30 — your own clock.',
  repeat: 'Repeat',
  repeats: { none: 'Once', daily: 'Every day', weekdays: 'Weekdays (Mon–Fri)' },
  channels: 'Remind me by',
  browser: 'Browser notification',
  telegram: 'Telegram',
  browserNote: 'A browser notification comes only while the journal is open in this browser.',
  browserDenied: 'This browser does not allow notifications, so only Telegram can remind you of it.',
  problem: {
    time: 'Enter a date and a time like 14:30.',
    past: 'That time has passed — choose a later one.',
    channel: 'Choose at least one: the browser or Telegram.',
  },
  save: 'Save',
  saving: 'Saving…',
  remove: 'Remove the reminder',
  error: 'The reminder was not saved.',
  /** The sidebar's list. */
  list: 'Reminders',
  empty: 'No reminders. On a note, press «Reminder».',
  snooze: '10 min later',
  /** He has seen it: kept, hidden, never rings again — the stored `status` stays `done` (UX-11 item 27, §143, APPROVED 2026-11-22). */
  done: 'Seen',
  late: 'late',
  unsent: 'not sent to Telegram',
  /** On the note's header: the bell and when it rings. */
  bell: (when: string): string => `Reminder at ${when}`,
  /** The browser notification's title. */
  notification: 'Hamrah — reminder',
}

export default en
