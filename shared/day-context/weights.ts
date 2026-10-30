import { currenciesOf } from '../news/calendar.ts'
import { gradeBy, gradeByRule } from '../plan-build/grade.ts'
import type { Grade, RuleGrade } from '../schemas/grade.ts'
import type { GuardSettings } from '../schemas/guard-settings.ts'
import type { Alignment } from './alignment.ts'

/**
 * **The size's weight, w = w_grade × w_dd** (CTX-1, D-560; the grade since PLAN-3, D-837). Pure, integer basis
 * points: 10000 = 1.00.
 *
 *   lots = round_down_to_step(base_lots × w)        — `sizeForRisk`'s `weightBp`, one exact floor
 *
 * The grade is the one source of the context's and the news's part (owner's ruling, 2026-10-30: four rows): A weighs
 * «هم‌جهت», B «رنج», a C the rule gave for the news «نزدیک خبر», any other C «خلاف». The news is no second factor any
 * more — it acts only through the grade, so it is never counted twice. Each term carries why it is what it is, so the
 * panel and the calculator can show every term and never a bare product.
 */
export const WEIGHT_ONE_BP = 10_000

export type WeightSettings = Pick<GuardSettings, 'ctx_with_bp' | 'ctx_range_bp' | 'ctx_against_bp' | 'news_weight_bp'>

/**
 * **A grade's weight — the four rows.** A C he chose by hand is «خلاف»'s; the rule's C for the news is «نزدیک خبر»'s,
 * and the rule's C for both is the smaller of the two (D-837). No grade — no context called — is 1.00, said beside it.
 */
export function gradeWeightBp(grade: Grade | null, rule: RuleGrade, settings: WeightSettings): number {
  if (grade === null) return WEIGHT_ONE_BP
  if (grade === 'A') return settings.ctx_with_bp
  if (grade === 'B') return settings.ctx_range_bp
  if (gradeBy(grade, rule) === 'OWNER') return settings.ctx_against_bp
  if (rule.reason === 'NEWS') return settings.news_weight_bp
  if (rule.reason === 'AGAINST_NEWS') return Math.min(settings.ctx_against_bp, settings.news_weight_bp)
  return settings.ctx_against_bp
}

/** Whether a release is near, and on which of the symbol's currencies. `unknown`: the calendar is not readable or not fresh. */
export type NewsNear =
  | { readonly state: 'none' }
  | { readonly state: 'event'; readonly currencies: readonly string[] }
  | { readonly state: 'unknown' }

/**
 * @param active the currencies with a high-impact release within ±30 minutes now (`activeCurrencies`), or null when
 *   the calendar is unknown.
 */
export function newsNear(symbol: string, active: readonly string[] | null): NewsNear {
  if (active === null) return { state: 'unknown' }
  const hit = currenciesOf(symbol).filter((currency) => active.includes(currency))
  return hit.length === 0 ? { state: 'none' } : { state: 'event', currencies: hit }
}

/** w_dd: rule 15c's halving — the drawdown `drawdownOf` judges active — reused, never a second threshold. */
export const DRAWDOWN_WEIGHT_BP = 5_000

export function drawdownWeightBp(drawdownActive: boolean): number {
  return drawdownActive ? DRAWDOWN_WEIGHT_BP : WEIGHT_ONE_BP
}

/** The product of factors in basis points, floored at each step. */
export function composeWeightBp(factorsBp: readonly number[]): number {
  return factorsBp.reduce((product, factor) => Math.floor((product * factor) / WEIGHT_ONE_BP), WEIGHT_ONE_BP)
}

/** «ریسک وزنی»: the base risk percentage times the weight, in basis points of the balance, floored. */
export function weightedRiskBp(baseRiskBp: number, weightBp: number): number {
  return Math.floor((baseRiskBp * weightBp) / WEIGHT_ONE_BP)
}

/** w_dd, and why: `inside` — the sizing panel's per-trade limit is already halved by rule 15c, so it is shown, never applied twice. */
export type DrawdownWeight = { readonly state: 'off' | 'on' | 'unknown' | 'inside'; readonly bp: number }

export interface SizeWeight {
  readonly alignment: Alignment
  readonly news: NewsNear
  /** What the rule says, and why — beside his grade, so one he changed reads «دستی». */
  readonly rule: RuleGrade
  /** The grade the size is weighted by: his, when he chose one; else the rule's. */
  readonly grade: Grade | null
  readonly grade_bp: number
  readonly drawdown: DrawdownWeight
  /** The w every size is multiplied by: the factors applied here, composed. */
  readonly applied_bp: number
}

/**
 * **Every term of w for one size** (D-560, D-837). `drawdown` says where rule 15c's halving stands: `here` (the
 * calculator, which knows nothing of it otherwise) applies it as w_dd; `in-limit` (the sizing panel, whose per-trade
 * figure is the guard's own and already halved) shows it and leaves it out of the product — reused, never duplicated.
 * `drawdownActive` null is unknown: 1.00, said as such, as the news is. `grade` absent or null is the rule's.
 */
export function sizeWeight(input: {
  readonly alignment: Alignment
  readonly symbol: string
  readonly settings: WeightSettings
  readonly newsActive: readonly string[] | null
  readonly drawdownActive: boolean | null
  readonly drawdown: 'here' | 'in-limit'
  readonly grade?: Grade | null
}): SizeWeight {
  const news = newsNear(input.symbol, input.newsActive)
  const rule = gradeByRule(input.alignment, news.state)
  // A grade cleared is the rule's again — never 1.00 while the rule has one (`data-integrity-reviewer`, PLAN-3).
  const grade = input.grade ?? rule.rule
  const grade_bp = gradeWeightBp(grade, rule, input.settings)
  const active = input.drawdownActive
  const drawdown: DrawdownWeight =
    active === null ? { state: 'unknown', bp: WEIGHT_ONE_BP }
      : !active ? { state: 'off', bp: WEIGHT_ONE_BP }
        : input.drawdown === 'here' ? { state: 'on', bp: drawdownWeightBp(true) } : { state: 'inside', bp: drawdownWeightBp(true) }
  const applied = drawdown.state === 'inside' ? [grade_bp] : [grade_bp, drawdown.bp]
  return { alignment: input.alignment, news, rule, grade, grade_bp, drawdown, applied_bp: composeWeightBp(applied) }
}
