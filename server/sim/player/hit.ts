import { measurementOf } from '../../../shared/broker-clock.ts'
import { brokerDayOfUnix } from '../../../shared/broker-day.ts'
import { kindFilledFrom } from '../../../shared/card-kinds/index.ts'
import { cardsOfKind } from '../../../shared/card-kinds/link.ts'
import { clockBasis, placeBy, type Placement } from '../../../shared/clock-history.ts'
import type { InstrumentSpec } from '../../../shared/risk.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import { CardSchema } from '../../../shared/schemas/card.ts'
import type { MechanicalPlay } from '../../../shared/schemas/sim-player.ts'
import type { ProposalLabel } from '../../../shared/schemas/signal.ts'
import { decide, type Decision, type TwinDay } from '../../../shared/sim/player/decide.ts'
import { knownAt } from '../../../shared/sim/player/hits.ts'
import type { Sp2lHit } from '../../../shared/sp2l/detect.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import type { Db } from '../../db/connection.ts'
import { dayLoss } from '../../domain/balance.ts'
import { recordMeasuredClock } from '../../http/record-clock.ts'
import { listOffsetsFor } from '../../repository/broker-clock-offsets.ts'
import { createCardWithBreakout } from '../../repository/card-breakout.ts'
import { getMaxSortIndex, listBalanceAffectingCards, listCardsByDay } from '../../repository/cards.ts'
import { getGuardSettings } from '../../repository/guard-settings.ts'
import { addMechanicalPlay, listOrderTicketsOf } from '../../repository/mechanical-plays.ts'
import { recordTwin } from './record.ts'
import type { PlayerReplay } from './replay.ts'

/**
 * **One hit, at its own minute** (SIM-4): the twin brought to that minute, the decision, and — taken — the order on the
 * player's book with its #plan and its play row; skipped, its play row alone. The caller has stepped the book to the
 * hit's key bar, so everything read here is as of the minute the hit became known, however late the look.
 *
 * 1. **The twin's cards to that minute** — its deals recorded by the day sync's engine (`recordTwin`) and its clock kept
 *    (`recordMeasuredClock`, the one helper his own day sync uses), so its day's loss and trades are its cards', judged
 *    by `dayLoss` exactly as his own R1 is, on the day the sync files them.
 * 2. **The decision** — his SIM account's rules, read now (`decide`, R3, R5, R6).
 * 3. **Taken: the order first, then the #plan and the play in one transaction.** The order's id is the hit's own, so a
 *    look that died between the two places it again and is given the same ticket (SIM-P5). The #plan is the detector's
 *    figures, `plan_source` PENDING_ORDER with its `ORDER:` ticket — the trade the sync records is «از پلن» by it, and
 *    its BRK-1 moment is the minute it was known (`breakoutMomentOf` reads `occurred_at` for such a plan), never the
 *    host instant of the look. Written by `system`; the twin's cards are never his to edit (`mechanical-refusals.ts`).
 */
export interface HitContext {
  readonly db: Db
  readonly replay: PlayerReplay
  readonly his: Account
  readonly twin: Account
  readonly on: boolean
  readonly symbol: string
  readonly login: number
  readonly instrument: InstrumentSpec
  readonly label: ProposalLabel
  /** The twin's pending orders and positions after the step to this hit's key bar. */
  readonly open: number
  readonly now: Date
  readonly newId: () => string
  readonly report: (cause: unknown) => void
}

const DAY = 86_400
const sideOf = (hit: Sp2lHit): 'BUY' | 'SELL' => (hit.side === 'LONG' ? 'BUY' : 'SELL')

/** The decision made and written; false when the twin's clock could not be placed — the look tries again. */
export async function playHit(context: HitContext, hit: Sp2lHit): Promise<boolean> {
  const { db, replay, twin, now } = context
  const day = hit.key_time - (hit.key_time % DAY)
  const deals = await replay.deals(day - DAY, day + DAY)
  recordMeasuredClock(db, twin, deals, now)
  recordTwin({ db, twin, deals, own: listOrderTicketsOf(db, twin.id), from: day, to: hit.key_time, now, newId: context.newId, report: context.report })
  const basis = clockBasis(listOffsetsFor(db, twin.id, context.login), measurementOf(deals.clock))
  if (basis === null) return false
  const placed = placeBy(basis, knownAt(hit))
  const twinDay = twinDayAt(context, placed.day)
  const decision = decideAt(context, hit, twinDay)
  const play = playOf(context, hit, decision)
  if (!decision.take) {
    addMechanicalPlay(db, play)
    return true
  }
  const ticket = await replay.place({
    id: `p-${String(hit.signal_time)}-${hit.side}`, side: sideOf(hit), price_scaled: hit.e1_scaled, sl_scaled: hit.sl_scaled, tp_scaled: hit.tp_scaled,
    lots_hundredths: decision.lots_hundredths, setup: decision.setup, expiry: decision.expiry,
  })
  db.transaction(() => {
    const plan = createCardWithBreakout(db, planOf(context, hit, decision, placed, twinDay.dayStartMinor, `ORDER:${String(ticket)}`), { by: 'system' })
    addMechanicalPlay(db, { ...play, order_ticket: `ORDER:${String(ticket)}`, plan_card_id: plan.id })
  })()
  return true
}

/** The twin's day as its own cards hold it — its day's loss and start by `dayLoss`, his R1's function — and its book. */
function twinDayAt(context: HitContext, day: string): TwinDay {
  const { db, twin } = context
  const { day_net_minor, balance_at_day_start_minor } = dayLoss(twin.initial_balance_minor, listBalanceAffectingCards(db, twin.id), day)
  const tradeKind = kindFilledFrom('DEAL', 'opening')?.id
  const tradesToday = tradeKind === undefined ? 0 : cardsOfKind(listCardsByDay(db, twin.id, day), tradeKind).length
  return { open: context.open, dayStartMinor: balance_at_day_start_minor, dayNetMinor: day_net_minor, tradesToday }
}

function decideAt(context: HitContext, hit: Sp2lHit, twinDay: TwinDay): Decision {
  const { his } = context
  const rules = { on: context.on, riskPctBp: his.risk_pct_max_bp, rrMinHundredths: his.rr_min_hundredths, dailyLossMaxBp: his.daily_loss_max_bp, settings: getGuardSettings(context.db, his.id) }
  return decide(hit, rules, twinDay, context.instrument)
}

function playOf(context: HitContext, hit: Sp2lHit, decision: Decision): MechanicalPlay {
  return {
    id: context.newId(), account_id: context.twin.id, symbol: context.symbol, signal_time: hit.signal_time, key_time: hit.key_time,
    broker_day: brokerDayOfUnix(hit.signal_time), side: hit.side, context: context.label, price_scale: context.instrument.price_scale,
    e1_scaled: hit.e1_scaled, sl_scaled: hit.sl_scaled, tp_scaled: hit.tp_scaled, atr_scaled: hit.atr_scaled,
    decision: decision.take ? 'TAKE' : 'SKIP', reason: decision.take ? null : decision.reason,
    lots_hundredths: decision.take ? decision.lots_hundredths : null, risk_minor: decision.take ? decision.risk_minor : null,
    order_ticket: null, plan_card_id: null, decided_at: nowIsoWithOffset(context.now),
  }
}

/** The #plan the sync would have made from this order, with the detector's figures and the size the twin's day gave. */
function planOf(context: HitContext, hit: Sp2lHit, decision: Extract<Decision, { take: true }>, placed: Placement, dayStartMinor: number, ticket: string) {
  const { db, twin } = context
  const planKind = kindFilledFrom('ORDER', 'opening')?.id
  if (planKind === undefined) throw new Error('the registry names no kind filled from a pending order')
  const at = nowIsoWithOffset(context.now)
  return CardSchema.parse({
    id: context.newId(), account_id: twin.id, day: placed.day, kind: planKind, occurred_at: placed.instant, timeframe: 'M1', body: '',
    symbol: context.symbol, direction: hit.side, entry_price_scaled: hit.e1_scaled, stop_price_scaled: hit.sl_scaled, target_price_scaled: hit.tp_scaled,
    volume_lots_hundredths: decision.lots_hundredths, risk_input_mode: null, risk_pct_bp: null, plan_source: 'PENDING_ORDER', mt5_ticket: ticket,
    entry_type: 'SP2L_E1', profit_minor: null, loss_minor: null, from_plan_card_id: null, settles_card_id: null, balance_at_plan_minor: dayStartMinor,
    deleted_at: null, sort_index: (getMaxSortIndex(db, twin.id, placed.day) ?? -1) + 1, created_at: at, updated_at: at,
  })
}
