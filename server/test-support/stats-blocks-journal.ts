import type { BreakoutOutcome } from '../../shared/schemas/breakout.ts'
import { NO_FIGURES } from '../../shared/schemas/breakout.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { PlanSources } from '../../shared/schemas/plan-sources.ts'
import type { Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { fillBreakout, stampBreakoutOutcome } from '../repository/breakout-snapshots.ts'
import { createCardWithBreakout } from '../repository/card-breakout.ts'
import { createCard } from '../repository/cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { makeAccount, makeCard, makeResultCard, makeTradeCard, POSITION } from './fixtures.ts'

export const DAY = '2026-10-27'
const at = (hhmm: string): string => `${DAY}T${hhmm}:00+03:30`
const owner = { by: 'owner' } as const

/** PLAN-3's derivation of a plan built on 4394.12 with an ATR of 1.50 and the panel's 0.02 lots (K 0.50: 0.75 away is far). */
export const BUILT: PlanSources = {
  symbol: 'XAUUSD', direction: 'LONG', atr_scaled: 150, family: 'BLSH', level: { source: 'PREV_DAY_LOW', scaled: 439_412 }, structure_scaled: null,
  stop: null, target: null, lots_hundredths: 2, grade: { rule: 'B', reason: 'RANGE' }, proposal: null,
}

/** A plan with BRK-1's snapshot filled (compression as given; 2 touches, SPIKE, LONDON, 2.00R of room, news 45 min ahead) and BRK-2's stamp. */
function stampedPlan(db: Db, accountId: string, hhmm: string, compressionBp: number, outcome: BreakoutOutcome, extra: Partial<Card> = {}): Card {
  const plan = createCardWithBreakout(db, makeCard(accountId, { kind: 'PLAN', day: DAY, ...POSITION, created_at: at(hhmm), updated_at: at(hhmm), ...extra }), owner)
  fillBreakout(db, plan.id, {
    ...NO_FIGURES, brk_level_scaled: 439_412, brk_level_source: 'PLAN_ENTRY', brk_touch_count: 2, brk_compression_bp: compressionBp, brk_approach: 'SPIKE',
    brk_room_r_hundredths: 200, brk_session: 'LONDON', brk_news_minutes: -45, brk_atr_scaled: 150,
  }, 100, at(hhmm))
  stampBreakoutOutcome(db, plan.id, { brk_outcome: outcome, brk_outcome_at: at('23:00'), brk_mfe_r_hundredths: outcome === 'NO_TRIGGER' ? null : 150, brk_atr_at_stamp_scaled: null })
  return plan
}

/**
 * **A journal holding every STATS-1B block** (XAUUSD at 0.01 lot), on one day, 2026-10-27:
 *
 * - six plans BRK-2 stamped, a minute apart from 10:00 — P1 A FOLLOWED (built, sent 5 min after), P2 A FOLLOWED (built),
 *   P3 C FOLLOWED, P4 C STOPPED, P5 B STOPPED, P6 B NO_TRIGGER — compression 0.50 but P3 0.70 and P5 0.90, every other
 *   figure the same; BRK-1 links each to the 09:50 #analysis by itself (its 90-minute link), 600 … 900 s before;
 * - three trades: T1 from P1 at 4394.52 (0.26 × ATR — near), «بله», +9.42, its best price 4403.54; T2 from P2 at 4395.52
 *   (0.93 × ATR — far), «بله», −4.71; T3 with no plan, «بله», −2.35.
 */
export function seedBlocksJournal(db: Db) {
  const account = createAccount(db, makeAccount({ name: 'Blocks', opened_on: '2026-10-01' }))
  const analysis = createCard(db, makeCard(account.id, { kind: 'ANALYSIS', day: DAY, created_at: at('09:50') }), owner)
  const p1 = stampedPlan(db, account.id, '10:00', 5_000, 'FOLLOWED', { grade: 'A', plan_sources: BUILT, analysis_card_id: analysis.id })
  const p2 = stampedPlan(db, account.id, '10:01', 5_000, 'FOLLOWED', { grade: 'A', plan_sources: BUILT })
  stampedPlan(db, account.id, '10:02', 7_000, 'FOLLOWED', { grade: 'C' })
  stampedPlan(db, account.id, '10:03', 5_000, 'STOPPED', { grade: 'C' })
  stampedPlan(db, account.id, '10:04', 9_000, 'STOPPED', { grade: 'B' })
  stampedPlan(db, account.id, '10:05', 5_000, 'NO_TRIGGER', { grade: 'B' })
  insertExecutorOrder(db, {
    id: 'k3f9x2ab', account_id: account.id, plan_card_id: p1.id, login: 53_238_766, status: 'FILLED', refusal: null, retcode: 10_009,
    risk_minor: 471, expires_broker: '2026-10-27T12:52:00', order_ticket: 'ORDER:1', position_ticket: 'POSITION:1',
    cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 2, created_at: '2026-10-27T06:35:00.000Z', updated_at: '2026-10-27T06:40:00.000Z',
  })
  const closed = (hhmm: string, money: Partial<Card>, extra: Partial<Card>): Card => {
    const trade = createCard(db, makeTradeCard(account.id, { day: DAY, occurred_at: at(hhmm), volume_lots_hundredths: 1, plan_adherence: 'YES', ...extra }), owner)
    createCard(db, makeResultCard(account.id, { day: DAY, occurred_at: at(`${hhmm.slice(0, 3)}${String(Number(hhmm.slice(3)) + 5).padStart(2, '0')}`), settles_card_id: trade.id, ...money }), owner)
    return trade
  }
  const t1 = closed('11:00', { profit_minor: 942 }, {
    from_plan_card_id: p1.id, entry_price_scaled: 439_452, mt5_ticket: 'DEAL:7001', mfe_price_scaled: 440_354, mae_price_scaled: 439_300, avg_exit_price_scaled: 440_354, excursion_timeframe: 'M1',
  })
  const t2 = closed('11:30', { loss_minor: 471 }, { from_plan_card_id: p2.id, entry_price_scaled: 439_552 })
  const t3 = closed('12:00', { loss_minor: 235 }, {})
  return { account, trades: { t1, t2, t3 } }
}

/**
 * **His SIM account and the mechanical player's twin** (SIM-4, `sim_players`): he trades D1 (+9.42) and D2 (−4.71); the
 * player placed a plan on D1 only, and took it for +4.71. So «مکانیکی در برابر من» compares D1: his one trade beside its.
 * `playerPlays: false` is the player switched on with no hit yet — its twin holds no card at all.
 */
export function seedSimPair(db: Db, { playerPlays = true }: { playerPlays?: boolean } = {}) {
  const [d1, d2] = ['2026-10-28', '2026-10-29']
  const mine = createAccount(db, makeAccount({ name: 'Practice', account_type: 'SIM', opened_on: '2026-10-01' }))
  const twin = createAccount(db, makeAccount({ name: 'مکانیکی · Practice', account_type: 'SIM', opened_on: '2026-10-01' }))
  addSimPlayer(db, 'SIM', { account_id: twin.id, of_account_id: mine.id, is_on: true, switched_at: '2026-10-28T05:00:00Z', created_at: '2026-10-28T05:00:00Z' })
  const closed = (accountId: string, day: string, money: Partial<Card>, extra: Partial<Card> = {}) => {
    const trade = createCard(db, makeTradeCard(accountId, { day, occurred_at: `${day}T11:00:00+03:30`, volume_lots_hundredths: 1, ...extra }), { by: 'system' })
    createCard(db, makeResultCard(accountId, { day, occurred_at: `${day}T11:05:00+03:30`, settles_card_id: trade.id, ...money }), { by: 'system' })
  }
  closed(mine.id, d1, { profit_minor: 942 })
  closed(mine.id, d2, { loss_minor: 471 })
  if (playerPlays) {
    const plan = createCard(db, makeCard(twin.id, { kind: 'PLAN', day: d1, ...POSITION }), { by: 'system' })
    closed(twin.id, d1, { profit_minor: 471 }, { from_plan_card_id: plan.id })
  }
  return { mine, twin, days: [d1, d2] as const }
}
