import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { outcomeUnknown } from '../../shared/executor/plan-orders.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount } from './accounts.ts'
import { BY_OWNER } from './card-revisions.ts'
import { createCard } from './cards.ts'
import { insertExecutorOrder, listAllExecutorOrders } from './executor-orders.ts'
import { listUnnamedOrders } from './unlinked-fills.ts'

/**
 * **The owner's count and S7 agree on what "cannot rule out an order" is** (UX-9 M6; EXEC-SENT-1, D-1102 — scope-warden's
 * condition 5): `listUnnamedOrders`' REFUSED branch is `outcomeUnknown`'s SQL twin, and both learned "nobody settled it"
 * in the same commit. Held row by row over every refusal shape, settled and not. Red-proofs, this file alone (the plan's
 * §7.3, 11 and 14's twin): the SQL's `settled_by IS NULL` taken out — red; `outcomeUnknown`'s taken out — red.
 */
let temp: TempDb
let accountId: string
let planId: string

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-Demo' })).id
  planId = createCard(temp.db, makeCard(accountId, { kind: 'PLAN' }), BY_OWNER).id
})

afterEach(() => {
  temp.cleanup()
})

let n = 0
const refused = (refusal: NonNullable<ExecutorOrder['refusal']>, retcode: number | null, settled: 'JOURNAL' | 'OWNER' | null = null): void => {
  n += 1
  const doubt = settled === null ? null : refusal === 'DUPLICATE_ID' ? 'DUPLICATE_ID' : 'SEND_FAILED'
  insertExecutorOrder(temp.db, {
    id: `r${String(n).padStart(7, '0')}`, account_id: accountId, plan_card_id: planId, login: 53_270_668, status: 'REFUSED', refusal, retcode, risk_minor: 1_000,
    expires_broker: '2026-11-24T13:57:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null,
    cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt, settled_by: settled, settled_at: settled === null ? null : '2026-11-24T11:08:00.000Z', cancel_at: null,
    cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: '2026-11-24T13:06:21', ended_cause: null, expires_at: null, replaces: null,
    last_ack_n: 1, created_at: '2026-11-24T11:05:14.000Z', updated_at: '2026-11-24T11:06:21.000Z',
  })
}

const unnamedRefused = (): number => listUnnamedOrders(temp.db).filter((group) => group.status === 'REFUSED').reduce((sum, group) => sum + group.n, 0)

describe('the count’s REFUSED rows are exactly S7’s unknown ones', () => {
  it('over every refusal shape — a doubt, a definite refusal, a code that passes, none — settled or not', () => {
    for (const code of [10_031, 10_012, 10_009, null]) refused('SEND_FAILED', code)
    for (const code of [10_027, 10_006]) refused('SEND_FAILED', code)
    refused('DUPLICATE_ID', null)
    refused('NO_SL', null)
    refused('SEND_FAILED', 10_031, 'OWNER') // his «در متاتریدر نیست»
    refused('SEND_FAILED', 10_031, 'JOURNAL')
    refused('DUPLICATE_ID', null, 'JOURNAL')
    const unknown = listAllExecutorOrders(temp.db).filter(outcomeUnknown).length
    expect(unknown).toBe(5)
    expect(unnamedRefused()).toBe(unknown)
  })

  it('a settled row is no longer named — it is found (its status) or not placed', () => {
    refused('SEND_FAILED', 10_031, 'OWNER')
    expect(unnamedRefused()).toBe(0)
    refused('SEND_FAILED', 10_031)
    expect(unnamedRefused()).toBe(1)
  })
})
