import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import { createAccount } from '../repository/accounts.ts'
import { applyDaySyncWrites } from '../repository/card-batch.ts'
import { createCard, getCard, listCardsByDay, listOpenPlans } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount, makeCardOfKind, makeTradeCard } from '../test-support/fixtures.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **The day sync's preview and apply, through the real app, against a stand-in connector serving his
 * 2026-10-06** (day 23A-2). Written before any control exists (scope-warden): the apply is a write of several
 * cards at once, and what it must never do — write half, write twice, or write what he did not see — is
 * proved here first.
 */

let temp: TempDb
let fake: Server | null = null
const originalTz = process.env.TZ

beforeAll(() => {
  process.env.TZ = 'Asia/Tehran' // which local day a deal falls on is his machine's (D-321)
})
afterAll(() => {
  process.env.TZ = originalTz
})
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

const DAY = '2026-10-06'
const AT = '2026-10-08T12:00:00+03:30'
const HIS_LOGIN = 53_196_379
const OPENINGS = ['DEAL:341997839', 'DEAL:342046468', 'DEAL:342074340']

async function connectorServing(snapshot: DealsSnapshot): Promise<TerminalSource> {
  fake = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(snapshot))
  })
  await new Promise<void>((resolve) => { fake?.listen(0, '127.0.0.1', resolve) })
  return connectorAt(`http://127.0.0.1:${String((fake.address() as AddressInfo).port)}`)
}

async function journal(snapshot: DealsSnapshot = DEALS) {
  const source = await connectorServing(snapshot)
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db)
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: HIS_LOGIN }))

  const preview = async (): Promise<DaySyncAnswer> =>
    (await (await app.request(`/api/terminal/day-sync?day=${DAY}&account=${account.id}`)).json()) as DaySyncAnswer
  const apply = (fingerprint: string | null, ticked: string[], linked?: string[]) =>
    app.request('/api/terminal/day-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: DAY, account: account.id, fingerprint, ticked, ...(linked === undefined ? {} : { linked }) }),
    })
  /** The whole request, for the fields `apply` does not name. */
  const send = (fingerprint: string | null, choices: { ticked: string[]; linked: string[]; with_plan: string[] }) =>
    app.request('/api/terminal/day-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: DAY, account: account.id, fingerprint, ...choices }),
    })
  const cards = (): Card[] => listCardsByDay(temp.db, account.id, DAY)
  return { account, preview, apply, send, cards }
}

const midnight = 1_791_244_800
/** A Buy Limit set up and filled on 10-06, and its deal — a plan row and the trade recorded from it. */
const PLAN_AND_TRADE: DealsSnapshot = {
  ...DEALS,
  orders: [{
    ticket: 'ORDER:900000010', symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'FILLED',
    setup_unix: midnight + 43_200, done_unix: midnight + 43_800, position_id: 900_000_010, volume_lots_hundredths: 10,
    price_scale: 100, entry_scaled: 414_000, stop_scaled: 413_500, target_scaled: 415_000,
  }],
  deals: [{
    ticket: 'DEAL:900000011', order: 900_000_010, position_id: 900_000_010, symbol: 'XAUUSD', deal_type: 'BUY',
    entry: 'IN', price_scale: 100, price_scaled: 414_000, volume_lots_hundredths: 10, commission_minor: -70,
    swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: midnight + 43_800,
  }],
}

describe('preview, then one confirm', () => {
  it('writes exactly the rows he left ticked, with the broker’s figures, on the tab’s day', async () => {
    const { preview, apply, cards } = await journal()
    const seen = await preview()
    expect(seen.proposal?.ok === true && seen.proposal.rows.map((row) => row.ticket)).toEqual(OPENINGS)
    expect(cards()).toEqual([])

    const response = await apply(seen.fingerprint, ['DEAL:341997839', 'DEAL:342074340'])
    expect(response.status).toBe(201)

    const written = cards()
    expect(written.map((card) => card.mt5_ticket)).toEqual(['DEAL:341997839', 'DEAL:342074340'])
    expect(written[0]).toMatchObject({
      kind: 'TRADE', day: DAY, symbol: 'XAUUSD', entry_price_scaled: 414_674, commission_minor: -7, swap_minor: 0,
      mt5_broker_time: '2026-10-06T11:35:33', occurred_at: '2026-10-06T12:05:33+03:30', body: '', timeframe: null,
      risk_pct_bp: null, stop_price_scaled: null,
    })
  })

  it('writes nothing the second time: every row is already synced', async () => {
    const { preview, apply, cards } = await journal()
    const first = await preview()
    expect((await apply(first.fingerprint, OPENINGS)).status).toBe(201)

    const second = await preview()
    expect(second.proposal?.ok === true && second.proposal.rows).toEqual([])
    expect(second.proposal?.ok === true && second.proposal.synced.map((row) => row.ticket)).toEqual(OPENINGS)
    expect((await apply(second.fingerprint, [])).status).toBe(201)
    expect(cards()).toHaveLength(3)
  })

  /**
   * **The fingerprint is what stops a write he did not see.** Between his preview and his confirm he types the
   * 0.15-lot trade by hand. A fresh proposal would now leave that deal unticked beside its twin (D-311) — and
   * his stale confirm still names it. Without the fingerprint the sync would write a second card beside his own.
   */
  it('refuses a confirm made against a preview that is no longer true, and writes nothing', async () => {
    const { account, preview, apply, cards } = await journal()
    const seen = await preview()
    const typed = createCard(temp.db, makeTradeCard(account.id, {
      day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', volume_lots_hundredths: 15,
    }))

    const response = await apply(seen.fingerprint, OPENINGS)
    expect(response.status).toBe(409)
    expect(cards().map((card) => card.id)).toEqual([typed.id])
  })

  it('refuses a ticket that is not a row of the preview', async () => {
    const { preview, apply, cards } = await journal()
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['DEAL:342001982'])).status).toBe(400) // a closing deal: 23B's
    expect(cards()).toEqual([])
  })

  it('writes a plan and the trade recorded from it together, the link pointing at the new plan', async () => {
    const { preview, apply, cards } = await journal(PLAN_AND_TRADE)
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['ORDER:900000010', 'DEAL:900000011'])).status).toBe(201)

    const [plan, trade] = cards()
    expect(plan).toMatchObject({ kind: 'PLAN', mt5_ticket: 'ORDER:900000010', plan_source: 'PENDING_ORDER' })
    expect(trade).toMatchObject({ kind: 'TRADE', mt5_ticket: 'DEAL:900000011', from_plan_card_id: plan?.id })
  })

  it('refuses the trade without the plan row it is recorded from, and writes nothing', async () => {
    const { preview, apply, cards } = await journal(PLAN_AND_TRADE)
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['DEAL:900000011'])).status).toBe(400)
    expect(cards()).toEqual([])
  })
})

describe('the cards are written together or not at all', () => {
  /**
   * A refusal on the third card — its ticket already on a live `#trade` — must leave the first two unwritten:
   * one confirm is one transaction (§2). Red-proofed by writing the three without the transaction.
   */
  it('leaves nothing behind when the last card is refused', async () => {
    const { account, cards } = await journal()
    createCard(temp.db, makeTradeCard(account.id, { day: '2026-10-05', mt5_ticket: 'DEAL:3' }))
    const batch = ['DEAL:1', 'DEAL:2', 'DEAL:3'].map((ticket, index) =>
      makeTradeCard(account.id, { day: DAY, mt5_ticket: ticket, sort_index: index }),
    )
    expect(() => applyDaySyncWrites(temp.db, batch.map((card) => ({ create: card })), AT)).toThrow(/DEAL:3 is already on a #trade/)
    expect(cards()).toEqual([])
  })
})

describe('linking a #trade he typed to its deal (R-a, D-311, D-323)', () => {
  /** His 0.15-lot deal at 15:16:13, and the `#trade` he typed for it at 15:22 — with his own words and prices. */
  const typedFor = (accountId: string, overrides: Partial<Card> = {}) => createCard(temp.db, makeTradeCard(accountId, {
    day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', volume_lots_hundredths: 15, body: 'Took the sweep.',
    entry_price_scaled: 416_000, stop_price_scaled: 415_500, target_price_scaled: 417_000, ...overrides,
  }))

  it('fills only his card’s blank columns: the ticket, the costs, the stamp — his words, prices and time stay', async () => {
    const { account, preview, apply, cards } = await journal()
    const typed = typedFor(account.id)
    const seen = await preview()
    expect((await apply(seen.fingerprint, [], ['DEAL:342074340'])).status).toBe(201)

    expect(cards().map((card) => card.id)).toEqual([typed.id]) // no second card
    const linked = getCard(temp.db, typed.id)
    expect(linked).toMatchObject({
      mt5_ticket: 'DEAL:342074340', commission_minor: -113, swap_minor: 0, mt5_broker_time: '2026-10-06T14:46:13',
      body: 'Took the sweep.', entry_price_scaled: 416_000, stop_price_scaled: typed.stop_price_scaled,
      occurred_at: typed.occurred_at, timeframe: typed.timeframe, from_plan_card_id: null,
    })
    expect(linked?.updated_at).not.toBe(typed.updated_at)

    /** And the next sync calls that deal already synced. */
    const again = await preview()
    expect(again.proposal?.ok === true && again.proposal.synced.map((row) => row.ticket)).toContain('DEAL:342074340')
  })

  /** **A value he typed is never replaced**: the engine leaves it out of what a link fills (D-323). */
  it('keeps a commission he typed, and the link to a plan he chose', async () => {
    const { account, preview, apply } = await journal()
    const chosen = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: DAY, symbol: 'XAUUSD' }))
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
      day: DAY, mt5_ticket: 'POSITION:385816903', plan_source: 'OPEN_POSITION', symbol: 'XAUUSD',
    }))
    const typed = typedFor(account.id, { commission_minor: -100, from_plan_card_id: chosen.id })
    const seen = await preview()
    expect((await apply(seen.fingerprint, [], ['DEAL:342074340'])).status).toBe(201)
    expect(getCard(temp.db, typed.id)).toMatchObject({ mt5_ticket: 'DEAL:342074340', commission_minor: -100, from_plan_card_id: chosen.id })
  })

  it('fills the plan link from the deal’s ticket, and that plan stops counting as open', async () => {
    const { account, preview, apply } = await journal()
    const plan = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
      day: DAY, mt5_ticket: 'POSITION:385816903', plan_source: 'OPEN_POSITION',
      symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 416_000, stop_price_scaled: 415_500, target_price_scaled: 417_000, volume_lots_hundredths: 15,
    }))
    const typed = typedFor(account.id)
    expect(listOpenPlans(temp.db, account.id).map((card) => card.id)).toContain(plan.id)

    const seen = await preview()
    expect((await apply(seen.fingerprint, [], ['DEAL:342074340'])).status).toBe(201)
    expect(getCard(temp.db, typed.id)?.from_plan_card_id).toBe(plan.id)
    expect(listOpenPlans(temp.db, account.id).map((card) => card.id)).not.toContain(plan.id)
  })

  it('refuses a row both written and linked, and a link with no card of his to link to', async () => {
    const { account, preview, apply, cards } = await journal()
    typedFor(account.id)
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['DEAL:342074340'], ['DEAL:342074340'])).status).toBe(400)
    expect((await apply(seen.fingerprint, [], ['DEAL:341997839'])).status).toBe(400)
    expect(cards().every((card) => card.mt5_ticket === null)).toBe(true)
  })

  it('refuses a linked trade whose plan row of this sync is left out, and writes nothing', async () => {
    const { account, preview, apply, cards } = await journal(PLAN_AND_TRADE)
    const typed = createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: '2026-10-06T12:40:00+03:30', volume_lots_hundredths: 10 }))
    const seen = await preview()
    expect((await apply(seen.fingerprint, [], ['DEAL:900000011'])).status).toBe(400)
    expect(cards().map((card) => [card.id, card.mt5_ticket])).toEqual([[typed.id, null]])

    /** With its plan row written, the typed trade is linked to the new plan. */
    expect((await apply(seen.fingerprint, ['ORDER:900000010'], ['DEAL:900000011'])).status).toBe(201)
    const plan = cards().find((card) => card.mt5_ticket === 'ORDER:900000010')
    expect(getCard(temp.db, typed.id)).toMatchObject({ mt5_ticket: 'DEAL:900000011', from_plan_card_id: plan?.id })
  })

  /**
   * **And the repository refuses to replace it even when asked** — the guarantee is not a property of the caller
   * (D-087). Red-proofed: it guards twice, reading which columns are blank and saying `AND <col> IS NULL` in each
   * UPDATE. Either alone keeps -1.00; with both removed this goes red, -1.13 written over his figure.
   */
  it('fills a blank and leaves a typed value, whatever the caller sends', async () => {
    const { account } = await journal()
    const typed = typedFor(account.id, { commission_minor: -100 })
    applyDaySyncWrites(temp.db, [{ fill: { card_id: typed.id, values: { mt5_ticket: 'DEAL:7', commission_minor: -113, swap_minor: 0 } } }], AT)
    expect(getCard(temp.db, typed.id)).toMatchObject({ mt5_ticket: 'DEAL:7', commission_minor: -100, swap_minor: 0, updated_at: AT })
  })

  /** A plan link asked for where he chose another is refused, never dropped as a quiet success. */
  it('refuses a plan link onto a card already recorded from another plan, and writes nothing', async () => {
    const { account } = await journal()
    const chosen = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: DAY, symbol: 'XAUUSD' }))
    const other = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: DAY, symbol: 'XAUUSD' }))
    const typed = typedFor(account.id, { from_plan_card_id: chosen.id })
    expect(() => applyDaySyncWrites(temp.db, [{ fill: { card_id: typed.id, values: { mt5_ticket: 'DEAL:8', from_plan_card_id: other.id } } }], AT))
      .toThrow(/already recorded from/)
    expect(getCard(temp.db, typed.id)).toMatchObject({ mt5_ticket: null, from_plan_card_id: chosen.id })
  })

  /** One confirm is one transaction, links included: a refused link undoes the cards written before it. */
  it('leaves nothing behind when a link after a written card is refused', async () => {
    const { account, cards } = await journal()
    const typed = typedFor(account.id, { mt5_ticket: 'DEAL:5' })
    const card = makeTradeCard(account.id, { day: DAY, mt5_ticket: 'DEAL:1' })
    expect(() => applyDaySyncWrites(temp.db, [{ create: card }, { fill: { card_id: typed.id, values: { mt5_ticket: 'DEAL:2' } } }], AT))
      .toThrow(/already holds DEAL:5/)
    expect(cards().map((row) => row.mt5_ticket)).toEqual(['DEAL:5'])
  })
})

describe('a deal whose #trade he deleted (D-324)', () => {
  it('is offered again on skip, naming the deleted card — and a restore before the confirm is a 409', async () => {
    const { account, preview, apply } = await journal()
    const first = await preview()
    expect((await apply(first.fingerprint, ['DEAL:341997839'])).status).toBe(201)
    const [synced] = listCardsByDay(temp.db, account.id, DAY)
    deleteCard(temp.db, synced?.id ?? '', '2026-10-07T09:00:00+03:30')

    const seen = await preview()
    const row = seen.proposal?.ok === true ? seen.proposal.rows.find((one) => one.ticket === 'DEAL:341997839') : undefined
    expect(row).toMatchObject({ choice: 'skip', deleted: { card_id: synced?.id, deleted_at: '2026-10-07T09:00:00+03:30' } })

    temp.db.prepare('UPDATE cards SET deleted_at = NULL WHERE id = ?').run(synced?.id)
    expect((await apply(seen.fingerprint, ['DEAL:341997839'])).status).toBe(409)
  })
})

describe('his 10-06 pair: a #plan and a #trade he typed, and the market deal they were (D-326)', () => {
  const pair = (accountId: string) => {
    const position = { symbol: 'XAUUSD', direction: 'LONG' as const, volume_lots_hundredths: 15, entry_price_scaled: 416_000, stop_price_scaled: 415_500, target_price_scaled: 417_000 }
    const plan = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, { day: DAY, occurred_at: '2026-10-06T15:21:00+03:30', ...position }))
    const trade = createCard(temp.db, makeTradeCard(accountId, { day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', ...position }))
    return { plan, trade }
  }

  it('links the trade to the deal and to his plan, and the plan stops counting as open', async () => {
    const { account, preview, send } = await journal()
    const { plan, trade } = pair(account.id)
    const seen = await preview()
    const row = seen.proposal?.ok === true ? seen.proposal.rows.find((one) => one.ticket === 'DEAL:342074340') : undefined
    expect([row?.choice, row?.twin?.card_id, row?.plan_twin?.card_id]).toEqual(['skip', trade.id, plan.id])

    const response = await send(seen.fingerprint, { ticked: [], linked: ['DEAL:342074340'], with_plan: ['DEAL:342074340'] })
    expect(response.status).toBe(201)
    expect(getCard(temp.db, trade.id)).toMatchObject({ mt5_ticket: 'DEAL:342074340', from_plan_card_id: plan.id, commission_minor: -113 })
    expect(getCard(temp.db, plan.id)?.mt5_ticket).toBeNull() // a market deal has no order to give his plan
    expect(listOpenPlans(temp.db, account.id).map((card) => card.id)).not.toContain(plan.id)
  })

  it('refuses his plan chosen for a row he skipped, and a plan on a row it was not offered for', async () => {
    const { account, preview, send } = await journal()
    const { plan } = pair(account.id)
    const seen = await preview()
    expect((await send(seen.fingerprint, { ticked: [], linked: [], with_plan: ['DEAL:342074340'] })).status).toBe(400)
    expect((await send(seen.fingerprint, { ticked: ['DEAL:341997839'], linked: [], with_plan: ['DEAL:341997839'] })).status).toBe(400)
    expect(listOpenPlans(temp.db, account.id).map((card) => card.id)).toContain(plan.id)
  })
})
