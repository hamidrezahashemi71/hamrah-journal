import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { SignalHistoryRow } from '../../shared/schemas/signal-history.ts'
import type { Signal, SignalsDayView } from '../../shared/schemas/signal.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { noteRead } from '../repository/day-watch.ts'
import { holdByHand } from '../repository/plan-hand-holds.ts'
import { linkSignalPlan } from '../repository/signal-plans.ts'
import { addShadowOutcome } from '../repository/signal-shadow-outcomes.ts'
import { addSignal } from '../repository/signals.ts'
import { makeAccount, makeCardOfKind, makeResultCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { WithheldWhy } from '../edge-health/outcome-days-pass.ts'
import { signalRoutes } from './routes.ts'

/**
 * **The day's list on every day: each signal's outcome or why not, what he did, his trade's own figures** (SIG-HIST-1,
 * D-1074), through the module's route on a journal built by hand. What a word IS is `actions.test.ts`'s; this holds that
 * the records are read as they stand — the plan link, the hold, the window, the watch fact — and nothing is written.
 */
const DAY = '2026-11-18' // a Wednesday, broker clock; his offset +120
const TODAY = '2026-11-23'
const NOW = new Date('2026-11-23T10:00:00Z') // broker 12:00 on Monday 11-23
const minute = (day: string, hhmm: string): number => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5))) / 1000
const stamp = (day: string, hhmmss: string): string => `${day}T${hhmmss}`

let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ name: 'His', mt5_account_number: 53_196_379 })).id
})
afterEach(() => { temp.cleanup() })

function signal(day: string, hhmm: string, extra: Partial<Signal> = {}): Signal {
  const row: Signal = {
    id: testId('signal'), account_id: accountId, symbol: 'XAUUSD', signal_time: minute(day, hhmm), broker_day: day, side: 'LONG',
    e1_scaled: 439_412, sl_scaled: 438_941, tp_scaled: 440_354, atr_scaled: 150, price_scale: 100, broker_offset_minutes: 120,
    context_in_force: 'RANGE', news_blocked: 0, status: 'SHADOW', detected_at: '2026-11-18T13:32:05+03:30', ...extra,
  }
  addSignal(temp.db, row)
  return row
}
function judged(row: Signal, net = 22_044, r = 220): void {
  addShadowOutcome(temp.db, {
    signal_id: row.id, account_id: accountId, price_scale: 100, day_rule: 'BUSY', bt_outcome: 'TARGET', bt_fill_time: row.signal_time + 120,
    bt_fill_scaled: row.e1_scaled, bt_exit_time: row.signal_time + 180, bt_exit_scaled: row.tp_scaled, bt_leg2_time: null, lots_hundredths: 21,
    lots2_hundredths: 0, bt_net_minor: net, bt_r_hundredths: r, start_balance_minor: 1_000_000, computed_at: '2026-11-19T02:30:00+03:30',
  })
}
const planOf = (row: Signal): string => {
  const plan = createCard(temp.db, makeCardOfKind(accountId, getCardKind('PLAN'), { day: row.broker_day }), 'as-recorded')
  linkSignalPlan(temp.db, { signalId: row.id, card: plan, madeAt: '2026-11-18T10:33:00Z' })
  return plan.id
}
let ticket = 7_000
const nextTicket = (): number => (ticket += 1)
function tradeAt(day: string, hhmmss: string, extra: Record<string, unknown> = {}, close?: { net: number }) {
  const trade = createCard(temp.db, makeTradeCard(accountId, { day, mt5_broker_time: stamp(day, hhmmss), mt5_ticket: `DEAL:${String(nextTicket())}`, mt5_position_ticket: null, ...extra }), 'as-recorded')
  if (close !== undefined) createCard(temp.db, makeResultCard(accountId, { day, settles_card_id: trade.id, profit_minor: close.net, closed_volume_lots_hundredths: trade.volume_lots_hundredths, mt5_ticket: `DEAL:${String(nextTicket())}`, mt5_broker_time: stamp(day, '13:00:00') }), 'as-recorded')
  return trade.id
}
async function dayOf(day: string, deps: { withheld?: Map<string, WithheldWhy>; watching?: boolean } = {}): Promise<SignalsDayView> {
  const routes = signalRoutes({ db: temp.db, readingOf: () => 'OK', withheldOf: () => deps.withheld ?? new Map(), watching: () => deps.watching ?? false, now: () => NOW })
  const response = await routes.request(`/accounts/${accountId}/days/${day}`)
  expect(response.status).toBe(200)
  return response.json() as Promise<SignalsDayView>
}
const byId = (view: SignalsDayView): Record<string, Omit<SignalHistoryRow, 'signal_id'>> => Object.fromEntries(view.history.map(({ signal_id, ...row }) => [signal_id, row]))

describe('a past day: every signal\'s line, read from the records', () => {
  it('judged, taken from its plan (his figures beside), sent and unfilled, plan made, let pass, not known', async () => {
    const fromPlan = signal(DAY, '10:40')
    judged(fromPlan)
    const plan = planOf(fromPlan)
    const trade = tradeAt(DAY, '11:05:10', { from_plan_card_id: plan }, { net: 8_400 })
    const held = signal(DAY, '11:30')
    expect(holdByHand(temp.db, planOf(held), '2026-11-18T10:01:00Z')).toBe(true)
    const madeOnly = signal(DAY, '12:00')
    const madeId = planOf(madeOnly)
    const passed = signal(DAY, '14:00') // after the day's last recorded broker fact (13:00): only the watch fact proves it
    const late = signal(DAY, '15:10')
    noteRead(temp.db, { account_id: accountId, time: minute(DAY, '15:13') }) // the day's watch fact: through 15:13

    const rows = byId(await dayOf(DAY))
    expect(rows[fromPlan.id]).toEqual({
      verdict: { state: 'JUDGED', outcome: 'TARGET', day_rule: 'BUSY', net_minor: 22_044, r_hundredths: 220 },
      // His R on his own stop: risk (4394.12 − 4389.41) × 0.02 lot × 100.00 = 9.42, so 84.00 ÷ 9.42 = 8.92R (tradeOutcome's).
      action: 'TAKEN', plan_card_id: plan, trade_card_id: trade, real: { state: 'CLOSED', net_minor: 8_400, r_hundredths: 892 },
    })
    expect(rows[held.id]).toMatchObject({ verdict: { state: 'NOT_JUDGED' }, action: 'SENT_UNFILLED', trade_card_id: null, real: { state: 'NONE' } })
    expect(rows[madeOnly.id]).toMatchObject({ action: 'PLAN_MADE', plan_card_id: madeId })
    expect(rows[passed.id]).toMatchObject({ action: 'LET_PASS', plan_card_id: null })
    // 15:10's window closes at 15:18; the journal is known to have watched only to 15:13 — not known, never «let pass».
    expect(rows[late.id]).toMatchObject({ action: 'UNKNOWN' })
  })

  it('a trade of his inside the window is the signal\'s; open, it has no figure yet; another side\'s is not', async () => {
    const one = signal(DAY, '10:40')
    const trade = tradeAt(DAY, '10:43:30')
    tradeAt(DAY, '10:44:00', { direction: 'SHORT', entry_price_scaled: 439_412, stop_price_scaled: 439_883, target_price_scaled: 438_470 })
    expect(byId(await dayOf(DAY))[one.id]).toMatchObject({ action: 'TAKEN', trade_card_id: trade, real: { state: 'OPEN' } })
  })

  it('a later recorded broker fact proves the recording; the reasons the records or the pass give are said', async () => {
    const passed = signal(DAY, '15:10')
    const scaled = signal(DAY, '13:00', { price_scale: 1000, e1_scaled: 4_394_120, sl_scaled: 4_389_410, tp_scaled: 4_403_540 })
    const lacking = signal(DAY, '14:00')
    tradeAt(DAY, '16:20:00', { symbol: 'US30', entry_price_scaled: 4_400_00, stop_price_scaled: 4_390_00, target_price_scaled: 4_420_00 })
    const rows = byId(await dayOf(DAY, { withheld: new Map([[lacking.id, 'NO_BAR']]) }))
    expect(rows[passed.id]).toMatchObject({ verdict: { state: 'NOT_JUDGED' }, action: 'LET_PASS' })
    expect(rows[scaled.id]?.verdict).toEqual({ state: 'UNWALKABLE', reason: 'OTHER_SCALE' })
    expect(rows[lacking.id]?.verdict).toEqual({ state: 'NO_BAR' })
  })
})

describe('one trade, one signal, whatever the read', () => {
  it('a trade recorded from another day’s signal plan is that signal’s — never matched by a window here', async () => {
    const earlier = signal('2026-11-17', '15:00')
    const plan = planOf(earlier)
    const one = signal(DAY, '10:40')
    tradeAt(DAY, '10:43:30', { from_plan_card_id: plan })
    noteRead(temp.db, { account_id: accountId, time: minute(DAY, '15:13') })
    expect(byId(await dayOf(DAY))[one.id]).toMatchObject({ action: 'LET_PASS', trade_card_id: null })
    expect(byId(await dayOf('2026-11-17'))[earlier.id]).toMatchObject({ action: 'TAKEN', plan_card_id: plan })
  })
})

describe('today', () => {
  it('open until the day is over; let pass while the guard records the account, not known when it does not', async () => {
    const one = signal(TODAY, '10:40')
    expect(byId(await dayOf(TODAY, { watching: true }))[one.id]).toMatchObject({ verdict: { state: 'OPEN' }, action: 'LET_PASS' })
    expect(byId(await dayOf(TODAY, { watching: false }))[one.id]).toMatchObject({ verdict: { state: 'OPEN' }, action: 'UNKNOWN' })
  })

  it('carries the account\'s currency, and a day with no signal an empty history', async () => {
    const view = await dayOf('2026-11-17')
    expect([view.history, view.currency]).toEqual([[], 'USD'])
  })
})
