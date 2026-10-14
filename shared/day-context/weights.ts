import { currenciesOf } from '../news/calendar.ts'
import type { GuardSettings } from '../schemas/guard-settings.ts'
import type { Alignment } from './alignment.ts'

/**
 * **The size's weight, w = w_ctx × w_news × w_dd** (CTX-1, D-560). Pure, integer basis points: 10000 = 1.00.
 *
 *   lots = round_down_to_step(base_lots × w)        — `sizeForRisk`'s `weightBp`, one exact floor
 *
 * Each factor carries why it is what it is, so the panel and the calculator can show every term and never a bare
 * product. The product is floored at each step; for his weights (1.00 · 0.75 · 0.50) that is exact, and the w shown
 * is always the w applied.
 */
export const WEIGHT_ONE_BP = 10_000

export type WeightSettings = Pick<GuardSettings, 'ctx_with_bp' | 'ctx_range_bp' | 'ctx_against_bp' | 'news_weight_bp'>

/** w_ctx: his weight for the alignment. A day with no context is 1.00 — and said beside it, never silently. */
export function ctxWeightBp(alignment: Alignment, settings: WeightSettings): number {
  switch (alignment) {
    case 'WITH': return settings.ctx_with_bp
    case 'RANGE': return settings.ctx_range_bp
    case 'AGAINST': return settings.ctx_against_bp
    case 'UNSET': return WEIGHT_ONE_BP
  }
}

/** w_news, and why. `unknown`: the calendar is not readable or not fresh — 1.00, shown «نامعلوم» (owner's ruling). */
export type NewsWeight =
  | { readonly state: 'none'; readonly bp: number }
  | { readonly state: 'event'; readonly bp: number; readonly currencies: readonly string[] }
  | { readonly state: 'unknown'; readonly bp: number }

/**
 * @param active the currencies with a high-impact release within ±30 minutes now (`activeCurrencies`), or null when
 *   the calendar is unknown.
 */
export function newsWeight(symbol: string, active: readonly string[] | null, settings: WeightSettings): NewsWeight {
  if (active === null) return { state: 'unknown', bp: WEIGHT_ONE_BP }
  const hit = currenciesOf(symbol).filter((currency) => active.includes(currency))
  return hit.length === 0 ? { state: 'none', bp: WEIGHT_ONE_BP } : { state: 'event', bp: settings.news_weight_bp, currencies: hit }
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
  readonly ctx_bp: number
  readonly news: NewsWeight
  readonly drawdown: DrawdownWeight
  /** The w every size is multiplied by: the factors applied here, composed. */
  readonly applied_bp: number
}

/**
 * **Every term of w for one size** (D-560). `drawdown` says where rule 15c's halving stands: `here` (the calculator,
 * which knows nothing of it otherwise) applies it as w_dd; `in-limit` (the sizing panel, whose per-trade figure is
 * the guard's own and already halved) shows it and leaves it out of the product — reused, never duplicated.
 * `drawdownActive` null is unknown: 1.00, said as such, as the news is.
 */
export function sizeWeight(input: {
  readonly alignment: Alignment
  readonly symbol: string
  readonly settings: WeightSettings
  readonly newsActive: readonly string[] | null
  readonly drawdownActive: boolean | null
  readonly drawdown: 'here' | 'in-limit'
}): SizeWeight {
  const ctx_bp = ctxWeightBp(input.alignment, input.settings)
  const news = newsWeight(input.symbol, input.newsActive, input.settings)
  const active = input.drawdownActive
  const drawdown: DrawdownWeight =
    active === null ? { state: 'unknown', bp: WEIGHT_ONE_BP }
      : !active ? { state: 'off', bp: WEIGHT_ONE_BP }
        : input.drawdown === 'here' ? { state: 'on', bp: drawdownWeightBp(true) } : { state: 'inside', bp: drawdownWeightBp(true) }
  const applied = drawdown.state === 'inside' ? [ctx_bp, news.bp] : [ctx_bp, news.bp, drawdown.bp]
  return { alignment: input.alignment, ctx_bp, news, drawdown, applied_bp: composeWeightBp(applied) }
}
