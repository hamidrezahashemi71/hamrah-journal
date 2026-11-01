import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import { cardsOfKind } from '../../../shared/card-kinds/link.ts'
import { occurredAtFor } from '../../../shared/broker-clock.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { DealsSnapshotSchema } from '../../../shared/schemas/deal.ts'
import { BrokerSpecSchema } from '../../../shared/schemas/instrument-spec.ts'
import { SIM_PLAYER_DEALS_PATH, SIM_PLAYER_PATH } from '../../../shared/sim/player/protocol.ts'
import { createAccount } from '../../repository/accounts.ts'
import { createCardWithBreakout } from '../../repository/card-breakout.ts'
import { listCardsByDay } from '../../repository/cards.ts'
import { closedPlanIds } from '../../repository/plan-closures.ts'
import { definitionRow, defineInstrument } from '../../repository/define-instrument.ts'
import { brokerUnix, writeBarDay, type BarDay, type BarRow } from '../../test-support/bar-day.ts'
import { makeAccount, makeCardOfKind } from '../../test-support/fixtures.ts'
import { startTestReplay, type TestReplay } from '../../test-support/replay.ts'
import { makeTempDb, type TempDb } from '../../test-support/temp-db.ts'
import { recordTwin } from './record.ts'

/**
 * **The twin's cards come from the day sync's own engine** (SIM-4; scope-warden's spike, before anything was built on
 * it): a mechanical #plan holding its order's ticket, the order filled and closed on the replay's player book, and
 * `autoRecord` — unchanged but for `closeEnded` — writes the #trade «از پلن», its #result, and the closure of an order
 * that expired. Wednesday 2026-10-21 (UTC+3), the replay-player test's day.
 */
const DAY = '2026-10-21'
const OFFSET = 180
const at = (hhmm: string): number => brokerUnix(`${DAY}T${hhmm}:00`)
const instant = (brokerTime: number): string => occurredAtFor(brokerTime, OFFSET)

function rows(): BarRow[] {
  const flat = (time: number): BarRow => ({ time, open: 402_000, high: 402_050, low: 401_950, close: 402_000, spread: 16 })
  return Array.from({ length: 30 }, (_unused, index) => at('10:00') + index * 60).map((time): BarRow => {
    if (time === at('10:03')) return { ...flat(time), low: 401_900 }
    if (time === at('10:05')) return { ...flat(time), high: 403_050 }
    return flat(time)
  })
}

let day: BarDay
let replay: TestReplay
let temp: TempDb
let twinId: string
beforeAll(async () => {
  day = writeBarDay(rows(), DAY)
  replay = await startTestReplay({ config: day.config })
  temp = makeTempDb('none')
  twinId = createAccount(temp.db, makeAccount({ name: 'twin', account_type: 'SIM', mt5_account_number: 10_500_001, initial_balance_minor: 1_000_000, opened_on: DAY })).id
  await replay.setClock(at('10:01'))
  const spec = BrokerSpecSchema.parse(await (await fetch(`${replay.url}/symbol?name=XAUUSD`)).json())
  defineInstrument(temp.db, definitionRow(twinId, 'XAUUSD', { price_scale: 100, value_per_unit_minor: 1000, lot_step: 1, min_lot: 1 }, null, spec, instant(at('10:01'))))
})
afterAll(async () => { temp.cleanup(); await replay.close(); day.remove() })

const post = async (body: unknown): Promise<Record<string, unknown>> => (await (await fetch(`${replay.url}${SIM_PLAYER_PATH}`, { method: 'POST', body: JSON.stringify(body) })).json()) as Record<string, unknown>
const mechanicalPlan = (ticket: number, entry: number, stop: number, target: number, setup: number): Card => createCardWithBreakout(temp.db, makeCardOfKind(twinId, CARD_KINDS.PLAN, {
  day: DAY, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: target, volume_lots_hundredths: 2,
  risk_input_mode: null, risk_pct_bp: null, plan_source: 'PENDING_ORDER', mt5_ticket: `ORDER:${String(ticket)}`, entry_type: 'SP2L_E1',
  occurred_at: instant(setup), created_at: instant(setup), updated_at: instant(setup),
}), { by: 'system' })

describe('the twin\'s cards, by the day sync\'s engine', () => {
  it('writes the #trade from its plan, the #result of its target, and closes the plan whose order expired', async () => {
    const filled = mechanicalPlan(5_500_001, 401_950, 401_500, 403_000, at('10:01'))
    expect(await post({ op: 'place', id: 'p-1', side: 'BUY', price_scaled: 401_950, sl_scaled: 401_500, tp_scaled: 403_000, lots_hundredths: 2, setup: at('10:01'), expiry: at('10:07') })).toMatchObject({ ticket: 5_500_001 })
    const expired = mechanicalPlan(5_500_002, 401_000, 400_500, 402_000, at('10:01'))
    expect(await post({ op: 'place', id: 'p-2', side: 'BUY', price_scaled: 401_000, sl_scaled: 400_500, tp_scaled: 402_000, lots_hundredths: 2, setup: at('10:01'), expiry: at('10:07') })).toMatchObject({ ticket: 5_500_002 })
    await replay.setClock(at('10:13'))
    expect(await post({ op: 'step', through: at('10:12') })).toMatchObject({ ok: true, open: 0 })
    const t = at('10:13')
    const deals = DealsSnapshotSchema.parse(await (await fetch(`${replay.url}${SIM_PLAYER_DEALS_PATH}?from=${String(t - 86_400)}&to=${String(t + 86_400)}`)).json())
    const said: unknown[] = []
    const twin = { ...makeAccount(), id: twinId, account_type: 'SIM' as const, mt5_account_number: 10_500_001, initial_balance_minor: 1_000_000, opened_on: DAY }
    // Only what this twin placed (data-integrity-reviewer): orders of another twin of the same book write nothing here.
    expect(recordTwin({ db: temp.db, twin, deals, own: new Set(), from: at('10:00'), to: at('10:12'), now: new Date((t - OFFSET * 60) * 1000), newId: () => crypto.randomUUID(), report: () => undefined })).toBe(0)
    expect(listCardsByDay(temp.db, twinId, DAY)).toHaveLength(2) // its two plans, nothing recorded
    const written = recordTwin({ db: temp.db, twin, deals, own: new Set([5_500_001, 5_500_002]), from: at('10:00'), to: at('10:12'), now: new Date((t - OFFSET * 60) * 1000), newId: () => crypto.randomUUID(), report: (cause) => { said.push(cause) } })
    expect(said).toEqual([])
    const cards = listCardsByDay(temp.db, twinId, DAY)
    const [trade] = cardsOfKind(cards, CARD_KINDS.TRADE.id)
    expect(trade).toMatchObject({ from_plan_card_id: filled.id, entry_price_scaled: 401_950, mt5_broker_time: '2026-10-21T10:03:00' })
    expect(cardsOfKind(cards, CARD_KINDS.RESULT.id)).toEqual([expect.objectContaining({ settles_card_id: trade?.id })])
    expect(closedPlanIds(temp.db, twinId)).toEqual([expired.id])
    expect(written).toBeGreaterThanOrEqual(2)
  })
})
