/**
 * «فهرست انتظار» — the waiting list beside the day, and its line on a narrow screen (WAIT-1) — `FARSI_COPY_REVIEW.md`
 * §90, PROPOSED. Calm on purpose (owner's brief): no count of what is left, nothing that hurries. Figures are Latin.
 */
const en = {
  title: 'Waiting list',
  close: 'Fold the waiting list',
  rail: 'Waiting list. Press to open.',
  /** Said once, when the box opens by itself after ten quiet minutes. */
  idle: 'Waiting time — take the top task',
  /** A task's minutes: «15′». */
  minutes: (minutes: number): string => `${String(minutes)}′`,
  kinds: { PROJECT: 'project', STUDY: 'study', BODY: 'body', LIFE: 'life', NONE: 'no kind' },
  start: 'Start',
  remind: 'Remind me at the end',
  done: 'Done',
  skip: 'Skip',
  /** The task under way: its minutes left, and when they are up. */
  left: (minutes: number): string => `${String(minutes)}′ left`,
  timeUp: 'Time is up',
  empty: 'Nothing on the list. Add a short task away from the chart.',
  add: 'Add',
  edit: 'Edit',
  delete: 'Delete',
  form: {
    title: 'Task',
    note: 'Note',
    kind: 'Kind',
    minutes: 'Minutes',
    save: 'Save',
    cancel: 'Cancel',
    tooLong: 'At most 80 characters.',
    blank: 'Write the task.',
  },
  confirmDelete: 'Delete this task?',
  /** Rule 6: its reminders, done ones too, go with it — counted; and said when they could not be counted. */
  reminders: (count: number): string => `Its ${String(count)} ${count === 1 ? 'reminder goes' : 'reminders go'} with it.`,
  countError: 'What goes with it could not be counted.',
  keep: 'Keep',
  /** The drag handle's label. */
  move: 'Drag to move',
  /** The narrow screen's line starts so: «Waiting: <top task> · 15′». */
  stripLabel: 'Waiting:',
  /** The day review's fact (v12): «Waiting tasks done: 3 (40 min)». */
  review: {
    label: 'Waiting tasks done',
    line: (count: number, minutes: number): string => `${String(count)} (${String(minutes)} min)`,
  },
  loadError: 'The waiting list was not read.',
  saveError: 'Not saved.',
}

export default en
