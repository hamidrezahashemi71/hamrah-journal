/**
 * **His two answers to a tip, and the close** (MENTOR-1B) — one table for the page's tip card and the rotation's window,
 * so the two never name an answer differently. «به‌دردبخور بود» and «الان نه» are the spec's own (§5's tip card),
 * «بستن» the deletion strip's (§21); `FARSI_COPY_REVIEW.md` §112, APPROVED 2026-11-03.
 */
export const TIP_ANSWER_WORDS = {
  fa: { useful: 'به‌دردبخور بود', notNow: 'الان نه', close: 'بستن' },
  en: { useful: 'Useful', notNow: 'Not now', close: 'Close' },
} as const

/**
 * **A notice window's one press** (DESK-NOTIFY-1, D-1095) — it opens this journal on the notice's day, nothing else (a new
 * shadow signal's window, DESK-NOTIFY-1B). English is the source (O4); the Farsi is `FARSI_COPY_REVIEW.md` §150 row 16,
 * APPROVED 2026-11-24.
 */
export const DESK_OPEN_WORDS = {
  fa: 'باز کردن ژورنال',
  en: 'Open the journal',
} as const
