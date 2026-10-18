import type { Mood } from '../schemas/day-mood.ts'

/**
 * **The eight moods' names — the owner's words** (FIELD-1F brief, `FARSI_COPY_REVIEW.md` §73). One table, read by the
 * header (`client/features/day-mood/locale`) and by `day.md` (the server cannot import the client's words, D-606), so
 * the two can never name a mood differently. `en` is the app's English; day.md writes the value in lower case, then
 * the Farsi in brackets (owner's answer Q5, D-542's English headings).
 */
export const MOOD_LABELS: Readonly<Record<Mood, { readonly fa: string; readonly en: string }>> = {
  CALM: { fa: 'آرام/متمرکز', en: 'Calm/focused' },
  CONFIDENT: { fa: 'مطمئن', en: 'Confident' },
  IMPATIENT: { fa: 'بی‌قرار/عجول', en: 'Restless/impatient' },
  HESITANT: { fa: 'مردد/ترسیده', en: 'Hesitant/afraid' },
  GREEDY: { fa: 'حریص/FOMO', en: 'Greedy/FOMO' },
  ANGRY: { fa: 'عصبانی/انتقام‌جو', en: 'Angry/revenge' },
  TIRED: { fa: 'خسته', en: 'Tired' },
  BORED: { fa: 'بی‌حوصله', en: 'Bored' },
}
