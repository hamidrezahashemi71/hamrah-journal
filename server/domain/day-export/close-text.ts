import type { Card } from '../../../shared/schemas/card.ts'
import type { DayEnd } from '../../../shared/schemas/day-end.ts'
import type { StoredDayFacts } from '../../../shared/schemas/day-review.ts'
import type { EntryType } from '../../../shared/schemas/entry-type.ts'
import { exitWhyOf, type ExitWhy } from '../../../shared/schemas/exit-why.ts'
import type { HypoOutcome } from '../../../shared/schemas/missed-facts.ts'

/**
 * **GREEN-3 in the export** (D-688): a plan's entry type and a result's exit reason on their cards, the day's missed
 * setups with what they would have done, how the day ended — and the trades.csv cells for both. Pure; English, as the
 * rest of day.md is. A verdict not read is said in words, never as NEITHER.
 */

const VERDICT_WORDS: Readonly<Record<HypoOutcome, string>> = {
  TARGET: 'would have reached its target',
  STOP: 'would have hit its stop',
  NEITHER: 'neither — the day ended with no fill or no level touched',
  AMBIGUOUS: 'unknown — one bar held both levels',
}
const verdictText = (outcome: HypoOutcome | null): string => (outcome === null ? 'not read' : VERDICT_WORDS[outcome])

/** The lines a card's GREEN-3 columns add — asked column by column, so no kind is named. `plan` is a trade's own plan. */
export function closeCardFacts(card: Card, plan: Card | null, missed: ReadonlySet<string>): string[] {
  const broker = card.exit_reason === null || card.exit_reason === card.exit_why ? '' : ` — MetaTrader said ${card.exit_reason}`
  return [
    ...(card.entry_type === null ? [] : [`Entry type: ${card.entry_type}`]),
    ...(plan === null || plan.entry_type === null ? [] : [`Entry type (its plan's): ${plan.entry_type}`]),
    ...(!missed.has(card.id) ? [] : [`Missed: marked ${card.missed_at}; by the day's M1 bars it ${verdictText(card.hypo_outcome)}`]),
    ...(card.exit_why === null ? [] : [`Exit reason (his): ${card.exit_why}${broker}`]),
  ]
}

/**
 * «پایان روز» and the day's missed setups — the plans whose state is `missed` (`missedIds`, the facts' own reading), so a
 * plan marked missed that later filled is never listed here. Each section says so when there is nothing.
 */
export function closeSections(cards: readonly Card[], missedIds: ReadonlySet<string>, dayEnd: DayEnd | null, localTime: (at: string) => string): string[] {
  const missed = cards.filter((card) => missedIds.has(card.id))
  const ended = dayEnd === null
    ? 'Not ended: he did not press «پایان روز» on this day.'
    : `Ended by him at ${localTime(dayEnd.ended_at)} — ${dayEnd.ended_by}${dayEnd.end_note === null ? '' : ` — his line: ${dayEnd.end_note}`}.`
  const row = (card: Card): string =>
    `- ${card.occurred_at.slice(11, 16)} ${card.symbol ?? '?'} ${card.direction ?? '?'}${card.entry_type === null ? '' : ` ${card.entry_type}`}: ${verdictText(card.hypo_outcome)}`
  return [
    '## Day end', '', ended, '',
    '## Missed setups', '',
    ...(missed.length === 0 ? ['None marked.', ''] : [`Plans he marked «از دست رفت» (n=${String(missed.length)}):`, '', ...missed.map(row), '']),
  ]
}

/** v9's three frozen lines (GREEN-3); an older snapshot froze none of them and says nothing of them. */
export function closeFactLines(facts: StoredDayFacts): string[] {
  if (!('missed' in facts)) return []
  const { missed, exits, day_end: end } = facts
  const reasons = exits.by_reason.length === 0 ? 'no reason read' : exits.by_reason.map((one) => `${one.reason} ×${String(one.n)}`).join(', ')
  return [
    `- Missed setups: n=${String(missed.n)} — target ${String(missed.target_n)}, stop ${String(missed.stop_n)}, neither ${String(missed.neither_n)}, unknown ${String(missed.ambiguous_n)}, not read ${String(missed.unread_n)}.`,
    `- Exits (n=${String(exits.n)}): ${reasons}${exits.unread_n === 0 ? '' : `, not read ×${String(exits.unread_n)}`}; by rule ${String(exits.by_rule_n)}/${String(exits.n)}, emotional ${String(exits.emotional_n)}/${String(exits.n)}.`,
    `- Day end: ${end === null ? 'not ended by him' : `${end.ended_by} at ${end.at}${end.note === null ? '' : ` — ${end.note}`}`}.`,
  ]
}

/** trades.csv's two cells: its plan's entry type, and why its results closed (`exitWhyOf`), joined by a space. */
export function closeCells(entryType: EntryType | null, results: readonly Pick<Card, 'exit_why' | 'exit_reason'>[]): [string, string] {
  const reasons = results.map(exitWhyOf).filter((reason): reason is ExitWhy => reason !== null)
  return [entryType ?? '', reasons.join(' ')]
}
