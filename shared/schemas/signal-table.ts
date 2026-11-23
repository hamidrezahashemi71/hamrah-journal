import { z } from 'zod'

import { DirectionSchema } from './primitives.ts'
import { SignalActionSchema } from './signal-history.ts'
import { ExpectancySchema } from './stats-expectancy.ts'
import { CountSchema } from './stats-figures.ts'

/**
 * **«آمار» → «سیگنال‌های سایه»'s table** (SIG-HIST-1 item 4, D-1078): the range's signals by structure, and a total row,
 * with the filters asked. Computed on every read, stored nowhere.
 *
 * - `counts` — the walk's outcomes of the judged signals (TARGET · STOP · BE · TIME · UNFILLED);
 * - `not_taken` | `taken` — what he did, side by side: taken, or not (let pass · plan made · sent, not filled), each with
 *   its n and the hypothetical expectancy of its filled walks — «آمار»'s own `expectancyOf` (money then R, the 95 %
 *   interval; under `EXPECTANCY_MIN_N` the figure stays, marked);
 * - apart: `not_judged` (no outcome yet, or why none) and `action_unknown` (whether he took it is not known yet), each
 *   in no figure; `rule_would_not` (the rule's own day was busy, capped or stopped — his Q2) counted apart, while each
 *   such signal's walk stays in its side's figure — every signal is walked as if taken (D-951).
 */
export const SignalStructureSchema = z.enum(['WITH', 'RANGE', 'NONE'])
export type SignalStructure = z.infer<typeof SignalStructureSchema>

const SideSchema = z.strictObject({ n: CountSchema, expectancy: ExpectancySchema.nullable() })

export const SignalTableGroupSchema = z.strictObject({
  key: z.union([SignalStructureSchema, z.literal('ALL')]),
  signals: CountSchema,
  counts: z.strictObject({ TARGET: CountSchema, STOP: CountSchema, BE: CountSchema, TIME: CountSchema, UNFILLED: CountSchema }),
  not_judged: CountSchema,
  action_unknown: CountSchema,
  rule_would_not: CountSchema,
  not_taken: SideSchema,
  taken: SideSchema,
})
export type SignalTableGroup = z.infer<typeof SignalTableGroupSchema>

export const SignalTableFiltersSchema = z.strictObject({
  side: DirectionSchema.optional(),
  structure: SignalStructureSchema.optional(),
  /** His clock's hour of the signal's minute, 0–23. */
  hour: z.int().min(0).max(23).optional(),
  action: SignalActionSchema.optional(),
})
export type SignalTableFilters = z.infer<typeof SignalTableFiltersSchema>

export const SignalTableSchema = z.strictObject({
  /** The structures that hold a signal after the filters, in a fixed order, then the total. */
  groups: z.array(SignalTableGroupSchema),
  /** His clock's hours the range's signals fall in, before any filter — the hour filter's choices. */
  hours: z.array(z.int().min(0).max(23)),
  currency: z.string(),
})
export type SignalTable = z.infer<typeof SignalTableSchema>
