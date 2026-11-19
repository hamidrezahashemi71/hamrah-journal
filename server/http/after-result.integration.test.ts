import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { AfterResultFact, PendingResults } from '../../shared/schemas/after-result.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { addDayMood } from '../repository/day-moods.ts'
import { makeAccount, makeCard, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **The questions after a result over http** (HOUG-1 items 1 + 6, D-1024): today's closing results — the last part of a
 * split close, never the first — each asking only what is missing; «طبق پلن؟» into the blank only, with its revision;
 * the trigger once; the refusals; none asked in the simulator.
 *
 * Red-proofs, each against this file alone: `plan_adherence IS NULL` dropped from `answerAdherence` (the second answer
 * replaced the first); `ON CONFLICT (card_id) DO NOTHING` dropped from `recordEntryTrigger` (the second press was no
 * 409); the ticket rule dropped from `afterResultRefusal` (the typed trade took an answer); `withAllLegs` returning its
 * trades alone (the pyramid opened days before was asked at its first part, and on leg 2).
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let ids: number
const DAY = '2026-11-19'
const NOW = new Date(`${DAY}T10:15:00+03:30`)

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot,
    now: () => NOW,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  })
})
afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body?: unknown) =>
  app.request(url, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })

async function account(): Promise<string> {
  const response = await send('POST', '/api/accounts', { name: 'Alpari-25K', account_type: 'PROP', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 2_500_000 })
  expect(response.status, await response.clone().text()).toBe(201)
  return ((await response.json()) as { id: string }).id
}
/** The simulator makes its own account (the route refuses the type), so the test does as it does. */
const simAccount = (): string => createAccount(temp.db, makeAccount({ name: 'شبیه‌ساز', account_type: 'SIM' })).id

let sort = 0
const synced = (card: Card): Card => createCard(temp.db, { ...card, sort_index: ++sort }, { by: 'sync' })
const trade = (accountId: string, overrides: Partial<Card> = {}): Card =>
  synced(makeTradeCard(accountId, { day: DAY, occurred_at: `${DAY}T09:30:00+03:30`, mt5_ticket: 'DEAL:7001', volume_lots_hundredths: 330, ...overrides }))
const close = (accountId: string, settles: string, time: string, volume: number): Card =>
  synced(makeResultCard(accountId, {
    day: DAY, occurred_at: `${DAY}T${time}:00+03:30`, mt5_ticket: `DEAL:${String(8000 + sort)}`, settles_card_id: settles, closed_volume_lots_hundredths: volume, loss_minor: 3100, profit_minor: 0,
  }))

const pending = async (accountId: string): Promise<PendingResults> => (await (await send('GET', `/api/after-result/accounts/${accountId}/pending`)).json()) as PendingResults
const asked = (results: PendingResults): [string, string][] => results.results.map((fact) => [fact.result_card_id, fact.trade_card_id])

describe('today’s closing results', () => {
  it('are the last part of a split close, never the first — each asking only what is missing', async () => {
    const accountId = await account()
    const position = trade(accountId)
    close(accountId, position.id, '10:00', 165)
    const last = close(accountId, position.id, '10:10', 165)
    const read = await pending(accountId)
    expect(read.day).toBe(DAY)
    expect(asked(read)).toEqual([[last.id, position.id]])
    expect(read.results[0]).toMatchObject({ mood: null, adherence: null, trigger: null, trigger_asked: true })

    // «حالت الان؟» answered — a day_moods row at or after the close, the row the mood's route writes (mounted with the
    // live services, so written here as it writes it).
    addDayMood(temp.db, { id: '00000000-0000-4000-8000-0000000000aa', account_id: accountId, broker_day: DAY, at: '2026-11-19T06:45:00.000Z', mood: 'TIRED', note: null })
    expect((await pending(accountId)).results[0]).toMatchObject({ mood: 'TIRED', adherence: null })

    expect((await send('POST', `/api/cards/${position.id}/adherence`, { plan_adherence: 'NO' })).status).toBe(200)
    expect((await send('POST', `/api/cards/${position.id}/entry-trigger`, { entry_trigger: 'RECOVER_LOSS' })).status).toBe(201)
    expect(asked(await pending(accountId))).toEqual([])

    const day = (await (await send('GET', `/api/accounts/${accountId}/days/${DAY}`)).json()) as { after_result: AfterResultFact[] }
    expect(day.after_result).toEqual([expect.objectContaining({ result_card_id: last.id, mood: 'TIRED', adherence: 'NO', trigger: 'RECOVER_LOSS' })])
  })

  it('are none in the simulator (his D4)', async () => {
    const accountId = simAccount()
    close(accountId, trade(accountId).id, '10:00', 330)
    expect(asked(await pending(accountId))).toEqual([])
  })
})

describe('a pyramid opened days before its closes (data-integrity-reviewer’s M1) — judged whole, asked on leg 1', () => {
  const EARLIER = '2026-11-13'
  const legs = (accountId: string): [Card, Card] => [
    trade(accountId, { day: EARLIER, occurred_at: `${EARLIER}T10:00:00+03:30`, mt5_ticket: 'DEAL:7101', pyramid_id: 'DEAL:7101', leg_index: 1, volume_lots_hundredths: 100 }),
    trade(accountId, { day: EARLIER, occurred_at: `${EARLIER}T10:30:00+03:30`, mt5_ticket: 'DEAL:7102', pyramid_id: 'DEAL:7101', leg_index: 2, volume_lots_hundredths: 100 }),
  ]

  it('netting: both closes settle leg 1 — the second is the closing one, never the first', async () => {
    const accountId = await account()
    const [leg1] = legs(accountId)
    close(accountId, leg1.id, '10:00', 100)
    const last = close(accountId, leg1.id, '10:10', 100)
    expect(asked(await pending(accountId))).toEqual([[last.id, leg1.id]])
  })

  it('hedging: leg 1 closed on its own day, leg 2 today — asked today, on leg 1', async () => {
    const accountId = await account()
    const [leg1, leg2] = legs(accountId)
    synced(makeResultCard(accountId, {
      day: EARLIER, occurred_at: `${EARLIER}T15:00:00+03:30`, mt5_ticket: 'DEAL:8999', settles_card_id: leg1.id, closed_volume_lots_hundredths: 100, profit_minor: 0, loss_minor: 3100,
    }))
    const last = close(accountId, leg2.id, '10:00', 100)
    expect(asked(await pending(accountId))).toEqual([[last.id, leg1.id]])
  })

  it('hedging: leg 2 closed today while leg 1 is still open — nothing is asked', async () => {
    const accountId = await account()
    const [, leg2] = legs(accountId)
    close(accountId, leg2.id, '10:00', 100)
    expect(asked(await pending(accountId))).toEqual([])
  })

  it('refuses an answer on a later leg while its leg 1 is held — the position is answered on leg 1', async () => {
    const accountId = await account()
    const [, leg2] = legs(accountId)
    expect((await send('POST', `/api/cards/${leg2.id}/adherence`, { plan_adherence: 'NO' })).status).toBe(400)
    expect((await send('POST', `/api/cards/${leg2.id}/entry-trigger`, { entry_trigger: 'BOREDOM' })).status).toBe(400)
  })
})

describe('«طبق پلن؟» from the dialog', () => {
  it('fills the blank once, with its revision — a second answer is a 409 and the first stands', async () => {
    const accountId = await account()
    const position = trade(accountId)
    const revisions = listRevisions(temp.db, position.id).length
    const first = await send('POST', `/api/cards/${position.id}/adherence`, { plan_adherence: 'PARTLY' })
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ card_id: position.id, plan_adherence: 'PARTLY' })
    expect(listRevisions(temp.db, position.id)).toHaveLength(revisions + 1)

    const second = await send('POST', `/api/cards/${position.id}/adherence`, { plan_adherence: 'YES' })
    expect(second.status).toBe(409)
    expect(await second.json()).toEqual({ error: 'already answered' })
    expect(getCard(temp.db, position.id)?.plan_adherence).toBe('PARTLY')
    expect(listRevisions(temp.db, position.id)).toHaveLength(revisions + 1)
  })

  it('never replaces the trade form’s answer', async () => {
    const accountId = await account()
    const position = trade(accountId, { plan_adherence: 'YES' })
    expect((await send('POST', `/api/cards/${position.id}/adherence`, { plan_adherence: 'NO' })).status).toBe(409)
    expect(getCard(temp.db, position.id)?.plan_adherence).toBe('YES')
  })
})

describe('what brought him in', () => {
  it('is written once, with its moment — a second press is a 409', async () => {
    const accountId = await account()
    const position = trade(accountId)
    const first = await send('POST', `/api/cards/${position.id}/entry-trigger`, { entry_trigger: 'BOREDOM' })
    expect(first.status).toBe(201)
    expect(await first.json()).toEqual({ card_id: position.id, account_id: accountId, entry_trigger: 'BOREDOM', answered_at: `${DAY}T10:15:00+03:30` })
    expect((await send('POST', `/api/cards/${position.id}/entry-trigger`, { entry_trigger: 'CLEAR_SETUP' })).status).toBe(409)
    expect(temp.db.prepare('SELECT entry_trigger FROM entry_triggers').all()).toEqual([{ entry_trigger: 'BOREDOM' }])
  })

  it('is refused for a trade he typed, a card of another kind, a card not in the journal, or no answer', async () => {
    const accountId = await account()
    const typed = trade(accountId, { mt5_ticket: null, mt5_position_ticket: null })
    const plan = synced(makeCard(accountId, { kind: 'PLAN', day: DAY }))
    for (const [url, body] of [[`/api/cards/${typed.id}/entry-trigger`, { entry_trigger: 'BOREDOM' }], [`/api/cards/${typed.id}/adherence`, { plan_adherence: 'NO' }], [`/api/cards/${plan.id}/entry-trigger`, { entry_trigger: 'BOREDOM' }]] as const) {
      expect((await send('POST', url, body)).status).toBe(400)
    }
    expect((await send('POST', '/api/cards/00000000-0000-4000-8000-999999999999/entry-trigger', { entry_trigger: 'BOREDOM' })).status).toBe(404)
    expect((await send('POST', `/api/cards/${trade(accountId, { mt5_ticket: 'DEAL:7002' }).id}/entry-trigger`, { entry_trigger: 'BORED' })).status).toBe(400)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM entry_triggers').get()).toEqual({ n: 0 })
  })
})
