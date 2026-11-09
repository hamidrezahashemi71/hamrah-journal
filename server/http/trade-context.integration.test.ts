import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { TradeContextRow } from '../../shared/schemas/trade-context.ts'
import { createAccount } from '../repository/accounts.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { getCard, listAllCards } from '../repository/cards.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A #trade's five context answers over http, written once** (SMB7-B, the owner's SMB7 ruling 5b, D-935) — the brief's
 * tests: answers frozen (a second submit refused, the first standing), a skip stored as SKIPPED, «نمی‌دانم» as UNKNOWN;
 * asked of a MetaTrader #trade only — never a #plan, a #live, a trade he typed or the mechanical player's; and **not a
 * card edit**: no revision, no `updated_at`, so never a #live, even on an open trade (D-911).
 *
 * Red-proofs, each against this file alone: `ON CONFLICT (card_id) DO NOTHING` dropped from `recordContextAnswers` (the
 * second submit was no 409); `skippedIsTheRest` made to pass anything (the answer after a skip was taken — dropping it
 * from `ContextAnswersSchema` alone stays green, since the row's schema refuses it again); the ticket rule dropped from
 * `contextRefusal` (the typed trade took answers).
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let ids: number
const DAY = '2026-11-04'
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
  return ((await response.json()) as { id: string }).id
}

async function card(body: Record<string, unknown>): Promise<Card> {
  const response = await send('POST', '/api/cards', { day: DAY, occurred_at: `${DAY}T10:05:00+03:30`, ...body })
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as Card
}

const answer = (cardId: string, body: unknown) => send('POST', `/api/cards/${cardId}/context`, body)
const rows = (): unknown[] => temp.db.prepare('SELECT * FROM trade_context_answers ORDER BY rowid').all()

const FIVE = { fresh_move: 'NO', volume: 'YES', institutions: 'UNKNOWN', catalyst: 'YES', strength: 'NO' } as const

describe('a #trade’s five context answers', () => {
  it('are written once, as given — «نمی‌دانم» as UNKNOWN — with the moment, and read with the day', async () => {
    const accountId = await account()
    const trade = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:5001', body: 'Long from the sweep.' })
    const response = await answer(trade.id, FIVE)
    expect(response.status).toBe(201)
    const row: TradeContextRow = { card_id: trade.id, account_id: accountId, ...FIVE, answered_at: `${DAY}T10:15:00+03:30` }
    expect(await response.json()).toEqual(row)
    expect(rows()).toEqual([row])
    const day = (await (await send('GET', `/api/accounts/${accountId}/days/${DAY}`)).json()) as { context_answers: TradeContextRow[] }
    expect(day.context_answers).toEqual([row])
  })

  it('refuse a second submit — 409, the first answers standing, nothing written', async () => {
    const accountId = await account()
    const trade = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:5002' })
    expect((await answer(trade.id, FIVE)).status).toBe(201)
    const second = await answer(trade.id, { fresh_move: 'YES', volume: 'YES', institutions: 'YES', catalyst: 'YES', strength: 'YES' })
    expect(second.status).toBe(409)
    expect(await second.json()).toEqual({ error: 'already answered' })
    expect(rows()).toEqual([expect.objectContaining(FIVE)])
  })

  it('store a skip as SKIPPED: from the offer, all five; at the third question, the two answers and three skipped', async () => {
    const accountId = await account()
    const offer = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:5003' })
    const third = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:5004' })
    const skipped = { fresh_move: 'SKIPPED', volume: 'SKIPPED', institutions: 'SKIPPED', catalyst: 'SKIPPED', strength: 'SKIPPED' }
    expect((await answer(offer.id, skipped)).status).toBe(201)
    expect((await answer(third.id, { fresh_move: 'YES', volume: 'UNKNOWN', institutions: 'SKIPPED', catalyst: 'SKIPPED', strength: 'SKIPPED' })).status).toBe(201)
    expect(rows()).toEqual([
      expect.objectContaining({ card_id: offer.id, ...skipped }),
      expect.objectContaining({ card_id: third.id, fresh_move: 'YES', volume: 'UNKNOWN', institutions: 'SKIPPED', catalyst: 'SKIPPED', strength: 'SKIPPED' }),
    ])
  })

  it.each([
    ['an answer after a skip', { ...FIVE, volume: 'SKIPPED' }],
    ['a question left out', { fresh_move: 'NO', volume: 'YES', institutions: 'UNKNOWN', catalyst: 'YES' }],
    ['a question as null — null is "never asked", never an answer', { ...FIVE, strength: null }],
    ['a value of no question', { ...FIVE, catalyst: 'MAYBE' }],
    ['a sixth key', { ...FIVE, mood: 'YES' }],
  ])('refuse %s — 400, nothing written', async (_name, body) => {
    const accountId = await account()
    const trade = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:5005' })
    expect((await answer(trade.id, body)).status).toBe(400)
    expect(rows()).toEqual([])
  })

  it('are no edit of the card: no revision, no updated_at — and so no #live, on a trade MetaTrader holds open', async () => {
    const accountId = await account()
    const trade = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:5006', body: 'Open.' })
    const revisions = listRevisions(temp.db, trade.id).length
    expect((await answer(trade.id, FIVE)).status).toBe(201)
    expect(getCard(temp.db, trade.id)?.updated_at).toBe(trade.updated_at)
    expect(listRevisions(temp.db, trade.id)).toHaveLength(revisions)
    expect(listAllCards(temp.db).filter((one) => one.live_of_card_id !== null)).toEqual([])
  })
})

describe('asked of a MetaTrader #trade of his, and of nothing else', () => {
  it('refuse a #plan, a #live of the trade and a trade he typed — 400, each with its reason', async () => {
    const accountId = await account()
    const plan = await card({ account_id: accountId, kind: 'PLAN', body: 'Short at the high.' })
    const typed = await card({ account_id: accountId, kind: 'TRADE', body: 'Back-filled.' })
    const trade = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:5007', body: 'Long.' })
    expect((await send('PATCH', `/api/cards/${trade.id}`, { body: 'Long. Stop under the low.' })).status).toBe(200)
    const live = listAllCards(temp.db).find((one) => one.live_of_card_id === trade.id)
    expect(live).toBeDefined()
    for (const [id, reason] of [[plan.id, /never asked/], [live?.id ?? '', /never asked/], [typed.id, /MetaTrader does not hold/]] as const) {
      const response = await answer(id, FIVE)
      expect(response.status).toBe(400)
      expect(JSON.stringify(await response.json())).toMatch(reason)
    }
    expect(rows()).toEqual([])
  })

  it('refuse a card in the bin, and one the journal never held — 404', async () => {
    const accountId = await account()
    const trade = await card({ account_id: accountId, kind: 'TRADE', mt5_ticket: 'DEAL:5008' })
    expect((await send('DELETE', `/api/cards/${trade.id}`)).status).toBe(200)
    expect((await answer(trade.id, FIVE)).status).toBe(404)
    expect((await answer('00000000-0000-4000-8000-00000000ffff', FIVE)).status).toBe(404)
    expect(rows()).toEqual([])
  })

  it('refuse the simulator’s mechanical player’s trade (SIM-4)', async () => {
    const mine = createAccount(temp.db, makeAccount({ name: 'Mine', account_type: 'SIM' }))
    const twin = createAccount(temp.db, makeAccount({ name: 'Twin', account_type: 'SIM' }))
    addSimPlayer(temp.db, 'SIM', { account_id: twin.id, of_account_id: mine.id, is_on: true, switched_at: '2026-10-28T05:00:00Z', created_at: '2026-10-28T05:00:00Z' })
    const id = '00000000-0000-4000-8000-00000000aaaa'
    temp.db.prepare('INSERT INTO cards (id, account_id, day, kind, occurred_at, body, created_at, updated_at, sort_index, mt5_ticket) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)')
      .run(id, twin.id, DAY, 'TRADE', `${DAY}T10:00:00+03:30`, 'Mechanical.', `${DAY}T10:00:00+03:30`, `${DAY}T10:00:00+03:30`, 'DEAL:5009')
    expect((await answer(id, FIVE)).status).toBe(400)
    expect(rows()).toEqual([])
  })
})
