import type { TimelineMove, TimelineTrade } from '../../level-moves/timeline.ts'
import type { PlanSources } from '../../schemas/plan-sources.ts'
import { MISTAKES, type MistakeId, type SuspectRule } from '../index.ts'
import { chaseOf, type ChaseEvidence, type ChaseTrade } from './chase.ts'
import { earlyExitOf, type EarlyExitClose, type EarlyExitEvidence, type FirstSavedPlan, type PlanStamp } from './early-exit.ts'
import { stopWidenedOf, type StopWidenedEvidence } from './stop-widened.ts'

/**
 * **The mistakes a closed #trade's own stored facts suggest** (SMB7-A, D-927) — derived on every read and stored nowhere,
 * as D-476's excursion is. Pure: every fact comes in as data, and no clock is read (rule 8).
 *
 * The registry's `suspectedBy` says which tag each rule suggests, so no tag is named here. Each rule says why, or
 * nothing: **unknown never accuses** — a missing plan, an unread figure or a stop with no basis is no suggestion, never
 * a guess. And a suggestion is only ever offered: his one press writes the ordinary tag (D-928), nothing else does.
 *
 * Not offered: on a trade no card settles yet (still open — nothing is suggested while it runs); a tag the card already
 * carries; a tag the live guard already offers on the card (`mistakeProposals` — R16's MOVED_STOP: one offer per tag).
 */
export type SuspectEvidence = ChaseEvidence | EarlyExitEvidence | StopWidenedEvidence

export interface MistakeSuspect {
  readonly card_id: string
  readonly mistake: MistakeId
  readonly evidence: SuspectEvidence
}

export type SuspectTrade = ChaseTrade & TimelineTrade & {
  readonly id: string
  readonly mistake_tags: readonly string[] | null
  readonly from_plan_card_id: string | null
  readonly mt5_position_ticket: string | null
  /** The excursion read's best price while he held (D-475) — null until MetaTrader's deals closed the whole position. */
  readonly mfe_price_scaled: number | null
  /** Which half of a two-target plan it is, from its own order; null: a one-target plan's, or not known. */
  readonly order_part: 1 | 2 | null
}

/** What the trade's plan holds, read by id from any day: its derivation, itself as first saved, and its BRK-2 stamp. */
export interface SuspectPlan {
  readonly sources: PlanSources | null
  readonly firstSaved: FirstSavedPlan | null
  readonly stamp: PlanStamp | null
}

export interface SuspectsInput {
  /** The day's #trades. */
  readonly trades: readonly SuspectTrade[]
  /** Each trade's settling cards, by its id; a trade with none is still open. */
  readonly closes: Readonly<Record<string, readonly EarlyExitClose[]>>
  /** The plans the trades were recorded from, by id. A plan the journal no longer holds is absent. */
  readonly plans: ReadonlyMap<string, SuspectPlan>
  /** K, «ورود دور از سطح پلن», as Settings stand (`entry_far_atr_hundredths`). */
  readonly kHundredths: number
  /** Each symbol's price scale, from the account's instruments. */
  readonly priceScales: ReadonlyMap<string, number>
  /** Each position's stored stop and target moves, by its ticket (STOP-HIST-1). */
  readonly moves: Readonly<Record<string, readonly TimelineMove[]>>
  /** What the live guard's alerts already offer, card by card. */
  readonly offered: readonly { readonly card_id: string; readonly mistake: string }[]
}

export function mistakeSuspects(input: SuspectsInput): MistakeSuspect[] {
  return input.trades.flatMap((trade) => {
    const closes = input.closes[trade.id] ?? []
    if (closes.length === 0) return []
    const plan = trade.from_plan_card_id === null ? undefined : input.plans.get(trade.from_plan_card_id)
    const scale = trade.symbol === null ? null : (input.priceScales.get(trade.symbol) ?? null)
    const found: Readonly<Record<SuspectRule, SuspectEvidence | null>> = {
      CHASE: plan === undefined ? null : chaseOf(trade, plan.sources, input.kHundredths),
      EARLY_EXIT: plan === undefined ? null : earlyExitOf({ trade, closes, plan: plan.firstSaved, stamp: plan.stamp }),
      STOP_WIDENED: stopWidenedOf(trade, scale, trade.mt5_position_ticket === null ? [] : (input.moves[trade.mt5_position_ticket] ?? [])),
    }
    const carried = trade.mistake_tags ?? []
    const offered = new Set(input.offered.filter((one) => one.card_id === trade.id).map((one) => one.mistake))
    return MISTAKES.flatMap((mistake): MistakeSuspect[] => {
      const evidence = mistake.suspectedBy === null ? null : found[mistake.suspectedBy]
      if (evidence === null || carried.includes(mistake.id) || offered.has(mistake.id)) return []
      return [{ card_id: trade.id, mistake: mistake.id, evidence }]
    })
  })
}
