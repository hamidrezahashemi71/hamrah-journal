import { z } from 'zod'

import type { ExitReason } from './exit-facts.ts'

/**
 * **Why he closed it, in his words — a `#result`'s `exit_why`** (GREEN-3 C, migration 0043, JOURNAL_REVIEW §5 G6).
 *
 * MetaTrader's `exit_reason` (0024, D-460) says only STOP / TARGET / OTHER, and 14 of 25 results said OTHER — an exit by
 * rule could not be told from an exit in fear. His reason is a column of its own (owner's ruling 2026-10-22, D-682): the
 * broker's fact is never overwritten, so the slippage it is read against and the day sync stay MetaTrader's.
 * `exit_why_is_known` holds the same list at the table (D-087).
 */
export const EXIT_WHYS = ['TARGET', 'STOP', 'BE_STOP', 'PARTIAL', 'RULE_SIGNAL', 'TIME_STOP', 'NEWS', 'FEAR', 'OTHER'] as const
export const ExitWhySchema = z.enum(EXIT_WHYS)
export type ExitWhy = z.infer<typeof ExitWhySchema>

/** «خروج طبق قانون» — the owner's brief, word for word: RULE_SIGNAL + TIME_STOP + TARGET + BE_STOP. */
export const EXITS_BY_RULE: readonly ExitWhy[] = ['RULE_SIGNAL', 'TIME_STOP', 'TARGET', 'BE_STOP']
/** «خروج احساسی» — FEAR, and only FEAR. */
export const EXITS_EMOTIONAL: readonly ExitWhy[] = ['FEAR']

/**
 * **The one reason a result is read by**: his, when he gave one; else MetaTrader's three words, which are a subset of
 * his nine; else null — not read, never shown as "other" (D-405's rule, as `exitReasonOf`).
 */
export function exitWhyOf(result: { readonly exit_why: ExitWhy | null; readonly exit_reason: ExitReason | null }): ExitWhy | null {
  return result.exit_why ?? result.exit_reason
}
