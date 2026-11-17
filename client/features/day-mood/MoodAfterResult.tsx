import { useState } from 'react'

import { MOODS, type Mood } from '../../../shared/schemas/day-mood.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useToast } from '../../design/index.ts'
import { useDayRules } from '../day-rules/dayRules.ts'
import { setDayMood } from './api.ts'
import { DAY_MOOD_WORDS } from './locale/index.ts'
import { MoodIcon } from './moods.tsx'
import { useDayMoods } from './useDayMoods.ts'
import styles from './MoodAfterResult.module.css'

/**
 * **«حالت الان؟» — under a result that closed a position** (GREEN-2 item 2b, D-669): the eight moods as one-press
 * buttons, optional. A mood set at or after the close answers it — this one or the header's — and the line then names
 * that mood, nothing more. Only today's results ask: a mood is set on the current day alone (D-613). No table of its
 * own: a press is a `day_moods` row like the header's. A press that fails says so in a toast (D-818).
 */
export function MoodAfterResult({ accountId, day, closedAt }: { accountId: string; day: string; closedAt: string }) {
  const today = useDayRules(accountId)?.day ?? null
  return today !== day ? null : <Asking accountId={accountId} day={day} closedAt={closedAt} />
}

function Asking({ accountId, day, closedAt }: { accountId: string; day: string; closedAt: string }) {
  const words = useWords(DAY_MOOD_WORDS)
  const moods = useDayMoods(accountId, day)
  const [saving, setSaving] = useState(false)
  const say = useToast()
  if (moods.data === null || moods.data.refused !== null) return null

  const answer = moods.data.rows.find((row) => Date.parse(row.at) >= Date.parse(closedAt)) ?? null
  if (answer !== null) {
    return (
      <p className={styles.line} data-mood-after="answered" data-day-mood={answer.mood}>
        <MoodIcon mood={answer.mood} /> <span>{words.names[answer.mood]}</span>
      </p>
    )
  }

  async function pick(mood: Mood): Promise<void> {
    setSaving(true)
    try {
      // Any mood answers — the one in force included: the row at this minute is the answer (UX-9 item 2).
      await setDayMood(accountId, day, { mood, note: '', from: 'result' })
    } catch {
      say({ key: 'day-mood', tone: 'error', text: words.saveError })
    }
    setSaving(false)
  }

  return (
    <div className={styles.line} role="group" aria-label={words.afterResult} data-mood-after="asking">
      <span className={styles.ask}>{words.afterResult}</span>
      {MOODS.map((mood) => (
        <button key={mood} type="button" className={styles.choice} disabled={saving} title={words.names[mood]} aria-label={words.names[mood]}
          onClick={() => { void pick(mood) }} data-mood-after-choice={mood}>
          <MoodIcon mood={mood} />
        </button>
      ))}
    </div>
  )
}
