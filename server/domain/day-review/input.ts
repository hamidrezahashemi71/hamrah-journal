import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { LevelMovesByPosition } from '../../../shared/level-moves/timeline.ts'
import type { NewsDay } from '../../../shared/news/news-days.ts'
import type { DayContext } from '../../../shared/schemas/day-context.ts'
import type { DayEnd } from '../../../shared/schemas/day-end.ts'
import type { DayMood } from '../../../shared/schemas/day-mood.ts'
import { holdsScenario } from '../../../shared/card-kinds/link.ts'
import type { AiSource } from '../../../shared/schemas/ai-source.ts'
import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { AnalysisSource } from '../../../shared/schemas/day-review.ts'
import type { GuardSettings } from '../../../shared/schemas/guard-settings.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { ProfitLockDay } from '../../../shared/schemas/pyramid-facts.ts'
import type { ScenarioMember } from '../../../shared/schemas/scenario.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import type { StampInput } from '../../../shared/trade-stamps/stamps.ts'
import type { PlanSweep } from '../../../shared/schemas/plan-sweep.ts'
import type { FindingKey } from '../../../shared/schemas/survive.ts'
import type { TipFact } from '../../../shared/schemas/tips-fact.ts'

/**
 * **Everything a day's facts are computed from — read by the repository, handed in whole** (D-541). The functions in
 * this folder are pure: no SQL, no clock, no file. So the same input gives the same facts, which is what lets a stored
 * snapshot be compared with the facts as they would be computed now ("changed after review").
 *
 * A day's cards reach other days through their links, so the cards on the other end are named here one list per link.
 */
export interface DayReviewInput {
  readonly day: string
  /** The day's own live cards, in the order the day reads. */
  readonly cards: readonly Card[]
  /** The cards that settle the day's trades, and the trades recorded from the day's plans — on whatever day they are. */
  readonly settling: readonly Card[]
  /** The trades recorded from the day's plans, on whatever day; and what settles those. */
  readonly recorded: readonly Card[]
  readonly recordedSettling: readonly Card[]
  /** The first legs of the pyramids the day's trades are legs of. */
  readonly firstLegs: readonly Card[]
  /** The plans the day's trades were recorded from, and the analyses any of these plans were drawn from. */
  readonly linkedPlans: readonly Card[]
  readonly analyses: readonly Card[]
  /** Every either/or alternative of the account, with its state. */
  readonly members: readonly ScenarioMember[]
  /** The ids of the day's plans that were closed without filling. */
  readonly closedPlanIds: readonly string[]
  readonly setups: readonly Setup[]
  readonly instruments: readonly Instrument[]
  readonly aiSources: readonly AiSource[]
  /** What the guard logged for the day: its alerts, and the profit lock's row if the lock began. */
  readonly alerts: readonly AlertEvent[]
  readonly lock: ProfitLockDay | null
  readonly settings: Pick<GuardSettings, 'allowed_from_minute' | 'allowed_to_minute'>
  /** The day's context calls, in the order he made them (CTX-1, `day_contexts`). */
  readonly contexts: readonly (Pick<DayContext, 'context' | 'set_at' | 'note'> & { readonly source?: DayContext['source'] })[]
  /** The day's moods, in the order he set them (FIELD-1F, `day_moods`). */
  readonly moods: readonly Pick<DayMood, 'mood' | 'at' | 'note'>[]
  /** The day's news, as the recorder's calendar reads it now (WRAP-2). */
  readonly news: NewsDay
  /** Each of the day's positions' stop and target moves, keyed by ticket (STOP-HIST-1, `position_level_moves`). */
  readonly levelMoves: LevelMovesByPosition
  /** What the day's trades' stamps are worked out from — the broker days around the tab (GREEN-1, `readStampInput`). */
  readonly stamps: StampInput
  /** «پایان روز» on this broker day, or null (GREEN-3, `day_ends`). */
  readonly dayEnd: DayEnd | null
  /** What the next morning's sweep decided of the day's plans (PLAN-SWEEP, `plan_sweeps`); absent is none. */
  readonly sweeps?: readonly PlanSweep[]
  /** «سازگاری قوانین»'s open findings, from Settings at the read (SURVIVE-1, D-780); absent is not read — never "none". */
  readonly ruleFindings?: readonly FindingKey[]
  /** The waiting-list tasks done on the day by his clock, and their minutes (WAIT-1, D-790); absent is not read — never "none". */
  readonly waiting?: { readonly done_n: number; readonly minutes: number }
  /** The tips shown on the day on its account, in order (MENTOR-1B); absent is not read — never "none". */
  readonly tips?: readonly TipFact[]
}

/** A plan: the kind that may be one of several scenarios. Asked of the registry, never by naming the kind. */
export function isPlan(card: Pick<Card, 'kind'>): boolean {
  return holdsScenario(card.kind)
}

/** A trade: the kind that is recorded from another. */
export function isTrade(card: Pick<Card, 'kind'>): boolean {
  return getCardKind(card.kind).linkedFrom !== null
}

/** Whose analysis a plan was drawn from — the one function both the trades' rows and the plans' rows ask. */
export function analysisSourceOf(plan: Pick<Card, 'analysis_card_id'> | null, input: Pick<DayReviewInput, 'analyses' | 'aiSources'>): AnalysisSource {
  const analysis = plan === null || plan.analysis_card_id === null ? null : (input.analyses.find((card) => card.id === plan.analysis_card_id) ?? null)
  if (analysis === null) return { how: 'none' }
  if (analysis.author === null) return { how: 'own' }
  const source = input.aiSources.find((one) => one.id === analysis.author_source_id) ?? null
  return { how: 'ai', source_id: analysis.author_source_id, name: source?.name ?? null }
}
