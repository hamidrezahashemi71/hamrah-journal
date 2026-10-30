import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { Deal, DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { BrokerSpec } from '../../shared/schemas/instrument-spec.ts'
import { createAccount } from '../repository/accounts.ts'
import { getInstrument } from '../repository/instruments.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { daySyncRoutes, type DaySyncAnswer } from './day-sync.ts'

/**
 * **The day sync confirms an instrument only from the account's whole history** (TERM-1 item 2, D-831;
 * `data-integrity-reviewer`'s S1). His 10-06 on 53196379 holds 385735537, paid 5.26 — the contract size's figure. The
 * day's read is the day ± 1; an older trade of the same symbol that paid the tick pair's figure is outside it. Judged
 * from the day alone, XAUUSD would be written; judged whole, one deal each way proves nothing, and nothing is written.
 *
 * Red-proof, against this file alone: the look handed the day's read instead of the history — the first case red.
 */
const DAY = '2026-10-06'
const NOW = new Date('2026-10-08T12:00:00+03:30')
const SPEC: BrokerSpec = {
  symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 1_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000,
  currency_profit: 'USD', account_currency: 'USD', account_login: DEALS.account.number, server: DEALS.account.server, tick_value_symmetric: true,
}
/** A month before, 0.01 lot 3970.00 → 3980.00, paid 1.00: 1000 × 1 × 1000 / 10000 — the tick pair's figure, not the contract's. */
const older = (): Deal[] => {
  const at = Date.parse('2026-09-06T12:00:00Z') / 1000
  const leg = { order: 1, symbol: 'XAUUSD', price_scale: 100, volume_lots_hundredths: 1, commission_minor: 0, swap_minor: 0, fee_minor: 0, position_id: 370_000_001 }
  return [
    { ...leg, ticket: 'DEAL:330000001', deal_type: 'BUY', entry: 'IN', price_scaled: 397_000, profit_minor: 0, broker_time_unix: at },
    { ...leg, ticket: 'DEAL:330000002', deal_type: 'SELL', entry: 'OUT', price_scaled: 398_000, profit_minor: 100, broker_time_unix: at + 600 },
  ]
}

let temp: TempDb
let history: DealsSnapshot
let histories: number
const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})
beforeEach(() => {
  temp = makeTempDb('none')
  histories = 0
  history = DEALS
})
afterEach(() => {
  temp.cleanup()
})

const source: TerminalSource = {
  url: 'http://127.0.0.1:1',
  read: () => Promise.resolve({ state: 'absent', reason: 'connector' }),
  readSpecification: () => Promise.resolve({ state: 'present', spec: SPEC }),
  readDeals: () => Promise.resolve({ state: 'present', snapshot: DEALS }),
  readHistory: () => { histories += 1; return Promise.resolve({ state: 'present', snapshot: history }) },
}

async function preview(): Promise<{ answer: DaySyncAnswer; accountId: string }> {
  const accountId = createAccount(temp.db, makeAccount({ mt5_account_number: DEALS.account.number, opened_on: '2026-09-01' })).id
  const response = await daySyncRoutes(source, temp.db, () => NOW).request(`/?day=${DAY}&account=${accountId}`)
  return { answer: (await response.json()) as DaySyncAnswer, accountId }
}

describe('the day sync’s preview', () => {
  it('writes nothing when the whole history holds a trade that fits the other figure', async () => {
    history = { ...DEALS, deals: [...older(), ...DEALS.deals] }
    const { answer, accountId } = await preview()
    expect(histories).toBe(1)
    expect(answer.confirmed).toEqual([])
    expect(getInstrument(temp.db, accountId, 'XAUUSD')).toBeNull()
  })

  it('confirms from the history when nothing in it contradicts the day’s proving trade — and says so', async () => {
    const { answer, accountId } = await preview()
    expect(answer.confirmed).toEqual([{ symbol: 'XAUUSD', ticket: 'POSITION:385735537', from_login: DEALS.account.number, how: 'fill' }])
    expect(getInstrument(temp.db, accountId, 'XAUUSD')).toMatchObject({ value_source: 'MANUAL', value_per_unit_minor: 10_000, fill_ticket: 'POSITION:385735537' })
  })
})
