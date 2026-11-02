import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import type { Mood } from '../../../shared/schemas/day-mood.ts'
import { WARNED_ENTRY, type EntryType } from '../../../shared/schemas/entry-type.ts'
import type { DayGateKey } from '../../../shared/day-mood/gates-at.ts'

/**
 * **The sizing panel's gate rows** (GREEN-2 Q1; GREEN-3 A, B, D) — pure, and every one a warning: the size is still
 * given under them (owner's brief: "warns, never blocks"). `shut` (✖) is a day his own rule closed; `warn` (⚠) a
 * caution about this entry. The text carries its own mark, so a row reads the same to a screen reader as on screen.
 * The keys are `gatesAt`'s one list (STATS-1A, D-894), which says which of them stood at a trade's fill.
 */
export type GateKey = DayGateKey

export interface GateRow {
  readonly key: GateKey
  readonly mark: 'shut' | 'warn'
  readonly text: string
}

export interface GateWords {
  readonly q1: (mood: Mood) => string
  readonly dayEnded: string
  readonly missedUrge: string
  readonly firstTouch: (text: string) => string
}

/** Today's rows from today's day rules: Q1's mood gate, «روز تمام شده», and «حس جبران؟» while its window is open. */
export function dayGates(today: Pick<DayRulesToday, 'gate' | 'day_end' | 'missed_urge'>, words: Omit<GateWords, 'firstTouch'>): GateRow[] {
  return [
    ...(today.gate === null ? [] : [{ key: 'Q1' as const, mark: 'shut' as const, text: words.q1(today.gate.mood) }]),
    ...(today.day_end === null ? [] : [{ key: 'DAY_END' as const, mark: 'shut' as const, text: words.dayEnded }]),
    ...(today.missed_urge === null ? [] : [{ key: 'MISSED_URGE' as const, mark: 'warn' as const, text: words.missedUrge }]),
  ]
}

/** This entry's row: a FIRST_TOUCH entry is warned in his own words (Settings → «حساب»). Null words: not read yet. */
export function entryGate(entryType: EntryType | null, firstTouchWarning: string | null, words: Pick<GateWords, 'firstTouch'>): GateRow[] {
  return entryType === WARNED_ENTRY && firstTouchWarning !== null ? [{ key: 'FIRST_TOUCH', mark: 'warn', text: words.firstTouch(firstTouchWarning) }] : []
}
