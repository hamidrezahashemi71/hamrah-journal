import { z } from 'zod'

import { LocalDaySchema } from './primitives.ts'
import { AmountSchema, CountSchema, MoneyRSchema } from './stats-figures.ts'

/**
 * **STATS-1C group A — R completeness** (the owner's brief and plan-mode rulings of 2026-11-13; D-986). Computed on every
 * read from `v_trades_enriched` as the CSV holds it, stored nowhere. The report's rules hold: an R figure only in an
 * object that holds its money (R5); n on everything; absence is null, never 0; a trade whose R is unknown is counted
 * («R نامعلوم») and never read as 0.
 *
 * **Below `EXPECTANCY_MIN_N` the figure stays** (his A1, and Q2: 20) — drawn with its interval and «نمونه کم است», an
 * explicit exception to R2's "under five: its n alone" (UI_DESIGN_SYSTEM §6). An R figure is judged by its own `r_n`.
 */
export const EXPECTANCY_MIN_N = 20

/** **The bootstrap** (A1): resamples, and the fixed seed that makes the same journal give the same interval. */
export const BOOTSTRAP_RESAMPLES = 10_000
export const BOOTSTRAP_SEED = 20_261_113

/** The rolling windows of A3: the last 20 and the last 50 closed trades. */
export const ROLLING_WINDOWS = { w20: 20, w50: 50 } as const

const Bp = z.int().min(0).max(10_000)

/**
 * **Expectancy** — the mean per trade: money over `n`, R over the `r_n` of them that have one, `r_unknown_n` the rest
 * (n − r_n). `r_low_hundredths` … `r_high_hundredths` is the 95 % bootstrap interval of the R mean (percentile method,
 * `BOOTSTRAP_RESAMPLES`, `BOOTSTRAP_SEED`) — null under two known R's. The money beside it is the mean, with no
 * interval of its own (scope-warden on STATS-1C).
 */
export const ExpectancySchema = MoneyRSchema.extend({
  n: z.int().positive(),
  r_unknown_n: CountSchema,
  r_low_hundredths: z.int().nullable(),
  r_high_hundredths: z.int().nullable(),
})
export type Expectancy = z.infer<typeof ExpectancySchema>

/** Avg win ÷ |avg loss|, in hundredths: the money's, and the R's beside it (null when either side has no R). */
export const PayoffSchema = z.strictObject({ net_hundredths: z.int().nonnegative(), r_hundredths: z.int().nullable() })

/**
 * **Average win, average loss and their ratio** (A2): wins are net > 0, losses net < 0; a net of exactly 0 is in
 * neither (`flat_n`). Each side an `Amount` (money over n, R over its r_n); the ratio null with no win or no loss.
 */
export const WinLossSchema = z.strictObject({ wins: AmountSchema, losses: AmountSchema, flat_n: CountSchema, payoff: PayoffSchema.nullable() })
export type WinLoss = z.infer<typeof WinLossSchema>

/** **A rolling point** (A3): the k-th closed trade in close order, its close day, and the mean of the window ending at it. */
export const RollingPointSchema = z.strictObject({ k: z.int().positive(), day: LocalDaySchema, mean: MoneyRSchema })
export type RollingPoint = z.infer<typeof RollingPointSchema>
export const RollingSchema = z.strictObject({ w20: z.array(RollingPointSchema), w50: z.array(RollingPointSchema) })

/**
 * **A play's row** (A4) — a play is the trade's setup, as `v_trades_enriched.setup` spells it (`name vX`; `none` his
 * «بدون ستاپ»; null never tagged): its n, wins and win rate, expectancy with its interval, and its net (money first).
 */
export const PlayRowSchema = z.strictObject({
  setup: z.string().nullable(),
  n: z.int().positive(),
  wins_n: CountSchema,
  win_bp: Bp,
  expectancy: ExpectancySchema,
  total: MoneyRSchema,
})
export type PlayRow = z.infer<typeof PlayRowSchema>
