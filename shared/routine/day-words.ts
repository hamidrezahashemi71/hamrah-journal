import type { SkippableStep, Strength } from '../schemas/day-routine.ts'

/**
 * **The words day.md writes for the day's routine row** (SMB7-C, S8) — FARSI_COPY_REVIEW §116, PROPOSED. Stored text in
 * an export, his language, like `PREP_DAY_FA` (`shared/prep/card-words.ts`); English headings with his Farsi, the house
 * style. Times are his clock's, Latin (UX rule 5). «تأیید پرپ» and «آیین پیش‌بازار» are MARKET_PREP's own words.
 */
export const ROUTINE_DAY_FA = {
  heading: '## Routine (آیین پیش‌بازار)',
  confirmed: (time: string): string => `تأیید پرپ: ${time}`,
  notConfirmed: 'تأیید پرپ: نه',
  finished: (time: string): string => `آیین پیش‌بازار: انجام شد ${time}`,
  notFinished: 'آیین پیش‌بازار: نه',
  strength: { STRONG: 'قدرت روز: قوی', WEAK: 'قدرت روز: ضعیف' } satisfies Record<Strength, string>,
  skipped: (steps: string): string => `رد شده: ${steps}`,
  step: { MORNING: 'کارت صبح', SILENCE: 'پنج دقیقه سکوت' } satisfies Record<SkippableStep, string>,
} as const
