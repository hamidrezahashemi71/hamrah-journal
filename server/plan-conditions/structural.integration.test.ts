import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { LivePosition } from '../../shared/schemas/live.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { listAllPlanConditionEvents } from '../repository/plan-condition-events.ts'
import type { Watched } from '../signals/pass.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'
import { INSTANT, makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createConditionPass } from './pass.ts'

/**
 * **A structural cancel's touch, as the loop judges it** (PLAN-CANCEL-1A, D-1044): kept once with its side, on a plan
 * surely unfilled (data-integrity-reviewer's M3) — never with no read of the positions (null is "unknown", not "none"),
 * never on a plan holding a MetaTrader ticket; and from the moment the level was set, never on bars before his edit.
 *
 * Red-proofs, each against this file alone: `judgesStructural` not asked — "no read of the positions" red; its
 * `positionsRead` check dropped — the same red; `levelsSetAtOf` not handed to `planToWatch` — "set after the touch" red;
 * the ticketed-order check dropped — "a plan whose order is or was in MetaTrader" red.
 */
const LOGIN = 96_938
const OFFSET = 120
const DAY = '2026-11-20'
const DAY_START = Date.UTC(2026, 10, 20) / 1000
const at = (hour: number, minute: number, second = 0): number => DAY_START + hour * 3600 + minute * 60 + second
const instantAt = (brokerUnix: number): string => new Date((brokerUnix - OFFSET * 60) * 1000).toISOString()
const nowAt = (brokerUnix: number): Date => new Date((brokerUnix - OFFSET * 60) * 1000)

/** 11:00 … 11:05 broker; 11:02's low touches 4150.000. */
const LOWS = [4_155_000, 4_154_000, 4_149_500, 4_156_000, 4_157_000, 4_158_000]
const BARS = LOWS.map((low, index) => ({ time: at(11, index), open: low + 2_000, high: low + 3_000, low, close: low + 2_000 }))

let temp: TempDb
let accountId: string
let watched: Watched
let positions: LivePosition[] | null
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  watched = { accountId, login: LOGIN }
  temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(accountId)
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: INSTANT })
  positions = []
})
afterEach(() => { temp.cleanup() })

let broker = 0
const BARS_SOURCE: OhlcBarsSource = {
  readOhlcBars: (symbol, from, to) => Promise.resolve({
    state: 'present',
    snapshot: {
      symbol, timeframe: 'M1', price_scale: 1000,
      bars: BARS.filter((bar) => bar.time >= from && bar.time <= to && bar.time < broker - (broker % 60))
        .map((bar) => ({ time: bar.time, open_scaled: bar.open, high_scaled: bar.high, low_scaled: bar.low, close_scaled: bar.close })),
    },
  }),
}
const QUOTES: QuoteSource = { readQuote: () => Promise.resolve({ state: 'absent', reason: 'terminal' }) }
const pass = () => createConditionPass({ db: temp.db, bars: BARS_SOURCE, quotes: QUOTES, positions: () => positions, dealtOf: () => ({ tickets: new Set(), dealsAtMs: Date.now() }), newId: () => testId('event') })

/** A Sell Limit at 4160.000 with its structural cancel at 4150.000, saved at 10:58 broker. */
function plan(more: Partial<Card> = {}): Card {
  return createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, {
    day: DAY, occurred_at: instantAt(at(10, 58)), created_at: instantAt(at(10, 58)), symbol: 'XAUUSD', direction: 'SHORT',
    entry_price_scaled: 4_160_000, stop_price_scaled: null, target_price_scaled: null, invalidation_kind: null, invalidation_level_scaled: null,
    at_1r_action: null, leg2_condition: null, exit_by_minute: null, structural_cancel_price_scaled: 4_150_000, ...more,
  }), BY_OWNER)
}
async function lookAt(brokerUnix: number): Promise<void> {
  broker = brokerUnix
  await pass().look(nowAt(brokerUnix), watched)
}

describe('a structural cancel touched', () => {
  it('a plan never sent: kept once — at or below, the bar’s low, its close the minute', async () => {
    const card = plan()
    await lookAt(at(11, 4, 5))
    expect(listAllPlanConditionEvents(temp.db)).toEqual([expect.objectContaining({
      card_id: card.id, condition: 'STRUCTURAL_CANCEL', cancel_when: 'LE', level_scaled: 4_150_000, price_scaled: 4_149_500, bar_time: at(11, 2), fired_time: at(11, 3),
    })])
    await lookAt(at(11, 5, 5))
    expect(listAllPlanConditionEvents(temp.db)).toHaveLength(1)
  })

  it('no read of the positions, or a plan holding a MetaTrader ticket: not judged — "before it fills" must be known (M3)', async () => {
    positions = null
    plan()
    await lookAt(at(11, 4, 5))
    expect(listAllPlanConditionEvents(temp.db)).toEqual([]) // no read, nothing judged
    positions = []
    plan({ mt5_ticket: 'ORDER:5001' })
    await lookAt(at(11, 5, 5))
    expect(listAllPlanConditionEvents(temp.db).map((event) => event.condition)).toEqual(['STRUCTURAL_CANCEL']) // the first plan's, once the read came
  })

  it('a plan whose order is or was in MetaTrader is the EA’s: no touch kept — a fill it has not reported may stand behind it (minor 3)', async () => {
    const card = plan()
    insertExecutorOrder(temp.db, {
      id: 'order001', account_id: accountId, plan_card_id: card.id, login: LOGIN, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_000,
      expires_broker: `${DAY}T12:00:00`, order_ticket: 'ORDER:356967001', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null,
      cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null,
      last_ack_n: 1, created_at: instantAt(at(10, 59)), updated_at: instantAt(at(10, 59)),
    })
    // …and one whose order MetaTrader held and ended: its fill may be unreported — still the EA's, never judged.
    const ended = plan()
    insertExecutorOrder(temp.db, {
      id: 'order002', account_id: accountId, plan_card_id: ended.id, login: LOGIN, status: 'EXPIRED', refusal: null, retcode: null, risk_minor: 5_000,
      expires_broker: `${DAY}T11:00:00`, order_ticket: 'ORDER:356967002', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null,
      cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: `${DAY}T11:00:00`, ended_cause: null, expires_at: null, replaces: null,
      last_ack_n: 2, created_at: instantAt(at(10, 59)), updated_at: instantAt(at(11, 0)),
    })
    await lookAt(at(11, 4, 5))
    expect(listAllPlanConditionEvents(temp.db)).toEqual([])
  })

  it('set after the touch: judged from his edit — never on the bars before it', async () => {
    const card = plan({ structural_cancel_price_scaled: 4_140_000 })
    updateCard(temp.db, card.id, { structural_cancel_price_scaled: 4_150_000 }, instantAt(at(11, 3, 10)), BY_OWNER)
    await lookAt(at(11, 5, 5))
    expect(listAllPlanConditionEvents(temp.db)).toEqual([])
  })
})
