import { z } from 'zod'

/**
 * **How he means to get in — a `#plan`'s entry mechanism** (GREEN-3 A, migration 0043, JOURNAL_REVIEW §5 G4).
 *
 * Owner's ruling 2026-10-21: SP2L is the ENTRY mechanism; the setup (BLSH / TREND) stays the CONTEXT. A fixed list, so
 * a day can say which entries he took — never free text (scope-warden: not user-configurable). Null is "not said".
 * `entry_type_is_known` holds the same list at the table (D-087).
 */
export const ENTRY_TYPES = [
  'SP2L_E1', 'SP2L_E2', 'FIRST_TOUCH', 'SECOND_ENTRY', 'BREAKOUT_PULLBACK', 'BREAK_TEST', 'FAILED_BREAKOUT', 'OTHER',
] as const
export const EntryTypeSchema = z.enum(ENTRY_TYPES)
export type EntryType = z.infer<typeof EntryTypeSchema>

/** The entry the sizing panel warns about (owner's brief: «دو برندهٔ تاچ اول هر دو زیر ۰.۵R بودند»). Warns, never blocks. */
export const WARNED_ENTRY: EntryType = 'FIRST_TOUCH'
