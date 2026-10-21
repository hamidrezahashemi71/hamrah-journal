import { MOOD_LABELS } from './labels.ts'
import type { AccountType } from '../schemas/primitives.ts'
import type { Mood } from '../schemas/day-mood.ts'

/**
 * **Q1 — a mood that ends the day** (GREEN-2, JOURNAL_REVIEW_FENEFX_96938 §6; D-665). Pure: read by the guard's R29,
 * by the banner every view shows, and by the sizing panel's gate row, so the three can never disagree.
 *
 * **The gate opens on the first row of the day whose mood is one of his `end_moods`, and stays open until the broker
 * day rolls over.** A calmer mood set after it does not close it — his rule: once logged, the day is over. So "the
 * latest mood is one of them", read at every moment of the day, is the same as "any row of the day is", and the first
 * such row is the one named. Rows are in the order he set them (`listDayMoods`); a day's rows are its own day's only.
 */

/** A mood as he set it: the name, and the instant (UTC). */
export interface MoodRow {
  readonly mood: Mood
  readonly at: string
}

/** The row that closed the day, or null while it is open. An empty `endMoods` is the gate switched off. */
export function moodGate(rows: readonly MoodRow[], endMoods: readonly Mood[]): MoodRow | null {
  return rows.find((row) => endMoods.includes(row.mood)) ?? null
}

/** «حریص/FOMO» → «حریص»: the name the banner and the gate row say, before the label's own «/» (§79). */
export function shortMoodName(mood: Mood, language: 'fa' | 'en'): string {
  return MOOD_LABELS[mood][language].split('/')[0] ?? MOOD_LABELS[mood][language]
}

/**
 * **G8 — whether the balance shows during the day** (D-664): his own choice when he made one, else by the account's
 * type — hidden on a PROP account, where the figure feeds the "withdrawal dream" (§2), and shown on any other.
 */
export function balanceShown(balanceIntraday: 0 | 1 | null, accountType: AccountType): boolean {
  return balanceIntraday === null ? accountType !== 'PROP' : balanceIntraday === 1
}
