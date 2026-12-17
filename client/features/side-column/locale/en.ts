/**
 * The day page's three columns, each hidden and shown by his press (COL-HIDE-1, D-1206) — `FARSI_COPY_REVIEW.md` §176,
 * APPROVED 2026-12-17. The names are the columns' as he marked them: the clock before the day, the day, the side column after it.
 */
const en = {
  /** A shown column's control, at its head. */
  hide: 'Hide this column',
  /** A hidden column's strip. */
  show: (name: string): string => `Show the ${name} column`,
  names: { clock: 'clock', day: 'day', side: 'side' },
}

export default en
