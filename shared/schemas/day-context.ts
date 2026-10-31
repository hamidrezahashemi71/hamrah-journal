import { z } from 'zod'

import { IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'
import { ContextProposalRowSchema } from './signal.ts'

/**
 * **The day's context** (CTX-1, migration 0033, D-559): his one call per account per broker day — up, down or range —
 * kept as every call he made. The latest row of a day is its context; no row is «تعیین نشده».
 *
 * Each rule below is one the table holds too, under the name given — a restore inserts what this schema passed (D-087).
 */

/** `day_context_is_known`: UP «صعودی» · DOWN «نزولی» · RANGE «رنج». */
export const DayContextValueSchema = z.enum(['UP', 'DOWN', 'RANGE'])
export type DayContextValue = z.infer<typeof DayContextValueSchema>

export const CONTEXT_NOTE_MAX = 120

/** `day_context_note_is_one_short_line`: at most 120 characters, no space at either end, may be empty. */
export const ContextNoteSchema = z
  .string()
  .refine((text) => Array.from(text).length <= CONTEXT_NOTE_MAX, `expected at most ${String(CONTEXT_NOTE_MAX)} characters`)
  .refine((text) => text === text.trim() && !/[\0\n\r]/.test(text), 'expected one line with no space at either end')

/** One call, as the table holds it. */
export const DayContextSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  day: LocalDaySchema,
  context: DayContextValueSchema,
  set_at: IsoInstantSchema,
  note: ContextNoteSchema,
})
export type DayContext = z.infer<typeof DayContextSchema>

/** What the header sends: the call and his reason. The day is the route's, the instant the server's. */
export const DayContextInputSchema = z.strictObject({ context: DayContextValueSchema, note: ContextNoteSchema })
export type DayContextInput = z.infer<typeof DayContextInputSchema>

/** A day's calls as the header reads them: every row in the order made, and whether he may make another today. */
export const DayContextsViewSchema = z.strictObject({
  day: LocalDaySchema,
  rows: z.array(DayContextSchema),
  /**
   * Null when he may set it; otherwise why not — only the current broker day takes a call (D-559), and an account bound
   * to MetaTrader whose clock was never measured has no broker day to file one under yet.
   */
  refused: z.enum(['NOT_TODAY', 'NO_CLOCK']).nullable(),
  /** The day's 09:30 proposal (SIG-A, D-855) — never the context in force; null when none was made. */
  proposal: ContextProposalRowSchema.nullable(),
})
export type DayContextsView = z.infer<typeof DayContextsViewSchema>
