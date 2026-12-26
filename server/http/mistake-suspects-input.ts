import type { LevelMovesByPosition } from '../../shared/level-moves/timeline.ts'
import type { MistakeProposal } from '../../shared/mistakes/index.ts'
import type { FirstSavedPlan } from '../../shared/mistakes/suspects/early-exit.ts'
import { mistakeSuspects, type MistakeSuspect, type SuspectPlan } from '../../shared/mistakes/suspects/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { DirectionSchema, ScaledPriceSchema, SymbolSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { isTrade } from '../domain/day-review/input.ts'
import { breakoutsOfCards } from '../repository/breakout-snapshots.ts'
import { partsOfPositions } from '../repository/executor-parts.ts'
import { firstValuesOfCards, type FirstValues } from '../repository/day-plans.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listSettledCards } from '../repository/settling-cards.ts'

/**
 * **What the day's trades' suspected mistakes are read from** (SMB7-A, D-927) — reads only, one query each for the
 * whole day, composed here as `trade-stamps-input.ts` composes the stamps; `shared/mistakes/suspects` decides. Nothing
 * here writes: a suspect is a reading of stored facts, offered on the card and stored nowhere.
 *
 * The plans are read by id from any day — a trade taken today from yesterday's plan is judged against that plan — with
 * their BRK-2 stamps and their revision 0, the basis the stamp was measured on (D-869). The day's settlements, level
 * moves and the guard's offers are the ones `dayAttachments` already holds.
 */
export function suspectsOfDay(db: Db, accountId: string, dayCards: readonly Card[], held: {
  readonly settlements: Readonly<Record<string, readonly Card[]>>
  readonly levelMoves: LevelMovesByPosition
  readonly offered: readonly MistakeProposal[]
}): MistakeSuspect[] {
  const trades = dayCards.filter(isTrade)
  if (trades.length === 0) return []
  const planIds = [...new Set(trades.flatMap((trade) => (trade.from_plan_card_id === null ? [] : [trade.from_plan_card_id])))]
  const stamps = new Map(breakoutsOfCards(db, planIds).map((snapshot) => [snapshot.card_id, snapshot]))
  const firsts = firstValuesOfCards(db, planIds)
  const plans = new Map<string, SuspectPlan>(listSettledCards(db, accountId, planIds).map((plan) => {
    const first = firsts.get(plan.id)
    return [plan.id, { sources: plan.plan_sources, firstSaved: first === undefined ? null : firstSavedOf(first), stamp: stamps.get(plan.id) ?? null }]
  }))
  const partOf = partsOfPositions(db, accountId)
  return mistakeSuspects({
    trades: trades.map((trade) => ({ ...trade, order_part: trade.mt5_position_ticket === null ? null : (partOf.get(trade.mt5_position_ticket) ?? null) })),
    closes: held.settlements,
    plans,
    kHundredths: getGuardSettings(db, accountId).entry_far_atr_hundredths,
    priceScales: new Map(listInstruments(db, accountId).map((instrument) => [instrument.symbol, instrument.price_scale])),
    moves: held.levelMoves,
    offered: held.offered,
  })
}

/** Each value read as the column it was; one of another shape is a column not given — never coerced (`breakouts/inputs.ts`). */
function firstSavedOf(first: FirstValues): FirstSavedPlan {
  const price = (field: string): number | null => {
    const parsed = ScaledPriceSchema.safeParse(first.values.get(field) ?? null)
    return parsed.success ? parsed.data : null
  }
  const symbol = SymbolSchema.safeParse(first.values.get('symbol') ?? null)
  const direction = DirectionSchema.safeParse(first.values.get('direction') ?? null)
  return {
    symbol: symbol.success ? symbol.data : null,
    direction: direction.success ? direction.data : null,
    entry_scaled: price('entry_price_scaled'),
    stop_scaled: price('stop_price_scaled'),
    target_scaled: price('target_price_scaled'),
    target2_scaled: price('target2_price_scaled'),
  }
}
