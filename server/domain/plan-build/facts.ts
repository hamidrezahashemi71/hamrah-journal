import type { MorningZone } from '../../../shared/ai/morning.ts'
import type { EntryLevel, PlanBuildFacts } from '../../../shared/plan-build/facts.ts'
import { decimalProblem, parsePriceToScaled } from '../../../shared/price.ts'
import type { OfferItem } from '../../../shared/plan-build/offer.ts'
import type { MorningPack } from '../ai/morning-pack.ts'

/**
 * **The facts one press of «ساخت #plan» reads** (PLAN-3 item 2, D-836, D-839). Pure. What the answer offers is
 * `shared/plan-build/offer.ts`'s; the facts are the bar pack read at the press: the entry is the named level —
 * the zone's, or the pack's own figure a scenario's entry lies on within one tick (as the morning card is judged,
 * D-806) — and a scenario price no bar of the pack holds enters nothing: it is named back, the field left his.
 */
const scaledOf = (figure: string, scale: number): number | null => (decimalProblem(figure, scale) === null ? parsePriceToScaled(figure, scale) : null)
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1

/** The level a figure lies on: a candidate by its name, else another closed bar's high or low, else none. */
function levelOf(scaled: number, pack: MorningPack): EntryLevel | null {
  const candidate = pack.candidates.find((one) => near(one.level, scaled))
  if (candidate !== undefined) return { source: candidate.source, scaled: candidate.level, low: candidate.low, high: candidate.high }
  const price = [...pack.prices].find((one) => near(one, scaled))
  return price === undefined ? null : { source: 'PACK_BAR', scaled: price, low: price, high: price }
}

/** A zone as the morning card judged it — its own source and band — while a bar of today's pack still holds its level. */
function zoneLevel(zone: MorningZone, pack: MorningPack): EntryLevel | null {
  const [scaled, low, high] = [zone.level, zone.low, zone.high].map((figure) => scaledOf(figure, pack.priceScale))
  if (scaled == null || low == null || high == null) return null
  return [...pack.prices].some((price) => near(price, scaled)) ? { source: zone.source, scaled, low, high } : null
}

/** Whose scenario it is: Claude's answer (its grade a proposal), or one he wrote in the card (his grade his choice, D-844). */
export type ScenarioAuthor = 'CLAUDE' | 'HIM'

export function factsOf(pick: OfferItem, pack: MorningPack, analysisCardId: string | null, author: ScenarioAuthor = 'CLAUDE'): PlanBuildFacts {
  const figure = pick.zone?.level ?? pick.scenario?.entry ?? ''
  const scaled = scaledOf(figure, pack.priceScale)
  const entry = pick.zone !== null ? zoneLevel(pick.zone, pack) : scaled === null ? null : levelOf(scaled, pack)
  const scenario = pick.scenario
  return {
    symbol: pick.symbol,
    price_scale: pack.priceScale,
    direction: scenario?.direction ?? null,
    atr_scaled: pack.atrScaled,
    entry,
    refused_figure: entry === null ? figure : null,
    candidates: pack.candidates.map(({ source, n, level, low, high }) => ({ source, n, level, low, high })),
    proposal: author === 'CLAUDE' && scenario?.grade !== undefined && scenario.grade_why !== undefined ? { grade: scenario.grade, why: scenario.grade_why } : null,
    chosen_grade: author === 'HIM' ? (scenario?.grade ?? null) : null,
    trigger: scenario?.trigger ?? null,
    analysis_card_id: analysisCardId,
    after_trigger: null,
  }
}
