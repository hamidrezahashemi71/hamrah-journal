import { z } from 'zod'
import { SetupNameSchema } from './setup.ts'

/**
 * **The prop firm's rules** (PROP-1, D-644; PROP-2, D-672) — what «قوانین پراپ» edits, under Settings → «حساب». Stored on
 * the same row as the guard's thresholds (`account_guard_settings`, migrations 0040, 0042 and 0046), but written by their own
 * route and their own statement, as the day's rules are (D-668), so neither form can carry a stale copy of the other's
 * values over a save (D-679). A file of its own beside `guard-settings.ts`, which spreads these into the whole set.
 */

/** The least and the most of each one that is a count or a percentage — `GUARD_BOUNDS` holds them too, for the steps. */
export const PROP_BOUNDS = {
  prop_open_risk_max_bp: { min: 1, max: 10_000 },
  prop_floating_loss_max_bp: { min: 1, max: 10_000 },
  prop_daily_dd_max_bp: { min: 1, max: 10_000 },
  prop_total_dd_max_bp: { min: 1, max: 10_000 },
  prop_target_bp: { min: 1, max: 10_000 },
  prop_min_trading_days: { min: 1, max: 365 },
  strategy_max_dd_r_hundredths: { min: 1, max: 10_000 },
  survival_safety_hundredths: { min: 100, max: 500 },
} as const

/** The most setup names one account's list holds — a list is a short fence, not a catalogue. */
export const ALLOWED_SETUPS_MAX = 20

/** Each name once: a list that names a setup twice is one he never meant. */
const eachOnce = (names: readonly string[]): boolean => new Set(names).size === names.length

const within = (bounds: { readonly min: number; readonly max: number }) => z.int().min(bounds.min).max(bounds.max).nullable()

export const propRuleFields = {
  /** R27 (PROP-1, D-644): the most the open positions may risk to their stops, exit cost in — of `prop_basis`. Null is off. */
  prop_open_risk_max_bp: within(PROP_BOUNDS.prop_open_risk_max_bp),
  /** R28 (PROP-1, D-644): the most the open positions may be down, floating — of `prop_basis`. Null is off. */
  prop_floating_loss_max_bp: within(PROP_BOUNDS.prop_floating_loss_max_bp),
  /** What the two prop limits are a percentage of: the balance at broker-day start, or the equity on the tick that judges. */
  prop_basis: z.enum(['balance_sod', 'equity_now']),
  /** R30 (PROP-2, D-673): the firm's daily drawdown, basis points of the day's start basis. Null is off. */
  prop_daily_dd_max_bp: within(PROP_BOUNDS.prop_daily_dd_max_bp),
  /** R30's start basis: the equity at broker midnight (the firm's own, the default), or the balance at broker-day start. */
  prop_daily_dd_basis: z.enum(['equity_sod', 'balance_sod']),
  /** R31 (PROP-2, D-673): the firm's total drawdown, basis points of the initial balance or of R8's peak. Null is off. */
  prop_total_dd_max_bp: within(PROP_BOUNDS.prop_total_dd_max_bp),
  /** R31's base: the initial balance, never moving (`static`, the default), or R8's closed-balance peak (`trailing`). */
  prop_total_dd_mode: z.enum(['static', 'trailing']),
  /** The challenge's phase — a label he sets by hand (D-677); null is no challenge tracker on the header. */
  prop_phase: z.enum(['1', '2', 'funded']).nullable(),
  /** The phase's profit target, basis points of the initial balance. Null is none. */
  prop_target_bp: within(PROP_BOUNDS.prop_target_bp),
  /** The least broker days with a closed position the phase asks for (D-677). Null is none. */
  prop_min_trading_days: within(PROP_BOUNDS.prop_min_trading_days),
  /** R32 (SURVIVE-1, D-777): the strategy's worst drawdown in R, hundredths, from his backtest. Null is off. */
  strategy_max_dd_r_hundredths: within(PROP_BOUNDS.strategy_max_dd_r_hundredths),
  /** R32's safety factor, hundredths: 150 sizes for a drawdown half again as deep as the worst one measured. */
  survival_safety_hundredths: z.int().min(PROP_BOUNDS.survival_safety_hundredths.min).max(PROP_BOUNDS.survival_safety_hundredths.max),
  /** Whether a breach of the total limit leaves a second chance (FeneFX Trial: no). 0 is "the account ends". */
  prop_chance_again: z.union([z.literal(0), z.literal(1)]),
  /**
   * The setups this account trades, by NAME — every version of a setup is the same strategy (D-781). Null is any; a
   * #plan or #trade outside it is warned, never refused (C7). Stored as a JSON array (0046's `allowed_setups_is_an_array`).
   */
  allowed_setups: z.array(SetupNameSchema).max(ALLOWED_SETUPS_MAX).refine(eachOnce, 'expected each setup once').nullable(),
}

/**
 * Every prop rule off: PROP-1's two limits of the day's start balance, and PROP-2's ceilings and tracker — read by the
 * defaults, by a row that predates 0040 or 0042, and by those migrations' SQL.
 */
export const PROP_DEFAULTS = {
  prop_open_risk_max_bp: null, prop_floating_loss_max_bp: null, prop_basis: 'balance_sod',
  prop_daily_dd_max_bp: null, prop_daily_dd_basis: 'equity_sod', prop_total_dd_max_bp: null, prop_total_dd_mode: 'static',
  prop_phase: null, prop_target_bp: null, prop_min_trading_days: null,
  strategy_max_dd_r_hundredths: null, survival_safety_hundredths: 150, prop_chance_again: 0, allowed_setups: null,
} as const satisfies Record<keyof typeof propRuleFields, unknown>

/** The fields as a backup row holds them: each defaults to its rule off, so a file from before 0040 or 0042 restores. */
export const propRuleRowFields = {
  prop_open_risk_max_bp: propRuleFields.prop_open_risk_max_bp.default(PROP_DEFAULTS.prop_open_risk_max_bp),
  prop_floating_loss_max_bp: propRuleFields.prop_floating_loss_max_bp.default(PROP_DEFAULTS.prop_floating_loss_max_bp),
  prop_basis: propRuleFields.prop_basis.default(PROP_DEFAULTS.prop_basis),
  prop_daily_dd_max_bp: propRuleFields.prop_daily_dd_max_bp.default(PROP_DEFAULTS.prop_daily_dd_max_bp),
  prop_daily_dd_basis: propRuleFields.prop_daily_dd_basis.default(PROP_DEFAULTS.prop_daily_dd_basis),
  prop_total_dd_max_bp: propRuleFields.prop_total_dd_max_bp.default(PROP_DEFAULTS.prop_total_dd_max_bp),
  prop_total_dd_mode: propRuleFields.prop_total_dd_mode.default(PROP_DEFAULTS.prop_total_dd_mode),
  prop_phase: propRuleFields.prop_phase.default(PROP_DEFAULTS.prop_phase),
  prop_target_bp: propRuleFields.prop_target_bp.default(PROP_DEFAULTS.prop_target_bp),
  prop_min_trading_days: propRuleFields.prop_min_trading_days.default(PROP_DEFAULTS.prop_min_trading_days),
  strategy_max_dd_r_hundredths: propRuleFields.strategy_max_dd_r_hundredths.default(PROP_DEFAULTS.strategy_max_dd_r_hundredths),
  survival_safety_hundredths: propRuleFields.survival_safety_hundredths.default(PROP_DEFAULTS.survival_safety_hundredths),
  prop_chance_again: propRuleFields.prop_chance_again.default(PROP_DEFAULTS.prop_chance_again),
  allowed_setups: propRuleFields.allowed_setups.default(PROP_DEFAULTS.allowed_setups),
}

/** What «قوانین پراپ» saves: the prop firm's rules, and nothing else (D-679). */
export const PropRulesSchema = z.strictObject(propRuleFields)

export type PropBasis = z.infer<typeof propRuleFields.prop_basis>
export type DailyDdBasis = z.infer<typeof propRuleFields.prop_daily_dd_basis>
export type TotalDdMode = z.infer<typeof propRuleFields.prop_total_dd_mode>
export type PropPhase = NonNullable<z.infer<typeof propRuleFields.prop_phase>>
export type PropRules = z.infer<typeof PropRulesSchema>

/** Every prop rule off (D-644, D-672) — what «قوانین پراپ» shows for an account that never saved it. */
export const DEFAULT_PROP_RULES: PropRules = { ...PROP_DEFAULTS }
