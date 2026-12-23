import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { addDayContext } from '../repository/day-contexts.ts'
import { addDayEnd } from '../repository/day-ends.ts'
import { addDayMood } from '../repository/day-moods.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import { makeAccount, makeCard, makeResultCard, makeTradeCard, POSITION, testId } from './fixtures.ts'

export const DAY = '2026-10-12'
export const NEXT_DAY = '2026-10-13'
const at = (hhmm: string, day = DAY): string => `${day}T${hhmm}:00+03:30`
const GROUP = '11111111-1111-4111-8111-111111111111'

/**
 * **One journal day with every case ANALYTICS-1 must export** (XAUUSD: price scale 100, 0.01 lot of 1.00 = 1.00 USD).
 *
 * Trades — the R5 pair first: `win` risks 4.71 (0.01 lot × 4.71) and makes 9.42, **+2.00 R**; `loss` risks 47.10
 * (0.10 lot) and loses 23.55, **−0.50 R**. Σ R +1.50, Σ net −14.13: the same rows, opposite signs. `loss` also holds an
 * excursion reading: best 4403.54 (+9.42 = +2.00 R, 94.20 at 0.10 lot), worst 4390.00 (−4.12 = −0.87 R, −41.20).
 * `noStop` has no stop (no R); `bare` names no symbol (no risk, no R). `deletedTrade` and `deletedPlan` are soft-deleted.
 *
 * Plans — `taken` (the win's), its either/or alternative `alternative` (not_taken), `open`, `missed`, `withdrawn`.
 * The next day holds one #analysis only: a day row with no trade.
 */
export function seedAnalyticsJournal(db: Db, overrides: Partial<Account> = {}) {
  const account = createAccount(db, makeAccount({ name: 'FeneFX', opened_on: '2026-10-01', ...overrides }))
  const card = (one: Card): Card => createCard(db, one, { by: 'owner' })
  const plan = (time: string, extra: Partial<Card> = {}): Card =>
    card(makeCard(account.id, { kind: 'PLAN', day: DAY, occurred_at: at(time), body: 'plan', ...POSITION, ...extra }))
  const settle = (trade: Card, money: Partial<Card>, time: string): Card =>
    card(makeResultCard(account.id, { day: DAY, occurred_at: at(time), settles_card_id: trade.id, ...money }))

  const taken = plan('10:00', { scenario_group_id: GROUP, scenario_label: 'Buy low', entry_type: 'FIRST_TOUCH' })
  const alternative = plan('10:01', { scenario_group_id: GROUP, scenario_label: 'Sell high' })
  const open = plan('10:02')
  const missed = plan('10:03', { missed_at: '2026-10-12T08:00:00Z' })
  const withdrawn = plan('10:04')
  withdrawPlan(db, withdrawn.id, { id: testId('clo'), at: at('11:00') }, { by: 'owner' })
  const deletedPlan = plan('10:05', { deleted_at: at('12:00') })

  const win = card(makeTradeCard(account.id, { day: DAY, occurred_at: at('10:30'), from_plan_card_id: taken.id, volume_lots_hundredths: 1, mistake_tags: ['CHASED', 'OVERSIZED'] }))
  settle(win, { profit_minor: 942 }, '11:30')
  const loss = card(makeTradeCard(account.id, {
    day: DAY, occurred_at: at('12:30'), volume_lots_hundredths: 10, mt5_ticket: 'DEAL:5001',
    mfe_price_scaled: 440_354, mae_price_scaled: 439_000, avg_exit_price_scaled: 439_177, excursion_timeframe: 'M1',
  }))
  settle(loss, { loss_minor: 2355, exit_why: 'FEAR' }, '13:00')
  const noStop = card(makeTradeCard(account.id, { day: DAY, occurred_at: at('14:00'), stop_price_scaled: null }))
  settle(noStop, { profit_minor: 500 }, '14:30')
  const bare = card(makeCard(account.id, { kind: 'TRADE', day: DAY, occurred_at: at('15:00'), body: 'by hand' }))
  settle(bare, { profit_minor: 100 }, '15:10')
  const deletedTrade = card(makeTradeCard(account.id, { day: DAY, occurred_at: at('16:00'), deleted_at: at('16:05') }))

  addDayContext(db, { id: testId('ctx'), account_id: account.id, day: DAY, context: 'UP', set_at: at('09:00'), source: 'OWNER', note: '', symbol: 'XAUUSD' })
  addDayContext(db, { id: testId('ctx'), account_id: account.id, day: DAY, context: 'RANGE', set_at: at('12:00'), source: 'OWNER', note: '', symbol: 'XAUUSD' })
  addDayMood(db, { id: testId('mood'), account_id: account.id, broker_day: DAY, at: '2026-10-12T05:35:00Z', mood: 'CALM', note: null })
  addDayMood(db, { id: testId('mood'), account_id: account.id, broker_day: DAY, at: '2026-10-12T09:35:00Z', mood: 'ANGRY', note: null })
  addDayEnd(db, { id: testId('end'), account_id: account.id, broker_day: DAY, ended_at: '2026-10-12T13:00:00Z', ended_by: 'TWO_TRADES', end_note: null })
  card(makeCard(account.id, { kind: 'ANALYSIS', day: NEXT_DAY, occurred_at: at('09:00', NEXT_DAY) }))

  return { account, plans: { taken, alternative, open, missed, withdrawn, deletedPlan }, trades: { win, loss, noStop, bare, deletedTrade } }
}
