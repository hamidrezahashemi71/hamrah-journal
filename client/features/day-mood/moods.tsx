import type { Mood } from '../../../shared/schemas/day-mood.ts'
import { Icon, type IconName } from '../../design/icons/index.ts'
import styles from './moods.module.css'

/**
 * **The eight moods' looks — one table, the only place that knows them** (FIELD-1F, D-615; scope-warden: no
 * `switch (mood)` anywhere else). Each is a drawing of the pack (`design/icons`, ICON-1, D-1049) and a tone.
 *
 * Tones (`--mood-*`, tokens.css): **steady** for calm and confident, **heated** for impatient, greedy and angry — one
 * tone for all three (owner's answer Q8: the icon tells them apart) — and **low** for hesitant, tired and bored.
 */
export type MoodTone = 'steady' | 'heated' | 'low'

export const MOOD_LOOKS: Readonly<Record<Mood, { readonly tone: MoodTone; readonly drawing: IconName }>> = {
  // آرام/متمرکز — a target: two rings and its centre.
  CALM: { tone: 'steady', drawing: 'target' },
  // مطمئن — a shield with a tick.
  CONFIDENT: { tone: 'steady', drawing: 'shieldCheck' },
  // بی‌قرار/عجول — fast-forward: two chevrons pressing on.
  IMPATIENT: { tone: 'heated', drawing: 'fastForward' },
  // مردد/ترسیده — a question in a circle.
  HESITANT: { tone: 'low', drawing: 'questionCircle' },
  // حریص/FOMO — an arrow chasing the price up.
  GREEDY: { tone: 'heated', drawing: 'chaseUp' },
  // عصبانی/انتقام‌جو — a flame.
  ANGRY: { tone: 'heated', drawing: 'flame' },
  // خسته — a battery nearly empty.
  TIRED: { tone: 'low', drawing: 'batteryLow' },
  // بی‌حوصله — a face with a flat mouth.
  BORED: { tone: 'low', drawing: 'faceFlat' },
}

/** A mood's drawing at 14 px, in its tone wherever it is drawn; `aria-hidden`, since the words always name it. */
export function MoodIcon({ mood }: { mood: Mood }) {
  return <Icon name={MOOD_LOOKS[mood].drawing} size="glyph" className={`${styles.icon} ${styles[MOOD_LOOKS[mood].tone]}`} data-mood-icon={mood} />
}
