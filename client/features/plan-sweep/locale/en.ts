/**
 * Yesterday's open plans (PLAN-SWEEP) — `FARSI_COPY_REVIEW.md` §82, APPROVED with the EXEC-1 plan (2026-10-23); its Q2 («نگه دار») is open. The dialog the day's first open shows, its
 * header chip, and the line a plan the AUTO mode decided carries.
 */
const words = {
  title: 'Yesterday’s open plans',
  intro: 'A plan belongs to its day. Decide each one before today starts — none of them can be sent to MetaTrader today.',
  chip: (n: number) => `${String(n)} of yesterday’s plans`,
  choices: { WITHDRAWN: 'Withdraw', MISSED: 'Missed', KEPT: 'Keep open (today only — not sendable)' },
  choiceLabel: 'What became of it',
  save: 'Save',
  later: 'Decide later',
  side: { LONG: 'Buy', SHORT: 'Sell' },
  levels: (entry: string, stop: string, target: string) => `entry ${entry} · stop ${stop} · target ${target}`,
  unknown: '—',
  day: (day: string) => `from ${day}`,
  auto: { WITHDRAWN: 'Withdrawn automatically — Settings', MISSED: 'Marked missed automatically — Settings' },
}

export default words
