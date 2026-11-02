import { z } from 'zod'

import { BREAKOUT_DIMENSIONS } from '../breakout/buckets.ts'
import { LocalDaySchema } from './primitives.ts'
import { AmountSchema, CountSchema, MoneyRSchema } from './stats-figures.ts'

/**
 * **STATS-1B's six blocks** (D-905 … D-907) — the places STATS-1A held, filled from the same datasets and stored nowhere.
 * The report's rules hold here too: every R only inside a `MoneyR`, money first (R5); n on everything; a figure of
 * fewer than `STATS_MIN_N` is drawn as its n and «نمونه کم» only (the owner's ruling R2); absence is null, never 0.
 */
const Bp = z.int().min(0).max(10_000)

/** A trade as a cell lists it: which, when, and its own money and R. */
export const ListedTradeSchema = z.strictObject({ card_id: z.string().min(1), journal_day: LocalDaySchema, occurred_at: z.string(), figure: MoneyRSchema })
export type ListedTrade = z.infer<typeof ListedTradeSchema>

/** One cell of Jeff's 2×2: its trades' n, sum and mean, and the trades themselves. */
const ProcessCellSchema = z.strictObject({ amount: AmountSchema, trades: z.array(ListedTradeSchema) })

/** **Jeff's 2×2** — process right or broken × money won or lost; every closed trade of the range in exactly one cell. */
export const PROCESS_CELLS = ['RIGHT_WON', 'RIGHT_LOST', 'BROKEN_WON', 'BROKEN_LOST'] as const
export type ProcessCell = (typeof PROCESS_CELLS)[number]
export const ProcessSchema = z.strictObject(Object.fromEntries(PROCESS_CELLS.map((cell) => [cell, ProcessCellSchema])) as Record<ProcessCell, typeof ProcessCellSchema>)
export type Process = z.infer<typeof ProcessSchema>

/** **The three skills** and their parts (amendment D; the owner's rulings D1–D5 of 2026-11-02, D-906). */
export const SKILLS = ['IDEA', 'EXECUTION', 'PERFORMANCE'] as const
export type Skill = (typeof SKILLS)[number]
export const SKILL_COMPONENTS = {
  IDEA: ['follow_through', 'grade_edge'],
  EXECUTION: ['adherence', 'near_level', 'exits_by_rule'],
  PERFORMANCE: ['no_panel_row', 'within_panel', 'mood_not_end', 'outside_gap'],
} as const satisfies Record<Skill, readonly string[]>
export type SkillComponent = (typeof SKILL_COMPONENTS)[Skill][number]
const ComponentIdSchema = z.enum(Object.values(SKILL_COMPONENTS).flat() as [SkillComponent, ...SkillComponent[]])

/** A part of a score: its share in basis points of the `n` it is measured over; null when it was not measured (n 0). */
export const SkillComponentSchema = z.strictObject({ id: ComponentIdSchema, value_bp: Bp.nullable(), n: CountSchema })
export type SkillComponentFigure = z.infer<typeof SkillComponentSchema>

/** A tile: 0–100, null when no part has n ≥ 5 (D1); `lowest` — «کمترین» — on the month's lowest of two or more scored. */
export const SkillTileSchema = z.strictObject({ skill: z.enum(SKILLS), n: CountSchema, score: z.int().min(0).max(100).nullable(), lowest: z.boolean(), components: z.array(SkillComponentSchema) })
export type SkillTile = z.infer<typeof SkillTileSchema>

export const SkillMonthSchema = z.strictObject({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  tiles: z.array(SkillTileSchema).length(SKILLS.length),
  /** E2's median distance of the judged entries from their plan's level, in hundredths of ATR — the report's, not the tile's. */
  entry_distance: z.strictObject({ median_atr_hundredths: z.int().nonnegative().nullable(), n: CountSchema }),
})
export const SkillsSchema = z.array(SkillMonthSchema)
export type SkillMonth = z.infer<typeof SkillMonthSchema>

/** **BRK-3 A, «پیش‌بینی بریک‌اوت»** — a bucket of a BRK-1 figure: its triggered plans, how many followed, and their trades. */
export const BreakoutCellSchema = z.strictObject({
  dimension: z.enum(BREAKOUT_DIMENSIONS),
  /** A key of `BUCKET_KEYS`, or null: BRK-1 could not read the figure («نامعلوم»). */
  key: z.string().nullable(),
  triggered_n: CountSchema,
  followed_n: CountSchema,
  /** FOLLOWED ÷ triggered in basis points; null with none triggered. */
  follow_bp: Bp.nullable(),
  /** The closed trades recorded from those plans: their n, sum and mean — money first. */
  taken: AmountSchema,
})
export type BreakoutCell = z.infer<typeof BreakoutCellSchema>
export const BreakoutsSchema = z.strictObject({ stamped_n: CountSchema, no_trigger_n: CountSchema, cells: z.array(BreakoutCellSchema) })
export type Breakouts = z.infer<typeof BreakoutsSchema>

/** **BRK-3 B, «ضبط حرکت»** — what the trades' best moves offered, what was kept, and what was given back. */
export const CaptureSchema = z.strictObject({
  /** Closed trades with an excursion reading — the population of the three sums. */
  n: CountSchema,
  /** The median of `capture_pct` (hundredths of a percent) over the `capture_n` trades that have one. */
  median_capture_hundredths: z.int().nullable(),
  capture_n: CountSchema,
  available: MoneyRSchema,
  realised: MoneyRSchema,
  given_back: MoneyRSchema,
})
export type Capture = z.infer<typeof CaptureSchema>

/** **«مکانیکی در برابر من»** — the same days, his closed trades beside the player's; two figures, never one. */
export const VersusSchema = z.strictObject({ days_n: CountSchema, mine: AmountSchema, player: AmountSchema })
export type Versus = z.infer<typeof VersusSchema>

/** **Speed** (PLAN-3 §4, S6): the median seconds from analysis to plan and from plan to send, each with its n. */
const MedianSecondsSchema = z.strictObject({ median_s: z.int().nonnegative().nullable(), n: CountSchema })
export const SpeedSchema = z.strictObject({ analysis_to_plan: MedianSecondsSchema, plan_to_send: MedianSecondsSchema })
export type Speed = z.infer<typeof SpeedSchema>
