import { PropRulesSchema, type DailyDdBasis, type PropBasis, type PropPhase, type PropRules, type TotalDdMode } from '../../../../shared/schemas/guard-settings.ts'
import type { StepSpec } from '../../../design/index.ts'
import { countOf, percentOf, readPercent, readWhole, stepOf, type Read } from '../../live-guard/settings/guardSettingsText.ts'

/**
 * **«قوانین پراپ», between what he types and what is stored** (PROP-1, D-644; PROP-2, D-672) — moved here with its
 * fields from the account editor's thresholds (D-679). Pure, and validation only. The ranges are `PropRulesSchema`'s,
 * never repeated here; a percentage is read to basis points with no float on the way (rule 1), and an empty box is a
 * real answer: that rule is off.
 */
export interface PropRulesTexts {
  /** PROP-1's two limits — percentages, empty is off — and what they are of: a choice, not a box. */
  propOpenRisk: string
  propFloating: string
  propBasis: PropBasis
  /** PROP-2's ceilings, each with what it is of. */
  dailyDd: string
  dailyBasis: DailyDdBasis
  totalDd: string
  totalMode: TotalDdMode
  /** The challenge: its phase (`none` is no tracker), the target as a percentage, the least trading days as a count. */
  phase: PropPhase | 'none'
  target: string
  minDays: string
  /** R32 (SURVIVE-1): the strategy's worst drawdown in R and the safety factor — both decimals with two places. */
  worstDd: string
  safety: string
  /** Whether a breach of the total limit leaves a second chance — a choice. */
  chanceAgain: 0 | 1
  /** The setup names this account trades; null is any — chosen from the setups, never typed. */
  allowedSetups: readonly string[] | null
}

/** The boxes — every setting that is typed rather than chosen. */
export type PropBox = 'propOpenRisk' | 'propFloating' | 'dailyDd' | 'totalDd' | 'target' | 'minDays' | 'worstDd' | 'safety'

export type PropRulesRefusals = Partial<Record<PropBox, true>>

/** `settings`, as the account editor's parse names its own — PROP-1's cases moved here word for word (D-679). */
export type PropRulesParse = { ok: true; settings: PropRules } | { ok: false; refused: PropRulesRefusals }

type Typed =
  | 'prop_open_risk_max_bp' | 'prop_floating_loss_max_bp' | 'prop_daily_dd_max_bp' | 'prop_total_dd_max_bp' | 'prop_target_bp' | 'prop_min_trading_days'
  | 'strategy_max_dd_r_hundredths' | 'survival_safety_hundredths'

const BOX_OF: Record<Typed, PropBox> = {
  prop_open_risk_max_bp: 'propOpenRisk',
  prop_floating_loss_max_bp: 'propFloating',
  prop_daily_dd_max_bp: 'dailyDd',
  prop_total_dd_max_bp: 'totalDd',
  prop_target_bp: 'target',
  prop_min_trading_days: 'minDays',
  strategy_max_dd_r_hundredths: 'worstDd',
  survival_safety_hundredths: 'safety',
}

/** The step buttons of each box (UX-3 item 2): the schema's own bounds, as the account editor's boxes have. */
export const PROP_STEP_OF: Record<PropBox, StepSpec> = {
  propOpenRisk: stepOf('prop_open_risk_max_bp', 'percent'),
  propFloating: stepOf('prop_floating_loss_max_bp', 'percent'),
  dailyDd: stepOf('prop_daily_dd_max_bp', 'percent'),
  totalDd: stepOf('prop_total_dd_max_bp', 'percent'),
  target: stepOf('prop_target_bp', 'percent'),
  minDays: stepOf('prop_min_trading_days', 'whole'),
  // Hundredths step as basis points do: 0.01 a press, so 'percent' is the same arithmetic for R and for the factor.
  worstDd: stepOf('strategy_max_dd_r_hundredths', 'percent'),
  safety: stepOf('survival_safety_hundredths', 'percent'),
}

/** A count of hundredths is shown and read exactly as basis points are — two places, no float (rule 1). */
const hundredthsOf = percentOf
const readHundredths = readPercent

export function propTextsOf(rules: PropRules): PropRulesTexts {
  return {
    propOpenRisk: percentOf(rules.prop_open_risk_max_bp),
    propFloating: percentOf(rules.prop_floating_loss_max_bp),
    propBasis: rules.prop_basis,
    dailyDd: percentOf(rules.prop_daily_dd_max_bp),
    dailyBasis: rules.prop_daily_dd_basis,
    totalDd: percentOf(rules.prop_total_dd_max_bp),
    totalMode: rules.prop_total_dd_mode,
    phase: rules.prop_phase ?? 'none',
    target: percentOf(rules.prop_target_bp),
    minDays: countOf(rules.prop_min_trading_days),
    worstDd: hundredthsOf(rules.strategy_max_dd_r_hundredths),
    safety: hundredthsOf(rules.survival_safety_hundredths),
    chanceAgain: rules.prop_chance_again,
    allowedSetups: rules.allowed_setups,
  }
}

export function parsePropRules(texts: PropRulesTexts): PropRulesParse {
  const read: Record<Typed, Read> = {
    prop_open_risk_max_bp: readPercent(texts.propOpenRisk),
    prop_floating_loss_max_bp: readPercent(texts.propFloating),
    prop_daily_dd_max_bp: readPercent(texts.dailyDd),
    prop_total_dd_max_bp: readPercent(texts.totalDd),
    prop_target_bp: readPercent(texts.target),
    prop_min_trading_days: readWhole(texts.minDays),
    strategy_max_dd_r_hundredths: readHundredths(texts.worstDd),
    survival_safety_hundredths: readHundredths(texts.safety),
  }
  // Every refusal is collected, so a form with two bad boxes marks both.
  const refused: PropRulesRefusals = {}
  const typed = Object.keys(read) as Typed[]
  for (const field of typed) if (read[field] === undefined) refused[BOX_OF[field]] = true

  const checked = PropRulesSchema.safeParse({
    ...Object.fromEntries(typed.map((field) => [field, read[field] ?? null])),
    prop_basis: texts.propBasis, prop_daily_dd_basis: texts.dailyBasis, prop_total_dd_mode: texts.totalMode,
    prop_phase: texts.phase === 'none' ? null : texts.phase,
    prop_chance_again: texts.chanceAgain,
    allowed_setups: texts.allowedSetups === null ? null : [...texts.allowedSetups],
  })
  if (!checked.success) {
    for (const issue of checked.error.issues) {
      const field = issue.path[0]
      if (typeof field === 'string' && field in BOX_OF) refused[BOX_OF[field as Typed]] = true
    }
  }
  return checked.success && Object.keys(refused).length === 0 ? { ok: true, settings: checked.data } : { ok: false, refused }
}
