import { z } from 'zod'

import { IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'

/**
 * **Claude's blind quality label on one shadow signal or one #plan** (migration 0053, SIG-A engine, D-860) — the DDL
 * holds the same rules by name; the quality call and a restore both go through this.
 *
 * Written from what was known before entry only (the owner's ruling: a label written with the outcome in view would be
 * hindsight), one per signal and one per plan, the first kept. Stored for STATS-1 to compare with the realised R —
 * never shown as an alert, never a weight, a grade or a gate.
 */
export const QUALITY_LABELS = ['HIGH', 'LOW'] as const
export const QualityLabelSchema = z.enum(QUALITY_LABELS)
export type QualityLabel = z.infer<typeof QualityLabelSchema>

/** One sentence: at most 200 characters, counted as SQLite counts them (code points, not UTF-16 units). */
export const QUALITY_WHY_MAX = 200
export const QualityWhySchema = z.string().refine((text) => {
  const length = Array.from(text).length
  return length >= 1 && length <= QUALITY_WHY_MAX
}, `one sentence of 1–${String(QUALITY_WHY_MAX)} characters`)

export const AiQualityLabelSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  broker_day: LocalDaySchema,
  signal_id: IdSchema.nullable(),
  card_id: IdSchema.nullable(),
  label: QualityLabelSchema,
  why: QualityWhySchema,
  /** The answer it came in. */
  message_id: IdSchema,
  labelled_at: IsoInstantSchema,
}).refine((row) => (row.signal_id === null) !== (row.card_id === null), 'a label is on one signal or one plan')
export type AiQualityLabel = z.infer<typeof AiQualityLabelSchema>
