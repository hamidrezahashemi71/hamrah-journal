import type { KindWords } from '../../types.ts'

/** `#live` (LIVE-1) — `FARSI_COPY_REVIEW.md` §110, APPROVED 2026-11-03. */
const words = {
  label: 'Mid-trade',
  note: 'Note',
  locked: 'Its time and its trade are the moment the journal filed; the text is yours.',
} satisfies KindWords & Record<string, string>

export default words
