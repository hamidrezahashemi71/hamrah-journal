import type { ReactNode } from 'react'

import type { Mood } from '../../../shared/schemas/day-mood.ts'
import styles from './moods.module.css'

/**
 * **The eight moods' looks — one table, the only place that knows them** (FIELD-1F, D-615; scope-warden: no
 * `switch (mood)` anywhere else). Each is a drawing and a tone. The app has no icon set — every icon is drawn where it
 * is used, stroked in `currentColor` (`ThemeIcon`, `BellIcon`; D-441 rules out an icon dependency) — so these are eight
 * small drawings of the same kind.
 *
 * Tones (`--mood-*`, tokens.css): **steady** for calm and confident, **heated** for impatient, greedy and angry — one
 * tone for all three (owner's answer Q8: the icon tells them apart) — and **low** for hesitant, tired and bored.
 */
export type MoodTone = 'steady' | 'heated' | 'low'

export const MOOD_LOOKS: Readonly<Record<Mood, { readonly tone: MoodTone; readonly drawing: ReactNode }>> = {
  // آرام/متمرکز — a target: two rings and its centre.
  CALM: { tone: 'steady', drawing: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></> },
  // مطمئن — a shield with a tick.
  CONFIDENT: { tone: 'steady', drawing: <><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></> },
  // بی‌قرار/عجول — fast-forward: two chevrons pressing on.
  IMPATIENT: { tone: 'heated', drawing: <><path d="m5 6 6 6-6 6" /><path d="m13 6 6 6-6 6" /></> },
  // مردد/ترسیده — a question in a circle.
  HESITANT: { tone: 'low', drawing: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6" /><path d="M12 17h.01" /></> },
  // حریص/FOMO — an arrow chasing the price up.
  GREEDY: { tone: 'heated', drawing: <><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></> },
  // عصبانی/انتقام‌جو — a flame.
  ANGRY: { tone: 'heated', drawing: <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5.5 1-8.5Z" /> },
  // خسته — a battery nearly empty.
  TIRED: { tone: 'low', drawing: <><rect x="3" y="8" width="16" height="9" rx="2" /><path d="M21 11v3" /><path d="M6 11v3" /></> },
  // بی‌حوصله — a face with a flat mouth.
  BORED: { tone: 'low', drawing: <><circle cx="12" cy="12" r="9" /><path d="M8.5 15h7" /><path d="M9 9.5h.01M15 9.5h.01" /></> },
}

/** A mood's drawing at 14 px, in its tone wherever it is drawn; `aria-hidden`, since the words always name it. */
export function MoodIcon({ mood }: { mood: Mood }) {
  return (
    <svg className={`${styles.icon} ${styles[MOOD_LOOKS[mood].tone]}`} viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-mood-icon={mood}>
      {MOOD_LOOKS[mood].drawing}
    </svg>
  )
}
