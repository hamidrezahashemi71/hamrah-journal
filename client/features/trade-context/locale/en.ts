/**
 * **A #trade's five context questions, after it opens** (SMB7-B, D-935, D-936) — `FARSI_COPY_REVIEW.md` §114, PROPOSED.
 * "Context" names these five alone since the rename (D-934): what the journal called the day's context is its
 * structure. Holden's questions (`reviews/MENTOR_NOTES_SMB_7mistakes.md`), worded so «بله» is the healthy side (R2).
 */
const en = {
  offer: 'This trade’s context — 5 questions',
  start: 'Start',
  /** A draft he left half answered: the same flow, from his next question. */
  resume: 'Continue',
  skip: 'Skip',
  progress: (n: number, of: number): string => `Question ${String(n)} of ${String(of)}`,
  questions: {
    fresh_move: { ask: 'Is this the second day of a move driven by fresh information — not the seventh day of an extended rally?', short: 'fresh move' },
    volume: { ask: 'Is trading volume expanding?', short: 'volume' },
    institutions: { ask: 'Is institutional participation increasing?', short: 'institutions' },
    catalyst: { ask: 'Is the price action supported by meaningful market catalysts?', short: 'catalyst' },
    strength: { ask: 'Is the current move showing strength — not signs of exhaustion?', short: 'strength' },
  },
  answers: { YES: 'Yes', NO: 'No', UNKNOWN: 'Don’t know' },
  /** The keys, once under the answers — `back` the arrow that steps back on this page (`backArrowOf`), as the read screen's. */
  keys: (back: string): string => `1 yes · 2 no · 3 don’t know · ${back} back · Esc later`,
  saved: 'Context recorded.',
  skipped: 'Context skipped.',
  saveError: 'Not saved — your answers are kept; try again.',
  already: 'Already answered — the first answers stand.',
  /** The one read-only line on the card, once answered. */
  line: {
    label: 'Context:',
    answer: { YES: 'yes', NO: 'no', UNKNOWN: 'don’t know', SKIPPED: 'skipped' },
    allSkipped: 'Context: skipped',
  },
}

export default en
