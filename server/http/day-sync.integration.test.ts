import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCardsTogether } from '../repository/card-batch.ts'
import { createCard, listCardsByDay } from '../repository/cards.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount, makeTradeCard } from '../test-support/fixtures.ts'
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
  const apply = (fingerprint: string | null, ticked: string[]) =>
    app.request('/api/terminal/day-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: DAY, account: account.id, fingerprint, ticked }),
    })
  const cards = (): Card[] => listCardsByDay(temp.db, account.id, DAY)
  return { account, preview, apply, cards }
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
    expect(() => createCardsTogether(temp.db, batch)).toThrow(/DEAL:3 is already on a #trade/)
    expect(cards()).toEqual([])
  })
})
