import { z } from 'zod'

/**
 * **The four figures of a new plan's ceiling that he may change** (`account_guard_settings`, migration 0097; SIZE-CEIL-1,
 * D-1251) — the chat's own protocol numbers, until now constants of its script. They are rows of «قوانین روز» and saved with
 * them; `guard-settings.ts` spreads each part below into the day's rules. A null switches its rule off.
 */
export const CEILING_BOUNDS = {
  plan_min_bp: { min: 1, max: 10_000 },
  day_stop_losses: { min: 1, max: 99 },
  day_stop_group_seconds: { min: 0, max: 3600 },
  week_kill_r_hundredths: { min: 1, max: 100_000 },
} as const

const within = (bounds: { readonly min: number; readonly max: number }) => z.int().min(bounds.min).max(bounds.max)

export const ceilingFields = {
  /** A ceiling below this share of the day-start balance is no plan. */
  plan_min_bp: within(CEILING_BOUNDS.plan_min_bp).nullable(),
  /** This many losing trades, on any symbol, end the broker day for new plans. */
  day_stop_losses: within(CEILING_BOUNDS.day_stop_losses).nullable(),
  /** Losing trades of one symbol and side that close within this many seconds count once. 0: never — so never null. */
  day_stop_group_seconds: within(CEILING_BOUNDS.day_stop_group_seconds),
  /** A symbol whose week stands at or below **minus** this many hundredths of R takes no new plan until Monday, broker. */
  week_kill_r_hundredths: within(CEILING_BOUNDS.week_kill_r_hundredths).nullable(),
}

/** The script's values (owner's rulings R1 and R5, 2026-12-23) — and, as the same numbers in SQL, 0097's DEFAULTs. */
export const CEILING_DEFAULTS = {
  plan_min_bp: 10, day_stop_losses: 2, day_stop_group_seconds: 60, week_kill_r_hundredths: 400,
} as const satisfies Record<keyof typeof ceilingFields, number>

/** A stored row that predates 0097 restores as the migration would have left it; a null of his stays null. */
export const ceilingRowFields = {
  plan_min_bp: ceilingFields.plan_min_bp.default(CEILING_DEFAULTS.plan_min_bp),
  day_stop_losses: ceilingFields.day_stop_losses.default(CEILING_DEFAULTS.day_stop_losses),
  day_stop_group_seconds: ceilingFields.day_stop_group_seconds.default(CEILING_DEFAULTS.day_stop_group_seconds),
  week_kill_r_hundredths: ceilingFields.week_kill_r_hundredths.default(CEILING_DEFAULTS.week_kill_r_hundredths),
}
