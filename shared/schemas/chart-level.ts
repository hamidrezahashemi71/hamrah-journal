import { z } from 'zod'

import { PriceScaleSchema } from './instrument.ts'
import { IdSchema, LocalDaySchema, ScaledPriceSchema, SymbolSchema } from './primitives.ts'

/**
 * **One of his levels for the MetaTrader chart** (CHART-1, migration 0089, D-1127) — a price or a zone, his meaning as
 * typed, the kind he may pick, kept past its day or not, removed and brought back. Core, as every schema is (the modules
 * spec's §3 rule 4): the `chart-lines` module reads and writes it, the backup carries it. Each rule below is one the
 * table holds too, under the name given (D-087).
 */

/** `chart_level_kind_is_known` — the kind sets only its colour and style; none (null) is a plain level. */
export const CHART_LEVEL_KINDS = ['RESISTANCE', 'SUPPORT', 'ZONE', 'NOTE'] as const
export const ChartLevelKindSchema = z.enum(CHART_LEVEL_KINDS)
export type ChartLevelKind = z.infer<typeof ChartLevelKindSchema>

/** `chart_level_label_is_one_clean_line` — the longest meaning kept, in characters (SQLite's `length()`). */
export const CHART_LEVEL_LABEL_MAX = 120

/**
 * What a label can never hold (`chart_level_label_is_one_clean_line`): a C0 or C1 control — NUL, TAB, CR and LF among
 * them — U+2028, U+2029, or a lone surrogate. The file is CRLF-delimited and the label is its row's last field.
 */
// eslint-disable-next-line no-control-regex -- the control characters are exactly what a label may not hold
const UNWRITABLE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u

/** His meaning as the table holds it: one clean line, no space at either end (SQLite's `trim`), at most 120 characters. */
export const ChartLevelLabelSchema = z
  .string()
  .refine((label) => [...label].length <= CHART_LEVEL_LABEL_MAX, `expected at most ${String(CHART_LEVEL_LABEL_MAX)} characters`)
  .refine((label) => !UNWRITABLE.test(label), 'expected one line with no control character')
  .refine((label) => !label.startsWith(' ') && !label.endsWith(' '), 'expected no space at either end')

/**
 * An instant as this table holds it (`chart_level_created_is_utc` and its two siblings) — 0088's rule: UTC, with its
 * milliseconds (`toISOString()`) or none, never another fraction, which SQLite and `Date.parse` would round apart.
 */
const LevelInstantSchema = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/, 'expected a UTC instant, its milliseconds three digits or none')
  .refine((text) => !Number.isNaN(Date.parse(text)), 'expected a real instant')

/** The row as the table holds it (0089). Its instants' order is judged by `Date.parse`, never as text (the reviewer's note 3). */
export const ChartLevelRowSchema = z
  .strictObject({
    id: IdSchema,
    account_id: IdSchema,
    symbol: SymbolSchema,
    /** The account's day it was drawn on, by the header's rule (`headerCallDay`) — the file's day. */
    day: LocalDaySchema,
    price_scaled: ScaledPriceSchema,
    /** A zone's upper edge, strictly above `price_scaled`; null for a line. */
    upper_scaled: ScaledPriceSchema.nullable(),
    /** The instrument's multiplier when it was written (0027's rule: a power of ten). */
    price_scale: PriceScaleSchema,
    label: ChartLevelLabelSchema,
    kind: ChartLevelKindSchema.nullable(),
    /** Drawn after its day too, until he removes it (Q1 = A, «بعد از امروز بماند»). */
    kept: z.union([z.literal(0), z.literal(1)]),
    /** The #analysis it came from (CHART-1D's); null in CHART-1. */
    source_card_id: IdSchema.nullable(),
    /** His order in the panel. */
    position: z.int().nonnegative(),
    created_at: LevelInstantSchema,
    updated_at: LevelInstantSchema,
    /** Set: removed — soft, so the undo brings the same row back (the plan's §11.3). */
    removed_at: LevelInstantSchema.nullable(),
  })
  // `chart_level_upper_is_above_its_price`.
  .refine((row) => row.upper_scaled === null || row.upper_scaled > row.price_scaled, { message: 'a zone has its upper edge above its price', path: ['upper_scaled'] })
  // `chart_level_updated_is_utc_and_not_before_it`, `chart_level_removed_is_utc_and_not_before_it`.
  .refine((row) => Date.parse(row.updated_at) >= Date.parse(row.created_at), { message: 'a level is never changed before it was drawn', path: ['updated_at'] })
  .refine((row) => row.removed_at === null || Date.parse(row.removed_at) >= Date.parse(row.created_at), { message: 'a level is never removed before it was drawn', path: ['removed_at'] })
export type ChartLevelRow = z.infer<typeof ChartLevelRowSchema>

/**
 * **What one symbol's file may carry at once** — today's levels and his kept ones (the plan's §2.1 ceiling). The parser
 * leaves the rest of a paste in the box past it; a write that would take the file past it is refused whole.
 */
export const CHART_LEVELS_CEILING = 40

/** A level he adds: the client's own id (a retry after a lost answer adds nothing twice), and what the parser read. */
const LevelAddSchema = z
  .strictObject({
    id: IdSchema,
    price_scaled: ScaledPriceSchema,
    upper_scaled: ScaledPriceSchema.nullable(),
    /** The scale the client read the price at — the instrument's now, or the write is refused (never drawn ten times off). */
    price_scale: PriceScaleSchema,
    label: ChartLevelLabelSchema,
    /** Absent: none for a line, a zone for two prices (the plan's §2.1). */
    kind: ChartLevelKindSchema.nullable().optional(),
  })
  .refine((level) => level.upper_scaled === null || level.upper_scaled > level.price_scaled, { message: 'a zone has its upper edge above its price', path: ['upper_scaled'] })

/** A level's row of the panel: its kind ([▾]) and «بعد از امروز بماند» ([⌖]) — nothing else (scope-warden, CHART-1B). */
const LevelChangeSchema = z
  .strictObject({ id: IdSchema, kind: ChartLevelKindSchema.nullable().optional(), kept: z.boolean().optional() })
  .refine((change) => 'kind' in change || 'kept' in change, 'a change names its kind, its keep, or both')

/**
 * **One write of his levels — explicit operations, never a whole set** (the plan's §2.1; data-integrity-reviewer's MAJOR
 * 2–4 on the plan): absence never removes, so a stale panel or a second window can never take away a level it did not
 * see. `day` is the day the panel read — refused unless it is still the header's day (`headerCallVerdict`). Every
 * operation is idempotent; one id twice, in one list or two, refuses the write.
 */
export const ChartLevelsWriteSchema = z.strictObject({
  symbol: SymbolSchema,
  day: LocalDaySchema,
  add: z.array(LevelAddSchema).max(CHART_LEVELS_CEILING).default([]),
  change: z.array(LevelChangeSchema).max(CHART_LEVELS_CEILING).default([]),
  remove: z.array(IdSchema).max(CHART_LEVELS_CEILING).default([]),
  revive: z.array(IdSchema).max(CHART_LEVELS_CEILING).default([]),
})
export type ChartLevelsWrite = z.infer<typeof ChartLevelsWriteSchema>
