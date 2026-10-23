import type { StoredDayFacts } from '../../../shared/schemas/day-review.ts'
import type { TradeStamps } from '../../../shared/trade-stamps/stamps.ts'
import { moodName } from './mood-text.ts'

/**
 * **A trade's entry stamps in the AI package** (GREEN-1, D-659) — `trades.csv`'s seven cells, `day.md`'s card line, and
 * the frozen v7 line. English with his Farsi word in brackets, as the mood lines are (D-616). Pure.
 *
 * **A stamp that does not exist is an empty cell, and no words** — never a zero: a trade with no plan has no plan age.
 */
export const STAMP_COLUMNS = ['plan_age_min', 'since_last_loss_min', 'trade_no', 'streak_before', 'session', 'minutes_to_ny_open', 'entry_mood'] as const

const num = (value: number | null): string => (value === null ? '' : String(value))

/** The seven cells, in `STAMP_COLUMNS`' order; all empty for a trade the stamps do not cover. */
export function stampCells(stamps: TradeStamps | null): string[] {
  if (stamps === null) return STAMP_COLUMNS.map(() => '')
  return [
    num(stamps.plan_age_min), num(stamps.since_last_loss_min), num(stamps.trade_no), stamps.streak_before.join(' '),
    stamps.session ?? '', num(stamps.minutes_to_ny_open), stamps.entry_mood ?? '',
  ]
}

/**
 * `Entry: london · 69 min to the NY open · trade 2 · before: L · no plan · 5 min after the last loss · mood greedy
 * (حریص/FOMO)` — as one line in a list, or none for a card with no stamps (only a trade has them).
 */
export function stampLine(stamps: TradeStamps | undefined): string[] {
  if (stamps === undefined) return []
  const plan = stamps.has_plan ? (stamps.plan_age_min === null ? null : `plan ${String(stamps.plan_age_min)} min before entry`) : 'no plan'
  const parts = [
    stamps.session,
    stamps.minutes_to_ny_open === null ? null : `${String(stamps.minutes_to_ny_open)} min to the NY open`,
    stamps.trade_no === null ? null : `trade ${String(stamps.trade_no)}`,
    stamps.streak_before.length === 0 ? null : `before: ${stamps.streak_before.join(', ')}`,
    plan,
    stamps.since_last_loss_min === null ? null : `${String(stamps.since_last_loss_min)} min after the last loss`,
    stamps.entry_mood === null ? null : `mood ${moodName(stamps.entry_mood)}`,
  ].filter((part) => part !== null)
  return parts.length === 0 ? [] : [`Entry: ${parts.join(' · ')}`]
}

/**
 * The frozen v10 lines (EXEC-1, D-710) — where the entries came from, and what the next morning's sweep decided of the
 * day's plans. An older snapshot says nothing of either; a day with no trade has no entries line, and a day whose plans
 * the sweep did not touch has no sweep line.
 */
export function execFactLines(facts: StoredDayFacts): string[] {
  if (!('entries' in facts)) return []
  const { entries, sweep } = facts
  const n = entries.plan_n + entries.manual_n + entries.unknown_n
  return [
    ...(n === 0 ? [] : [`- Entries from a plan: ${String(entries.plan_n)} of ${String(n)} · manual: ${String(entries.manual_n)}${entries.unknown_n === 0 ? '' : ` · not known: ${String(entries.unknown_n)}`}.`]),
    ...(sweep.withdrawn_n + sweep.missed_n === 0 ? [] : [`- Plans left open, decided the next morning: ${String(sweep.withdrawn_n)} withdrawn · ${String(sweep.missed_n)} marked missed.`]),
  ]
}

/** The frozen v7 line — an older snapshot says nothing of entries, and a day with no trade has none. */
export function entryFactLines(facts: StoredDayFacts): string[] {
  if (!('entry' in facts) || facts.entry.n === 0) return []
  const { entry } = facts
  const median = entry.plan_age_median_min === null ? 'no trade had a plan' : `${String(entry.plan_age_median_min)} min (n=${String(entry.plan_age_n)})`
  return [
    `- Entry context: plan to entry, median ${median}; under 10 min or no plan ${String(entry.fast_or_no_plan_n)}/${String(entry.n)}; within 15 min of a loss ${String(entry.after_loss_15_n)}/${String(entry.n)}; mood at first entry ${entry.first_entry_mood === null ? 'not recorded' : moodName(entry.first_entry_mood)}.`,
  ]
}
