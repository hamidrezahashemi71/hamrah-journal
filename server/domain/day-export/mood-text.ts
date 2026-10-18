import { MOOD_LABELS } from '../../../shared/day-mood/labels.ts'
import type { DayContext } from '../../../shared/schemas/day-context.ts'
import type { DayMood, Mood } from '../../../shared/schemas/day-mood.ts'
import type { StoredDayFacts } from '../../../shared/schemas/day-review.ts'

/**
 * **day.md's header lines: the day's moods and its context's sequence** (FIELD-1F, D-616). English, as every heading
 * of the file (D-542), with the owner's Farsi in brackets: `## Mood (حال و هوا)`, `- 09:12 · impatient (بی‌قرار/عجول) —
 * note: …`. Times on his own clock (`localTime`, `YYYY-MM-DD HH:MM`), cut to the minute — the file is one day's.
 */
type LocalTime = (at: string) => string

const clock = (localTime: LocalTime, at: string): string => localTime(at).slice(-5)

/** `impatient (بی‌قرار/عجول)`: the value as the table holds it, lower case, and his word. */
export const moodName = (mood: Mood): string => `${mood.toLowerCase()} (${MOOD_LABELS[mood].fa})`

/** «حال و هوا» — every mood of the day in the order he set them, or that he set none. */
export function moodSection(moods: readonly Pick<DayMood, 'mood' | 'at' | 'note'>[], localTime: LocalTime): string[] {
  if (moods.length === 0) return ['## Mood (حال و هوا)', '', 'Not recorded (ثبت نشده): he set no mood this day.', '']
  return [
    '## Mood (حال و هوا)',
    '',
    `Every change he set, in order (n=${String(moods.length)}):`,
    '',
    ...moods.map(({ mood, at, note }) => `- ${clock(localTime, at)} · ${moodName(mood)}${note === null ? '' : ` — note: ${note}`}`),
    '',
  ]
}

/** `Sequence: down 08:10 → range 09:43` — the context's calls on one line, at his time (owner's answer Q5). */
export function sequenceLine(calls: readonly Pick<DayContext, 'context' | 'set_at'>[], words: Readonly<Record<DayContext['context'], string>>, localTime: LocalTime): string {
  return `Sequence: ${calls.map((call) => `${words[call.context]} ${clock(localTime, call.set_at)}`).join(' → ')}`
}

/** The frozen facts' mood line — v5 (FIELD-1F) froze it, and an older snapshot says nothing of one. */
export function moodFactLines(facts: StoredDayFacts): string[] {
  if (!('mood' in facts)) return []
  const { changes } = facts.mood
  return [`- Mood: ${changes.length === 0 ? 'not recorded' : changes.map((change) => change.mood.toLowerCase()).join(' → ')} (changes n=${String(changes.length)}).`]
}
