import { z } from 'zod'

/**
 * **His overrides of «Hamrah Prep»'s display inputs** (CHART-1, the plan's §2.2; scope-warden, CHART-1B) — what «اندیکاتور»
 * sets, kept in `<data root>/chart-indicator.json` (`server/plan-chart/indicator-store.ts`) and written into each bound
 * login's `settings_<login>.csv`. Core, as every schema is.
 *
 * **Its shape only, never its keys**: the indicator declares its own switches in its status file, so no switch's name is
 * a literal in the journal (C14) and a later indicator's new switch needs no change here. The indicator applies a value
 * it cannot read as its input's, and a key it does not know not at all.
 */

/** A switch's key, as the indicator declares it. */
export const INDICATOR_KEY = /^[a-z][a-z0-9_]{0,39}$/

/** A value: a flag `0`/`1`, hundredths as an integer, a colour `#rrggbb`, or a choice's word. */
export const INDICATOR_VALUE = /^[0-9A-Za-z#_.-]{1,32}$/

/** At most this many overrides — far more than the indicator declares; a bound, not a list. */
export const INDICATOR_OVERRIDES_MAX = 64

export const IndicatorOverridesSchema = z
  .record(z.string().regex(INDICATOR_KEY, 'expected a switch’s key'), z.string().regex(INDICATOR_VALUE, 'expected a flag, a number, a colour or a word'))
  .refine((overrides) => Object.keys(overrides).length <= INDICATOR_OVERRIDES_MAX, `expected at most ${String(INDICATOR_OVERRIDES_MAX)} overrides`)
export type IndicatorOverrides = Readonly<Record<string, string>>

/** `PUT /api/plan-chart/indicator` — the whole set, his machine's one writer: what is not in it is the input's. */
export const IndicatorOverridesWriteSchema = z.strictObject({ overrides: IndicatorOverridesSchema })
