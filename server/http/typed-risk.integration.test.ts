import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { TypedRiskAnswerSchema } from '../../shared/schemas/typed-risk.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER, listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { makeAccount, makeCard, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A risk typed afterwards, over http** (PLAYS-1C, D-1002; his PLAY-1A Q1, PLAYS-1B Q3, the rulings of 2026-11-14).
 * Typed once into a blank, only on a closed #trade with no recorded R; each press and each undo one line of the card's
 * history; the undo taken for 15 s shown + 5 s grace by the injected clock, then refused — scope-warden's boundaries at
 * 14.9 s, 15 s and 20 s; refused once a recorded stop gives the trade its R.
 *
 * Red-proofs, each against this file alone: the refusal of a trade with a recorded R taken out; the window read as
 * 15 s with no grace; the undo written with no revision. "Typed already" is held twice — the pure refusal and the
 * UPDATE's `risk_typed_minor IS NULL` — and 0071's trigger under both, so taking one out alone stays green, by design.
 */
const T0 = new Date('2026-11-14T10:32:05Z') // 14:02:05 in Tehran — whole seconds, as `nowIsoWithOffset` stores them
let clock = T0
let temp: TempDb
let accountId: string
let otherAccountId: string
const card = (one: Card): Card => createCard(temp.db, one, BY_OWNER)
const closedTrade = (overrides: Partial<Card> = {}): Card => {
  const trade = card(makeTradeCard(accountId, { mt5_ticket: null, ...overrides }))
  card(makeResultCard(accountId, { settles_card_id: trade.id, loss_minor: 600 }))
  return trade
}

beforeEach(() => {
  temp = makeTempDb()
  clock = T0
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari 25K' })).id
  otherAccountId = createAccount(temp.db, makeAccount({ name: 'FeneFX 10K' })).id
})
afterEach(() => { temp.cleanup() })

// The whole app: a refusal is its `WriteRefused` answer, a 400 in words (`error-response.ts`).
const routes = () => createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => clock, newId: () => crypto.randomUUID() })
const type = (card_id: string, risk_minor: unknown, account = accountId) =>
  routes().request(`/api/completion/accounts/${account}/typed-risk`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ card_id, risk_minor }) })
const undo = (cardId: string) => routes().request(`/api/completion/accounts/${accountId}/typed-risk/${cardId}`, { method: 'DELETE' })
const after = (seconds: number): Date => new Date(T0.getTime() + seconds * 1000)
const lines = (id: string) => [...listRevisions(temp.db, id)].sort((a, b) => a.seq - b.seq).flatMap((revision) => revision.changes.filter((change) => change.field.startsWith('risk_typed')))
const refusal = async (response: Response): Promise<string> => {
  expect(response.status).toBe(400)
  return ((await response.json()) as { error: string }).error
}

describe('POST …/typed-risk — his press', () => {
  it('types a closed trade’s risk once, into the blank, with its moment — one line of its history', async () => {
    const trade = closedTrade({ stop_price_scaled: null })
    const response = await type(trade.id, 5_000)
    expect(response.status).toBe(200)
    expect(TypedRiskAnswerSchema.parse(await response.json())).toEqual({ card_id: trade.id, risk_typed_minor: 5_000, risk_typed_at: '2026-11-14T14:02:05+03:30' })
    const row = getCard(temp.db, trade.id)
    expect([row?.risk_typed_minor, row?.risk_typed_at, row?.updated_at]).toEqual([5_000, '2026-11-14T14:02:05+03:30', '2026-11-14T14:02:05+03:30'])
    expect(lines(trade.id)).toEqual([{ field: 'risk_typed_minor', from: null, to: 5_000 }]) // its moment is not a line of its own (his Q2)
  })

  it('refuses it in words: a trade with an R from its stop, an open one, typed already, in the bin, a note, another account’s', async () => {
    expect(await refusal(await type(closedTrade().id, 5_000))).toMatch(/has an R from its stop/)
    expect(await refusal(await type(card(makeTradeCard(accountId, { stop_price_scaled: null })).id, 5_000))).toMatch(/still open/)
    const typed = closedTrade({ stop_price_scaled: null })
    expect((await type(typed.id, 5_000)).status).toBe(200)
    expect(await refusal(await type(typed.id, 6_000))).toMatch(/typed already — it is final/)
    expect(getCard(temp.db, typed.id)?.risk_typed_minor).toBe(5_000)
    const binned = closedTrade({ stop_price_scaled: null })
    temp.db.prepare("UPDATE cards SET deleted_at = '2026-11-14T13:00:00+03:30' WHERE id = ?").run(binned.id)
    expect(await refusal(await type(binned.id, 5_000))).toMatch(/in the bin/)
    expect(await refusal(await type(card(makeCard(accountId, { body: 'a note' })).id, 5_000))).toMatch(/only a trade/)
    expect(await refusal(await type(closedTrade({ stop_price_scaled: null }).id, 5_000, otherAccountId))).toMatch(/not in this account/)
  })

  it('refuses an amount of 0 or less, or not whole minor units, before anything is read', async () => {
    const trade = closedTrade({ stop_price_scaled: null })
    for (const amount of [0, -5_000, 50.5, '50.00']) expect((await type(trade.id, amount)).status).toBe(400)
    expect(getCard(temp.db, trade.id)?.risk_typed_minor).toBeNull()
  })

  it('is refused once the sync records a stop that gives the trade its R — the recorded stop wins', async () => {
    const trade = closedTrade({ stop_price_scaled: null })
    temp.db.prepare("UPDATE cards SET stop_price_scaled = 438_941, stop_source = 'RECORDER', stop_set_broker_time = '2026-11-14T13:02:30' WHERE id = ?").run(trade.id)
    expect(await refusal(await type(trade.id, 5_000))).toMatch(/has an R from its stop/)
  })
})

describe('DELETE …/typed-risk/:cardId — his undo, from the strip', () => {
  it('takes it back at 14.9 s and at 15 s (the grace), each its own line — and refuses it at 20 s: final', async () => {
    const trade = closedTrade({ stop_price_scaled: null })
    await type(trade.id, 5_000)
    clock = after(14.9)
    expect(TypedRiskAnswerSchema.parse(await (await undo(trade.id)).json())).toEqual({ card_id: trade.id, risk_typed_minor: null, risk_typed_at: null })

    clock = T0
    expect((await type(trade.id, 4_500)).status).toBe(200) // blank again after the undo
    clock = after(15)
    expect((await undo(trade.id)).status).toBe(200)

    clock = T0
    await type(trade.id, 4_000)
    clock = after(20)
    expect(await refusal(await undo(trade.id))).toMatch(/15 seconds to take it back have passed — it is final/)
    expect(getCard(temp.db, trade.id)?.risk_typed_minor).toBe(4_000)
    expect(lines(trade.id).map((change) => [change.from, change.to])).toEqual([[null, 5_000], [5_000, null], [null, 4_500], [4_500, null], [null, 4_000]])
  })

  it('refuses an undo of nothing typed, and of a moment stored after now (a clock set back) — it never reopens', async () => {
    expect(await refusal(await undo(closedTrade({ stop_price_scaled: null }).id))).toMatch(/no risk was typed/)
    const trade = closedTrade({ stop_price_scaled: null })
    await type(trade.id, 5_000)
    clock = after(-1)
    expect(await refusal(await undo(trade.id))).toMatch(/typed after this moment by the clock — it is final/)
  })

  it('is never written with a new card — only a restore, as recorded, carries one in', () => {
    const carrying = makeTradeCard(accountId, { stop_price_scaled: null, risk_typed_minor: 5_000, risk_typed_at: '2026-11-14T14:02:05+03:30' })
    expect(() => card(carrying)).toThrow(/never with a new card/)
    expect(createCard(temp.db, carrying, 'as-recorded').risk_typed_minor).toBe(5_000)
  })
})
