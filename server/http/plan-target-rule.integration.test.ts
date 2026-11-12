import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { getCard } from '../repository/cards.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A #plan's automatic 1R target over http** (UX-8 A3, the owner's ruling of 2026-11-10 15:49, D-978): the form sends
 * `target_rule = 'AUTO_1R'` with a target that is `2·entry − stop`; anything else claiming it is refused, and any later
 * patch that moves the target off 1R — the form's, the send dialog's «اصلاح» — clears the mark in the same write, so it
 * never says a figure he typed was the journal's. Long 4134.19, stop 4129.92 → 1R 4138.46.
 *
 * Red-proof, this file alone: `oneRKept` taken out of `updateCard` — the patch that moved the entry failed on the
 * table's CHECK instead of clearing the mark.
 */
let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
})
afterEach(() => { temp.cleanup() })

const app = () => createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date('2026-11-11T08:30:00Z') })
const send = (path: string, method: 'POST' | 'PATCH', body: unknown) =>
  app().request(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const PLAN = {
  kind: 'PLAN', body: 'OR-H buy', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 413_419, stop_price_scaled: 412_992,
} as const
async function created(body: Record<string, unknown>): Promise<Card> {
  const response = await send('/api/cards', 'POST', { account_id: accountId, ...PLAN, ...body })
  expect(response.status).toBe(201)
  return (await response.json()) as Card
}

describe('the create', () => {
  it('keeps AUTO_1R on a target that is 2·entry − stop, and refuses it on any other', async () => {
    const plan = await created({ target_price_scaled: 413_846, target_rule: 'AUTO_1R' })
    expect(getCard(temp.db, plan.id)).toMatchObject({ target_price_scaled: 413_846, target_rule: 'AUTO_1R' })
    expect((await send('/api/cards', 'POST', { account_id: accountId, ...PLAN, target_price_scaled: 413_847, target_rule: 'AUTO_1R' })).status).toBe(400)
    expect((await send('/api/cards', 'POST', { account_id: accountId, kind: 'NOTE', body: 'x', target_rule: 'AUTO_1R' })).status).toBe(400)
  })
})

describe('a patch', () => {
  it('that moves the entry off 1R clears the mark in the same write — the target stays as it was, his now', async () => {
    const plan = await created({ target_price_scaled: 413_846, target_rule: 'AUTO_1R' })
    const patched = await send(`/api/cards/${plan.id}`, 'PATCH', { entry_price_scaled: 413_500 })
    expect(patched.status).toBe(200)
    expect(getCard(temp.db, plan.id)).toMatchObject({ entry_price_scaled: 413_500, target_price_scaled: 413_846, target_rule: null })
  })

  it('that moves entry and target together, still 1R and still marked, keeps it', async () => {
    const plan = await created({ target_price_scaled: 413_846, target_rule: 'AUTO_1R' })
    expect((await send(`/api/cards/${plan.id}`, 'PATCH', { entry_price_scaled: 413_500, target_price_scaled: 414_008, target_rule: 'AUTO_1R' })).status).toBe(200)
    expect(getCard(temp.db, plan.id)).toMatchObject({ target_price_scaled: 414_008, target_rule: 'AUTO_1R' })
  })

  it('naming AUTO_1R on a target that is not 1R is refused, and nothing is written', async () => {
    const plan = await created({ target_price_scaled: 414_000 })
    expect((await send(`/api/cards/${plan.id}`, 'PATCH', { target_rule: 'AUTO_1R' })).status).toBe(400)
    expect(getCard(temp.db, plan.id)).toMatchObject({ target_price_scaled: 414_000, target_rule: null })
  })
})
