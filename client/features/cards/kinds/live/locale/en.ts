import type { KindWords } from '../../words.ts'

/** `#live` (LIVE-1) — `FARSI_COPY_REVIEW.md` §110, APPROVED 2026-11-03. Its chip reads «Live» (UX-11 item 5, his word). */
const words = {
  name: 'Live',
  label: 'Mid-trade',
  noun: { one: 'live card', other: 'live cards' },
  note: 'Note',
  locked: 'Its time and its trade are the moment the journal filed; the text is yours.',
} satisfies KindWords & Record<string, string | KindWords['noun']>

export default words
