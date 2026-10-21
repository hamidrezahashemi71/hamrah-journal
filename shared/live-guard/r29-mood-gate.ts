import { moodGate } from '../day-mood/gate.ts'
import { hasFired } from './facts.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R29 — a mood that ends the day** (GREEN-2, Q1; D-665), level 3: the first mood of the broker day that is one of
 * his `end_moods`. **Once a day** — `step` 0, and `alert_events`' unique key is its memory — and a calmer mood set
 * after it neither clears it nor fires it again: the day is over (`moodGate`). It warns; nothing is blocked.
 *
 * Its facts are the journal's own (`day_moods`), never MetaTrader's, so it is never "not judged".
 */
export const r29MoodGate: GuardRule = {
  id: 'R29',
  judge({ facts, fired }) {
    const gate = moodGate(facts.moods, facts.settings.end_moods)
    if (gate === null || hasFired(fired, 'R29', '', 0)) return []
    return [{ rule: 'R29', level: 3, subject: '', step: 0, measured: { mood: gate.mood, mood_at: gate.at } }]
  },
}
