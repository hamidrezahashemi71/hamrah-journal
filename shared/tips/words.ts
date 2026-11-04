/**
 * **His two answers to a tip, and the close** (MENTOR-1B) — one table for the page's tip card and the rotation's window,
 * so the two never name an answer differently. «به‌دردبخور بود» and «الان نه» are the spec's own (§5's tip card),
 * «بستن» the deletion strip's (§21); `FARSI_COPY_REVIEW.md` §112, APPROVED 2026-11-03.
 */
export const TIP_ANSWER_WORDS = {
  fa: { useful: 'به‌دردبخور بود', notNow: 'الان نه', close: 'بستن' },
  en: { useful: 'Useful', notNow: 'Not now', close: 'Close' },
} as const
