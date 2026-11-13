import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { CompletionSchema, type Completion } from '../../shared/schemas/completion.ts'
import { createCard } from '../repository/cards.ts'
import { makeTradeCard } from '../test-support/fixtures.ts'
import { D1, D2, D3, seedStatsJournal } from '../test-support/stats-journal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { playRoutes } from './play-routes.ts'
import { statsRoutes } from './stats-routes.ts'

/**
 * **«تکمیل داده‌ها» over http, on the statistics' own journal** (PLAYS-1B item 1, D-996; `stats-journal.ts` for every
 * figure). No card there names a play: D1's five closed trades, D2's plan and the trade recorded from it, D3's two missed
 * plans and the trade still open. The plan of D2 rides its trade (his Q1), so nine rows remain — and one press on D2's
 * trade, with `with_plan`, takes both.
 *
 * Red-proof, against this file alone: the plan's own row kept beside its trade's.
 */
let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = seedStatsJournal(temp.db).account.id
})
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-22T18:00:00Z')
const stats = () => statsRoutes({
  db: temp.db, dbFile: temp.dbFile, mediaRoot: temp.mediaRoot, exportRoot: null, newId: () => crypto.randomUUID(), pickFolder: () => Promise.resolve(null), today: () => D3, dataRoot: temp.dataRoot,
})
const plays = () => playRoutes({ db: temp.db, now: () => NOW })
async function completion(from = D1, to = D3, id = accountId): Promise<Completion> {
  const response = await stats().request(`/accounts/${id}/completion?from=${from}&to=${to}`)
  expect(response.status, await response.clone().text()).toBe(200)
  return CompletionSchema.parse(await response.json())
}
const press = (card_ids: string[], setup_id: string, with_plan?: boolean) =>
  plays().request(`/plays/accounts/${accountId}/tag`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ card_ids, setup_id, ...(with_plan === undefined ? {} : { with_plan }) }) })

describe('GET /accounts/:id/completion', () => {
  it('lists the range’s cards with no play, oldest first, each as the datasets draw it — a ridden plan not on its own', async () => {
    const read = await completion()
    expect([read.account_id, read.currency, read.from, read.to]).toEqual([accountId, 'USD', D1, D3])
    expect(read.plays.map((row) => [row.journal_day, row.occurred_at.slice(11, 16), row.kind, row.state, row.net_minor])).toEqual([
      [D1, '09:00', 'TRADE', 'CLOSED', 942],
      [D1, '09:30', 'TRADE', 'CLOSED', -471],
      [D1, '10:00', 'TRADE', 'CLOSED', 471],
      [D1, '10:30', 'TRADE', 'CLOSED', -471],
      [D1, '11:00', 'TRADE', 'CLOSED', -235],
      [D2, '09:00', 'TRADE', 'CLOSED', 942],
      [D3, '08:00', 'PLAN', 'MISSED', null],
      [D3, '08:10', 'PLAN', 'MISSED', null],
      [D3, '09:00', 'TRADE', 'OPEN', null],
    ])
    const fromPlan = read.plays[5]
    expect([fromPlan?.direction, fromPlan?.symbol, fromPlan?.entry, fromPlan?.plan_text]).toEqual(['LONG', 'XAUUSD', '4394.12', 'plan'])
    expect(read.plays[0]?.plan_text).toBe('') // a trade from no plan: no plan text, never its own note
    expect(read.plays[6]?.plan_text).toBe('missed') // a plan: its own
  })

  it('takes the range, both ends included', async () => {
    expect((await completion(D2, D2)).plays.map((row) => row.journal_day)).toEqual([D2])
  })

  it('drops a row once its press is written — and with `with_plan`, its ridden plan too, so it never appears', async () => {
    const before = await completion()
    const fromPlan = before.plays[5]?.card_id ?? ''
    const answer = (await (await press([fromPlan], 'SP2L@1.0', true)).json()) as { tagged: string[] }
    expect(answer.tagged).toHaveLength(2) // the trade and its plan
    const after = await completion()
    expect(after.plays).toHaveLength(8)
    expect(after.plays.map((row) => row.card_id)).not.toContain(fromPlan)
  })

  it('lists the plan on its own once its trade was settled without it (today’s strip)', async () => {
    const fromPlan = (await completion()).plays[5]?.card_id ?? ''
    expect((await press([fromPlan], 'NONE')).status).toBe(200)
    const after = await completion()
    expect(after.plays.map((row) => [row.journal_day, row.kind, row.plan_text])).toContainEqual([D2, 'PLAN', 'plan'])
    expect(after.plays).toHaveLength(9)
  })

  it('draws a leg 1 filed before the range, first and dated as it is, when a later leg in the range has no play (reviewer, finding 2)', async () => {
    const add = (card: Card): Card => createCard(temp.db, card, { by: 'owner' })
    const before = '2026-10-19'
    const leg1 = add(makeTradeCard(accountId, { day: before, occurred_at: `${before}T23:50:00+03:30`, volume_lots_hundredths: 1, mt5_ticket: 'DEAL:9001', pyramid_id: 'DEAL:9001', leg_index: 1 }))
    add(makeTradeCard(accountId, { day: D1, occurred_at: `${D1}T00:10:00+03:30`, volume_lots_hundredths: 1, mt5_ticket: 'DEAL:9002', pyramid_id: 'DEAL:9001', leg_index: 2 }))
    const read = await completion()
    expect(read.plays[0]).toMatchObject({ card_id: leg1.id, journal_day: before, state: 'OPEN', entry: '4394.12' })
    expect(read.plays).toHaveLength(10)
  })

  it('is a 404 for no such account and a 400 for a range that ends before it starts', async () => {
    expect((await stats().request(`/accounts/${crypto.randomUUID()}/completion?from=${D1}&to=${D3}`)).status).toBe(404)
    expect((await stats().request(`/accounts/${accountId}/completion?from=${D3}&to=${D1}`)).status).toBe(400)
  })
})
