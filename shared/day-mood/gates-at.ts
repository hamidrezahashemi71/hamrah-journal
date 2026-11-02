import type { Mood } from '../schemas/day-mood.ts'
import { WARNED_ENTRY, type EntryType } from '../schemas/entry-type.ts'
import { moodGate, type MoodRow } from './gate.ts'
import { missedUrgeOpen } from './missed-urge.ts'

/**
 * **The sizing panel's gate rows, as they stood at one instant** (STATS-1A, D-894) — the four keys of
 * `client/features/sizing/gates.ts`, decided by the same three rules the panel's rows are read from:
 *
 * - `Q1`: a mood of the day set at or before the instant is one of his end moods (`moodGate`, D-665);
 * - `DAY_END`: «پایان روز» was pressed at or before it (GREEN-3 D);
 * - `MISSED_URGE`: the latest «از دست رفت» at or before it is still inside his window (`missedUrgeOpen`, D-685);
 * - `FIRST_TOUCH`: the entry is the one the panel warns about (`WARNED_ENTRY`, GREEN-3 A).
 *
 * The panel asks "now"; this asks "at the fill", so a row written after the fill never counts. Settings are his as
 * they stand at the read, as `setup_outside` reads his list (D-781): nothing stores what they were. Pure — every row
 * and setting is an argument, and there is no clock.
 */
export const DAY_GATE_KEYS = ['Q1', 'DAY_END', 'MISSED_URGE', 'FIRST_TOUCH'] as const
export type DayGateKey = (typeof DAY_GATE_KEYS)[number]

export interface GateFacts {
  /** The broker day's moods, in the order he set them. */
  readonly moods: readonly MoodRow[]
  readonly endMoods: readonly Mood[]
  /** When «پایان روز» was pressed on that day; null when it was not. */
  readonly dayEndAt: string | null
  /** Every «از دست رفت» that opens the window (`lastMissedAt`'s own rows), any order. */
  readonly missedAts: readonly string[]
  readonly missedUrgeMinutes: number
  /** The entry type of the plan behind the entry; null with no plan, or a plan that names none. */
  readonly entryType: EntryType | null
}

/** The keys that stood at `instant`, in the panel's order. */
export function gatesAt(instant: Date, facts: GateFacts): DayGateKey[] {
  const at = instant.getTime()
  const happened = (iso: string): boolean => Date.parse(iso) <= at
  const lastMissed = facts.missedAts.filter(happened).reduce<string | null>((latest, iso) => (latest === null || Date.parse(iso) > Date.parse(latest) ? iso : latest), null)
  const stood: Record<DayGateKey, boolean> = {
    Q1: moodGate(facts.moods.filter((row) => happened(row.at)), facts.endMoods) !== null,
    DAY_END: facts.dayEndAt !== null && happened(facts.dayEndAt),
    MISSED_URGE: missedUrgeOpen(lastMissed, instant, facts.missedUrgeMinutes),
    FIRST_TOUCH: facts.entryType === WARNED_ENTRY,
  }
  return DAY_GATE_KEYS.filter((key) => stood[key])
}
