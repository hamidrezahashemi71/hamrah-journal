import { createServer, type Server } from 'node:http'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { DEFINITIONS_BEFORE_0027, definitionBefore0027 } from '../../shared/definitions-before-0027.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import { createAccount } from '../repository/accounts.ts'
import { applyDaySyncWrites } from '../repository/card-batch.ts'
import { createCard, getCard, listCardsByDay, updateCard } from '../repository/cards.ts'
import { defineInstrument } from '../repository/define-instrument.ts'
import { getInstrument } from '../repository/instruments.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { listScenarioMembers } from '../repository/scenario-groups.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { DEALS, SYNTHETIC_THREE_DECIMAL_DEALS, SYNTHETIC_THREE_DECIMAL_LOGIN } from '../test-support/deals-snapshot.ts'
import { fakeConnector, type FakeConnector } from '../test-support/fake-connector.ts'
import { makeAccount, makeCardOfKind, makeTradeCard } from '../test-support/fixtures.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { pauseFrom } from '../test-support/day-pause.ts'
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
/** His two closes of 10-06: 342001982 closes the gold 0.01 (341997839), 342133428 the gold 0.15 (342074340). */
const CLOSES = ['DEAL:342001982', 'DEAL:342133428']
/** His three pending orders of 10-06 that ended unfilled: plans he may write, already closed, unticked (23B-5, D-359). */
const CANCELLED = ['ORDER:385835207', 'ORDER:385835371', 'ORDER:385836186']

async function connectorServing(snapshot: DealsSnapshot): Promise<TerminalSource> {
  fake = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(snapshot))
  })
  const port = await listenFetchable(fake)
  return connectorAt(`http://127.0.0.1:${String(port)}`)
}

async function journal(snapshot: DealsSnapshot = DEALS) {
  const source = await connectorServing(snapshot)
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db)
  // As his 53196379 stands (23B-4): opened on 10-06 with 10,000.00 — the sum of the ten deposits in `DEALS`, which the
  // exact-sum rule therefore covers, so none is a `#balance` row here (D-339).
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: HIS_LOGIN, opened_on: '2026-10-06', initial_balance_minor: 1_000_000 }))

  const preview = async (): Promise<DaySyncAnswer> =>
    (await (await app.request(`/api/terminal/day-sync?day=${DAY}&account=${account.id}`)).json()) as DaySyncAnswer
  const apply = (fingerprint: string | null, ticked: string[], linked?: string[]) =>
    app.request('/api/terminal/day-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: DAY, account: account.id, fingerprint, ticked, ...(linked === undefined ? {} : { linked }) }),
    })
  /** The whole request, for the fields `apply` does not name. */
  const send = (fingerprint: string | null, choices: { ticked: string[]; linked: string[]; with_plan: string[]; not_adds?: string[] }) =>
    app.request('/api/terminal/day-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: DAY, account: account.id, fingerprint, ...choices }),
    })
  const cards = (): Card[] => listCardsByDay(temp.db, account.id, DAY)
  /** The balance the month header shows — the one path every balance is read through. */
  const balance = async (): Promise<number> =>
    ((await (await app.request(`/api/accounts/${account.id}/months/2026-10`)).json()) as { balance_minor: number }).balance_minor
  return { app, account, preview, apply, send, cards, balance }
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
    expect(seen.proposal?.ok === true && seen.proposal.rows.map((row) => row.ticket)).toEqual([...CANCELLED, ...OPENINGS, ...CLOSES])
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
    expect((await apply(first.fingerprint, [...OPENINGS, ...CLOSES])).status).toBe(201)

    const second = await preview()
    // Only the cancelled orders' plans are still offered — opt-in, never ticked, and not his to have synced.
    expect(second.proposal?.ok === true && second.proposal.rows.map((row) => [row.ticket, row.choice])).toEqual(CANCELLED.map((ticket) => [ticket, 'skip']))
    expect(second.proposal?.ok === true && second.proposal.synced.map((row) => row.ticket)).toEqual([...OPENINGS, ...CLOSES])
    expect((await apply(second.fingerprint, [])).status).toBe(201)
    expect(cards()).toHaveLength(5)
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
    }), { by: 'owner' })

    const response = await apply(seen.fingerprint, OPENINGS)
    expect(response.status).toBe(409)
    expect(cards().map((card) => card.id)).toEqual([typed.id])
  })

  it('refuses a ticket that is not a row of the preview', async () => {
    const { preview, apply, cards } = await journal()
    const seen = await preview()
    // Not a closing deal any more: since 23B-1d those are rows. A ticket the read never held.
    const response = await apply(seen.fingerprint, ['DEAL:999999999'])
    expect(response.status).toBe(400)
    expect(((await response.json()) as { error: string }).error).toContain('not a row of this preview')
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

  // PAUSE-1 (D-1120; plan §6.2 I6): a pause shuts his births of a plan, never the sync's — MetaTrader placed this order.
  it('writes the plan of a MetaTrader order while the day is paused — the sync is never refused by a pause', async () => {
    const { app, account, preview, apply, cards } = await journal(PLAN_AND_TRADE)
    const from = new Date(Date.now() - 60_000)
    pauseFrom(temp.db, account.id, from, new Date(from.getTime() + 3_600_000))
    const typed = await app.request('/api/cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account_id: account.id, kind: 'PLAN', day: DAY }) })
    expect(typed.status).toBe(409) // the pause is in force for his own plan, at this clock
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['ORDER:900000010', 'DEAL:900000011'])).status).toBe(201)
    expect(cards().map((card) => card.kind)).toEqual(['PLAN', 'TRADE'])
  })

  it('refuses the trade without the plan row it is recorded from, and writes nothing', async () => {
    const { preview, apply, cards } = await journal(PLAN_AND_TRADE)
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['DEAL:900000011'])).status).toBe(400)
    expect(cards()).toEqual([])
  })
})

/**
 * **The order of a plan he wrote in the calculator, and the fill that decides between two alternatives** (PLAN-1).
 * Two plans written the evening before as either/or: "Buy pullback" is exactly the Buy Limit he then placed; "Sell
 * high" is the other. One confirm of the day's defaults must write NO second plan, put the order's ticket on his own
 * card, record the trade from it — and leave the alternative open, with its sibling filled.
 *
 * Red first, against this file alone: with the match not asked for, the confirm wrote a second `#plan`.
 */
describe('an order that is a plan he already wrote, in an either/or group', () => {
  const GROUP = '5c3e0000-0000-4000-8000-000000000001'
  const EVENING = { day: '2026-10-05', occurred_at: '2026-10-05T22:10:00+03:30' }

  async function twoAlternatives() {
    const sync = await journal(PLAN_AND_TRADE)
    const buy = createCard(temp.db, makeCardOfKind(sync.account.id, CARD_KINDS.PLAN, {
      ...EVENING, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 414_000, stop_price_scaled: 413_500, target_price_scaled: 415_000,
      volume_lots_hundredths: 10, scenario_group_id: GROUP, scenario_label: 'Buy pullback', setup_id: 'SP2L@1.0',
    }), { by: 'owner' })
    const sell = createCard(temp.db, makeCardOfKind(sync.account.id, CARD_KINDS.PLAN, {
      ...EVENING, symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 416_000, stop_price_scaled: 416_500, target_price_scaled: 415_000,
      volume_lots_hundredths: 10, scenario_group_id: GROUP, scenario_label: 'Sell high',
    }), { by: 'owner' })
    return { ...sync, buy, sell }
  }

  it('links the order to his plan and writes no second plan — the trade is recorded from his own card', async () => {
    const { preview, send, cards, buy, sell } = await twoAlternatives()
    const seen = await preview()
    const rows = seen.proposal?.ok === true ? seen.proposal.rows : []
    expect(rows.map((row) => [row.ticket, row.choice, row.twin?.card_id ?? null])).toEqual([
      ['ORDER:900000010', 'link', buy.id],
      ['DEAL:900000011', 'write', null],
    ])

    // The preview's own defaults, sent back as they are.
    expect((await send(seen.fingerprint, { ticked: ['DEAL:900000011'], linked: ['ORDER:900000010'], with_plan: [] })).status).toBe(201)

    // The day holds one new card, the trade. No plan was written on it.
    expect(cards().map((card) => [card.kind, card.mt5_ticket, card.from_plan_card_id])).toEqual([['TRADE', 'DEAL:900000011', buy.id]])
    // His plan took the ticket, and kept everything he wrote — `plan_source` still says he typed it (D-323).
    expect(getCard(temp.db, buy.id)).toMatchObject({
      mt5_ticket: 'ORDER:900000010', plan_source: null, scenario_group_id: GROUP, scenario_label: 'Buy pullback', setup_id: 'SP2L@1.0',
      entry_price_scaled: 414_000, occurred_at: EVENING.occurred_at, day: EVENING.day,
    })
    expect(getCard(temp.db, sell.id)).toEqual(sell)
  })

  /**
   * **The trade written from his plan's order opens with his plan's setup** (owner's ruling, 2026-10-13, D-536). The
   * link is set by the INSERT here, so this is the path `fillBlanks` never sees. Only the setup: the other three are
   * about the trade he took. Red first, against this file alone: with `createdWithItsPlanSetup` reduced to
   * `createCard`, the trade's setup was null.
   */
  it('gives the trade it writes the setup his plan names — and nothing else of his, and none of it in the preview', async () => {
    const { preview, send, cards } = await twoAlternatives()
    const seen = await preview()
    // The setup is in no row, no fill and so no fingerprint: the preview does not know the column exists.
    expect(JSON.stringify(seen)).not.toMatch(/setup_id|SP2L/)

    expect((await send(seen.fingerprint, { ticked: ['DEAL:900000011'], linked: ['ORDER:900000010'], with_plan: [] })).status).toBe(201)
    expect(cards()).toHaveLength(1)
    expect(cards()[0]).toMatchObject({ kind: 'TRADE', setup_id: 'SP2L@1.0', checklist_answers: null, plan_adherence: null, mistake_tags: null })
  })

  it('leaves the alternative open beside a sibling that is now filled — what "not taken" is derived from', async () => {
    const { account, preview, send, buy, sell } = await twoAlternatives()
    expect(listScenarioMembers(temp.db, account.id).map((member) => [member.id, member.state])).toEqual([[buy.id, 'open'], [sell.id, 'open']])

    const seen = await preview()
    expect((await send(seen.fingerprint, { ticked: ['DEAL:900000011'], linked: ['ORDER:900000010'], with_plan: [] })).status).toBe(201)

    expect(listScenarioMembers(temp.db, account.id).map((member) => [member.id, member.state, member.ticketed])).toEqual([
      [buy.id, 'filled', true],
      [sell.id, 'open', false],
    ])
    // And the alternative is still an open plan: its order, if he placed one, may still be working.
    expect(listOpenPlans(temp.db, account.id).map((card) => card.id)).toEqual([sell.id])
  })

  it('is synced and offered nothing a second time', async () => {
    const { preview, send, cards } = await twoAlternatives()
    const seen = await preview()
    await send(seen.fingerprint, { ticked: ['DEAL:900000011'], linked: ['ORDER:900000010'], with_plan: [] })
    const again = await preview()
    expect(again.proposal?.ok === true && again.proposal.rows).toEqual([])
    expect(again.proposal?.ok === true && again.proposal.synced.map((row) => row.ticket)).toEqual(['ORDER:900000010', 'DEAL:900000011'])
    expect(cards()).toHaveLength(1)
  })
})

/**
 * **The plan of a trade that was recorded before it** (5L-B-fix; owner's ruling, 2026-10-11). The automatic recording
 * writes the `#trade` at the entry and never a `#plan`, so a pending order's fill is in the journal before its plan is.
 * The sync that then writes the plan from that order names it on the trade — by the order's ticket, empty → value, once.
 * A plan holding a ticket is never among the proposals on a card, so without this the two would never be linked.
 * Red first, against this file alone: the trade's link stayed null.
 */
describe('a #plan written after the #trade recorded from its order', () => {
  /** As the recording writes it since 0069: its order is the plan's Buy Limit, so it holds LIMIT (GREEN-4, D-983). */
  const recorded = (accountId: string, more: Partial<Card> = {}): Card => createCard(temp.db, makeTradeCard(accountId, {
    day: DAY, occurred_at: '2026-10-06T12:40:00+03:30', mt5_ticket: 'DEAL:900000011', mt5_broker_time: '2026-10-06T12:10:00', body: '', order_type: 'LIMIT', ...more,
  }), { by: 'owner' })

  /**
   * **A trade recorded before 0069 takes its order type on the preview, and the confirm still meets the preview**
   * (GREEN-4, D-983). Red first, against this file alone: with the fill after the journal's facts (the closed volume's
   * place), the preview's `plan_links` named the trade's old `updated_at` and the confirm was a 409.
   */
  it('stamps an older trade’s order type on the preview, and the confirm still meets its fingerprint', async () => {
    const { account, preview, apply } = await journal(PLAN_AND_TRADE)
    const trade = recorded(account.id, { order_type: null })
    const seen = await preview()
    expect(getCard(temp.db, trade.id)?.order_type).toBe('LIMIT')
    expect((await apply(seen.fingerprint, ['ORDER:900000010'])).status).toBe(201)
  })

  it('fills the trade’s empty plan link in the same write, and the plan is not open', async () => {
    const { account, preview, apply } = await journal(PLAN_AND_TRADE)
    const trade = recorded(account.id)
    const seen = await preview()
    expect(seen.proposal?.ok === true && seen.proposal.rows.map((row) => [row.ticket, row.choice])).toEqual([['ORDER:900000010', 'write']])
    expect(seen.proposal?.ok === true && seen.proposal.plan_links).toEqual([{ plan: { row_ticket: 'ORDER:900000010' }, card: { card_id: trade.id, updated_at: trade.updated_at } }])

    expect((await apply(seen.fingerprint, ['ORDER:900000010'])).status).toBe(201)
    const plan = listCardsByDay(temp.db, account.id, DAY).find((card) => card.mt5_ticket === 'ORDER:900000010')
    expect(plan).toBeDefined()
    expect(getCard(temp.db, trade.id)).toMatchObject({ from_plan_card_id: plan?.id, body: '', mt5_ticket: 'DEAL:900000011' })
    expect(listOpenPlans(temp.db, account.id)).toEqual([])
  })

  it('leaves the trade unlinked while he leaves the plan row unticked', async () => {
    const { account, preview, apply } = await journal(PLAN_AND_TRADE)
    const trade = recorded(account.id)
    const seen = await preview()
    expect((await apply(seen.fingerprint, [])).status).toBe(201)
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBeNull()
  })

  it('never replaces a plan the trade already names', async () => {
    const { account, preview, apply } = await journal(PLAN_AND_TRADE)
    const his = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: '2026-10-05', occurred_at: '2026-10-05T20:00:00+03:30' }), { by: 'owner' })
    const trade = recorded(account.id, { from_plan_card_id: his.id })
    const seen = await preview()
    expect(seen.proposal?.ok === true && seen.proposal.plan_links).toEqual([])

    expect((await apply(seen.fingerprint, ['ORDER:900000010'])).status).toBe(201)
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(his.id)
  })

  /**
   * **The order was set up on one day and filled on the next** (`data-integrity-reviewer`, 5L-B-fix — reproduced): its
   * plan is written by the sync of the day before, where the deal is out of scope, so no plan *row* ever meets the
   * trade. The plan card holding the ticket does: any later confirm over the deal's day names it on the trade.
   */
  it('links the trade to a plan already in the journal that holds its order’s ticket — a confirm with nothing ticked does it', async () => {
    const overnight: DealsSnapshot = {
      ...PLAN_AND_TRADE,
      orders: PLAN_AND_TRADE.orders.map((order) => ({ ...order, setup_unix: midnight - 3_600, done_unix: midnight + 3_600 })),
      deals: PLAN_AND_TRADE.deals.map((deal) => ({ ...deal, broker_time_unix: midnight + 3_600 })),
    }
    const { account, preview, apply } = await journal(overnight)
    const plan = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
      day: '2026-10-05', occurred_at: '2026-10-05T23:30:00+03:30', mt5_ticket: 'ORDER:900000010', plan_source: 'PENDING_ORDER',
    }), { by: 'owner' })
    const trade = recorded(account.id, { occurred_at: '2026-10-06T01:30:00+03:30', mt5_broker_time: '2026-10-06T01:00:00' })
    expect(listOpenPlans(temp.db, account.id).map((card) => card.id)).toEqual([plan.id])

    const seen = await preview()
    // Neither the order nor the deal is a row: both are in the journal. (The read's deposits are rows here, and stay unticked.)
    expect(seen.proposal?.ok === true && seen.proposal.rows.filter((row) => row.symbol === 'XAUUSD')).toEqual([])
    expect(seen.proposal?.ok === true && seen.proposal.plan_links).toEqual([{ plan: { card_id: plan.id }, card: { card_id: trade.id, updated_at: trade.updated_at } }])
    expect((await apply(seen.fingerprint, [])).status).toBe(201)
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
    expect(listOpenPlans(temp.db, account.id)).toEqual([])

    const after = await preview()
    expect(after.proposal?.ok === true && after.proposal.plan_links).toEqual([])
  })

  /**
   * **The late link carries the plan's setup too — into a blank, once** (D-536). The plan is in the journal holding the
   * order's ticket and naming a setup; the trade was recorded at the entry. Red first, against this file alone: with
   * `fillBlanks` not calling `inheritPlanSetup`, the first case's setup stayed null.
   */
  describe('and the plan names a setup', () => {
    const linkedTo = async (planSetup: string | null, tradeSetup: string | null): Promise<Card | null> => {
      const { account, preview, apply } = await journal(PLAN_AND_TRADE)
      createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
        day: DAY, occurred_at: '2026-10-06T11:30:00+03:30', mt5_ticket: 'ORDER:900000010', plan_source: 'PENDING_ORDER', setup_id: planSetup,
      }), { by: 'owner' })
      const trade = recorded(account.id, { setup_id: tradeSetup })
      const seen = await preview()
      expect((await apply(seen.fingerprint, [])).status).toBe(201)
      const after = getCard(temp.db, trade.id)
      expect(after?.from_plan_card_id).not.toBeNull()
      return after
    }

    it('gives it to a trade that names none', async () => {
      expect(await linkedTo('SP2L@1.0', null)).toMatchObject({ setup_id: 'SP2L@1.0', checklist_answers: null, plan_adherence: null, mistake_tags: null })
    })

    it('never replaces the setup he set — "no setup" is a decision, not a blank', async () => {
      expect((await linkedTo('SP2L@1.0', 'NONE'))?.setup_id).toBe('NONE')
    })

    it('takes the plan’s own "no setup" as the plan’s decision', async () => {
      expect((await linkedTo('NONE', null))?.setup_id).toBe('NONE')
    })

    it('leaves the trade untagged when the plan names none', async () => {
      expect((await linkedTo(null, null))?.setup_id).toBeNull()
    })
  })

  /** His edit of the trade between the preview and the confirm changes what was shown: a 409, as for any other row. */
  it('is in the fingerprint: a trade edited since the preview refuses the confirm', async () => {
    const { account, preview, apply } = await journal(PLAN_AND_TRADE)
    const trade = recorded(account.id)
    const seen = await preview()
    updateCard(temp.db, trade.id, { body: 'Bought the retest.' }, '2026-10-08T12:05:00+03:30', { by: 'owner' })

    expect((await apply(seen.fingerprint, ['ORDER:900000010'])).status).toBe(409)
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBeNull()
  })
})

describe('the cards are written together or not at all', () => {
  /**
   * A refusal on the third card — its ticket already on a live `#trade` — must leave the first two unwritten:
   * one confirm is one transaction (§2). Red-proofed by writing the three without the transaction.
   */
  it('leaves nothing behind when the last card is refused', async () => {
    const { account, cards } = await journal()
    createCard(temp.db, makeTradeCard(account.id, { day: '2026-10-05', mt5_ticket: 'DEAL:3' }), { by: 'owner' })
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
  }), { by: 'owner' })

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

  /**
   * **Session 6, the brief's item 8**: how he says the trade was taken is his, and a sync that links the card — the one
   * sync write that lands on a card he wrote — leaves all four as they were, and names the position the deal opened.
   */
  it('leaves his setup, checklist, plan answer and mistakes untouched by a link, and writes the deal’s position beside the ticket', async () => {
    const { account, preview, apply, cards } = await journal()
    const his = { setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 3: 'NO' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'] } as const
    const typed = typedFor(account.id, { ...his, checklist_answers: { ...his.checklist_answers }, mistake_tags: [...his.mistake_tags] })
    const seen = await preview()
    expect((await apply(seen.fingerprint, [], ['DEAL:342074340'])).status).toBe(201)
    expect(getCard(temp.db, typed.id)).toMatchObject({ ...his, mt5_ticket: 'DEAL:342074340', mt5_position_ticket: 'POSITION:385816903' })

    /** And a card the sync writes itself starts blank in all four — never a "no" — with its position. */
    const again = await preview()
    expect((await apply(again.fingerprint, ['DEAL:341997839'])).status).toBe(201)
    const written = cards().find((card) => card.mt5_ticket === 'DEAL:341997839')
    expect(written).toMatchObject({ setup_id: null, checklist_answers: null, plan_adherence: null, mistake_tags: null, mt5_position_ticket: 'POSITION:385735537' })
  })

  /** **A value he typed is never replaced**: the engine leaves it out of what a link fills (D-323). */
  it('keeps a commission he typed, and the link to a plan he chose', async () => {
    const { account, preview, apply } = await journal()
    const chosen = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: DAY, symbol: 'XAUUSD' }), { by: 'owner' })
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
      day: DAY, mt5_ticket: 'POSITION:385816903', plan_source: 'OPEN_POSITION', symbol: 'XAUUSD',
    }), { by: 'owner' })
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
    }), { by: 'owner' })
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
    const typed = createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: '2026-10-06T12:40:00+03:30', volume_lots_hundredths: 10 }), { by: 'owner' })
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
    const chosen = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: DAY, symbol: 'XAUUSD' }), { by: 'owner' })
    const other = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: DAY, symbol: 'XAUUSD' }), { by: 'owner' })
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
    const plan = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, { day: DAY, occurred_at: '2026-10-06T15:21:00+03:30', ...position }), { by: 'owner' })
    const trade = createCard(temp.db, makeTradeCard(accountId, { day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', ...position }), { by: 'owner' })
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

/**
 * **A `#result` from each closing deal, settling its `#trade`** (day 23B-1d, HAMRAH_DAY_SYNC_SPEC §3). The money
 * test is the broker's own arithmetic: after the confirm the journal has moved by exactly what his five deals moved
 * MetaTrader's balance — three entry commissions (R-b) and two exit nets, nothing twice.
 */
describe('a #result from each closing deal (23B-1d)', () => {
  /** −0.07 −0.01 −1.13 at entry; +5.26 −0.07 and −188.25 −1.12 at the exits. */
  const HIS_DAY_MINOR = -7 - 1 - 113 + (526 - 7) + (-18_825 - 112)

  it('writes his two closes as results settling the two trades written with them, and the balance is the broker’s', async () => {
    const { preview, apply, cards, balance } = await journal()
    const seen = await preview()
    expect((await apply(seen.fingerprint, [...OPENINGS, ...CLOSES])).status).toBe(201)

    const byTicket = new Map(cards().map((card) => [card.mt5_ticket, card]))
    expect(byTicket.get('DEAL:342001982')).toMatchObject({
      kind: 'RESULT', day: DAY, profit_minor: 519, loss_minor: 0, commission_minor: -7, swap_minor: 0,
      mt5_broker_time: '2026-10-06T11:42:25', body: '', settles_card_id: byTicket.get('DEAL:341997839')?.id,
    })
    expect(byTicket.get('DEAL:342133428')).toMatchObject({
      profit_minor: 0, loss_minor: 18_937, settles_card_id: byTicket.get('DEAL:342074340')?.id,
    })
    expect(await balance()).toBe(1_000_000 + HIS_DAY_MINOR)
  })

  /** **A partial close** (MT5 §7.3): one trade, two results, each the net of its own deal, both settling that trade. */
  it('writes a partial close as two results settling one trade, the balance moving by the three deals exactly', async () => {
    const entry = { ...PLAN_AND_TRADE.deals[0], ticket: 'DEAL:900000021', order: 900_000_021, position_id: 900_000_021 } as DealsSnapshot['deals'][number]
    const exit = (ticket: string, offset: number, profit: number, commission: number, swap: number) => ({
      ...entry, ticket, order: entry.order + offset, deal_type: 'SELL' as const, entry: 'OUT' as const, volume_lots_hundredths: 5,
      profit_minor: profit, commission_minor: commission, swap_minor: swap, broker_time_unix: entry.broker_time_unix + offset * 60,
    })
    const deals = [entry, exit('DEAL:900000022', 1, 1_200, -35, 0), exit('DEAL:900000023', 2, -300, -35, -5)]
    const { preview, apply, cards, balance } = await journal({ ...DEALS, orders: [], deals })
    const seen = await preview()
    expect((await apply(seen.fingerprint, deals.map((deal) => deal.ticket))).status).toBe(201)

    const trade = cards().find((card) => card.mt5_ticket === 'DEAL:900000021')
    const results = cards().filter((card) => card.settles_card_id !== null)
    expect(results.map((card) => [card.mt5_ticket, card.profit_minor, card.loss_minor, card.settles_card_id])).toEqual([
      ['DEAL:900000022', 1_165, 0, trade?.id],
      ['DEAL:900000023', 0, 340, trade?.id],
    ])
    expect(await balance()).toBe(1_000_000 - 70 + (1_200 - 35) + (-300 - 35 - 5))
  })

  it('settles a #trade synced on an earlier confirm, by its ticket', async () => {
    const { preview, apply, cards } = await journal()
    expect((await apply((await preview()).fingerprint, OPENINGS)).status).toBe(201)
    const again = await preview()
    expect(again.proposal?.ok === true && again.proposal.rows.filter((row) => !CANCELLED.includes(row.ticket)).map((row) => [row.ticket, row.choice])).toEqual([
      ['DEAL:342001982', 'write'], ['DEAL:342133428', 'write'],
    ])
    expect((await apply(again.fingerprint, CLOSES)).status).toBe(201)
    const gold = cards().find((card) => card.mt5_ticket === 'DEAL:341997839')
    expect(cards().find((card) => card.mt5_ticket === 'DEAL:342001982')?.settles_card_id).toBe(gold?.id)
  })

  /** Written alone the result would land unlinked for good (`settles_card_id` is write-once) — refused, nothing written. */
  it('refuses a result chosen without the trade row it settles, and writes nothing', async () => {
    const { preview, apply, cards } = await journal()
    const seen = await preview()
    const response = await apply(seen.fingerprint, ['DEAL:342046468', 'DEAL:342001982'])
    expect(response.status).toBe(400)
    expect(((await response.json()) as { error: string }).error).toContain('DEAL:342001982 (DEAL:341997839)')
    expect(cards()).toEqual([])
  })

  it('refuses a link on a result row — its twin only unticks it', async () => {
    const { account, preview, apply, cards } = await journal()
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.RESULT, { day: DAY, profit_minor: 519, loss_minor: 0 }), { by: 'owner' })
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['DEAL:341997839'], ['DEAL:342001982'])).status).toBe(400)
    expect(cards()).toHaveLength(1)
  })

  /**
   * **A result he typed is not counted twice.** His +5.19 typed by hand: the row beside it starts on skip, so the
   * preview's own picks write the trades and the other close — and his money is in the balance once.
   */
  it('leaves the close of a result he typed unticked, so the preview’s own picks count its money once', async () => {
    const { account, preview, apply, cards, balance } = await journal()
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.RESULT, { day: DAY, profit_minor: 519, loss_minor: 0, occurred_at: '2026-10-06T23:10:00+03:30' }), { by: 'owner' })
    const seen = await preview()
    if (seen.proposal?.ok !== true) throw new Error('refused')
    const defaults = seen.proposal.rows.filter((row) => row.choice === 'write').map((row) => row.ticket)
    expect(defaults).toEqual([...OPENINGS, 'DEAL:342133428'])
    expect((await apply(seen.fingerprint, defaults)).status).toBe(201)
    expect(cards().filter((card) => card.profit_minor === 519)).toHaveLength(1)
    expect(await balance()).toBe(1_000_000 + HIS_DAY_MINOR)
  })

  /**
   * **The exit price, its scale and the reason, written with the card and never again** (EXIT-PRICE part 1, 0024).
   *
   * Red-proofs, in one run against this file alone: the three left out of the row's `columns` (`result-rows.ts`) —
   * the first two cases went red, the columns null; a `synced` result re-offered as a row — the last two did.
   */
  describe('what the closing deal was filled at, and why', () => {
    const EXIT = ['exit_price_scaled', 'exit_price_scale', 'exit_reason'] as const
    const exitOf = (card: Card | undefined) => (card === undefined ? 'no card' : Object.fromEntries(EXIT.map((column) => [column, card[column]])))
    /** 342001982 was his target and 342133428 his stop (Addendum A's reasons 5 and 4), as a connector that sends them. */
    const WITH_REASONS: DealsSnapshot = {
      ...DEALS,
      deals: DEALS.deals.map((deal) => ({ ...deal, ...(deal.ticket === 'DEAL:342001982' ? { reason: 5 } : deal.ticket === 'DEAL:342133428' ? { reason: 4 } : { reason: 0 }) })),
    }

    it('writes each result’s exit price at the deal’s own scale, and the reason the connector sent', async () => {
      const { preview, apply, cards } = await journal(WITH_REASONS)
      expect((await apply((await preview()).fingerprint, [...OPENINGS, ...CLOSES])).status).toBe(201)
      const byTicket = new Map(cards().map((card) => [card.mt5_ticket, card]))
      expect(exitOf(byTicket.get('DEAL:342001982'))).toEqual({ exit_price_scaled: 415_200, exit_price_scale: 100, exit_reason: 'TARGET' })
      expect(exitOf(byTicket.get('DEAL:342133428'))).toEqual({ exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP' })
      // A `#trade` holds none of the three, whatever its opening deal's reason was.
      for (const ticket of OPENINGS) expect(exitOf(byTicket.get(ticket))).toEqual({ exit_price_scaled: null, exit_price_scale: null, exit_reason: null })
    })

    it('writes the price and leaves the reason not read when an older connector sends none', async () => {
      const { preview, apply, cards } = await journal()
      expect((await apply((await preview()).fingerprint, [...OPENINGS, ...CLOSES])).status).toBe(201)
      expect(exitOf(cards().find((card) => card.mt5_ticket === 'DEAL:342133428'))).toEqual({ exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: null })
    })

    /** The same deals, but MetaTrader now answers another price and another reason for each close. */
    const CHANGED: DealsSnapshot = {
      ...WITH_REASONS,
      deals: WITH_REASONS.deals.map((deal) => (CLOSES.includes(deal.ticket) ? { ...deal, price_scaled: deal.price_scaled + 25, reason: 0 } : deal)),
    }

    it('never overwrites what a result holds: a second sync over changed deals writes nothing', async () => {
      const first = await journal(WITH_REASONS)
      expect((await first.apply((await first.preview()).fingerprint, [...OPENINGS, ...CLOSES])).status).toBe(201)
      const before = JSON.stringify(first.cards())

      if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
      const again = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
      mountTerminal(again, await connectorServing(CHANGED), temp.db)
      const seen = (await (await again.request(`/api/terminal/day-sync?day=${DAY}&account=${first.account.id}`)).json()) as DaySyncAnswer
      expect(seen.proposal?.ok === true && seen.proposal.synced.map((row) => row.ticket)).toEqual(expect.arrayContaining(CLOSES))
      expect(seen.proposal?.ok === true && seen.proposal.rows.filter((row) => CLOSES.includes(row.ticket))).toEqual([])
      const response = await again.request('/api/terminal/day-sync', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ day: DAY, account: first.account.id, fingerprint: seen.fingerprint, ticked: [] }),
      })
      expect(response.status).toBe(201)
      expect(JSON.stringify(first.cards())).toBe(before)
    })

    /**
     * **A sync does not fill a price or a reason on a result it already wrote** (D-461). The one-time backfill that
     * did was run on both accounts and deleted in UX-5 (D-497); the closed volume alone has a blank fill here (D-498).
     */
    it('does not fill a blank exit price or reason on a result already in the journal', async () => {
      const { preview, apply, cards } = await journal(WITH_REASONS)
      expect((await apply((await preview()).fingerprint, [...OPENINGS, ...CLOSES])).status).toBe(201)
      temp.db.prepare("UPDATE cards SET exit_price_scaled = NULL, exit_price_scale = NULL, exit_reason = NULL WHERE kind = 'RESULT'").run()

      const seen = await preview()
      expect(seen.proposal?.ok === true && seen.proposal.rows.filter((row) => CLOSES.includes(row.ticket))).toEqual([])
      expect((await apply(seen.fingerprint, [])).status).toBe(201)
      for (const ticket of CLOSES) {
        expect(exitOf(cards().find((card) => card.mt5_ticket === ticket))).toEqual({ exit_price_scaled: null, exit_price_scale: null, exit_reason: null })
      }
    })
  })

  /**
   * **How much of the position each closing deal closed** (UX-5, 0028, D-498): written with the result, and — unlike
   * the three above — filled into a blank on a result already here by any read of its deal, confirm or no confirm.
   *
   * Red-proofs, each run against this file alone: the preview's `fillBlankFacts` call removed, and the fill's
   * `IS NULL` removed — the second case, each time. (The volume left out of the row's `columns` is NOT caught here:
   * this route's confirm runs the same fill after its write. `missing-sync.integration.test.ts` is where it goes red.)
   */
  describe('the volume a closing deal closed', () => {
    const closedOf = (list: Card[], ticket: string): unknown => list.find((card) => card.mt5_ticket === ticket)?.closed_volume_lots_hundredths

    it('is written with each result — the gold 0.01 and the gold 0.15 — and on no trade', async () => {
      const { preview, apply, cards } = await journal()
      expect((await apply((await preview()).fingerprint, [...OPENINGS, ...CLOSES])).status).toBe(201)
      expect(closedOf(cards(), 'DEAL:342001982')).toBe(1)
      expect(closedOf(cards(), 'DEAL:342133428')).toBe(15)
      for (const ticket of OPENINGS) expect(closedOf(cards(), ticket)).toBeNull()
    })

    it('is filled into a blank by the read that opens the panel, with nothing to confirm — and only into a blank', async () => {
      const { preview, apply, cards } = await journal()
      expect((await apply((await preview()).fingerprint, [...OPENINGS, ...CLOSES])).status).toBe(201)
      // A result from before 0028, and one that already holds a volume the deal would not give it.
      temp.db.prepare("UPDATE cards SET closed_volume_lots_hundredths = NULL WHERE mt5_ticket = 'DEAL:342133428'").run()
      temp.db.prepare("UPDATE cards SET closed_volume_lots_hundredths = 7 WHERE mt5_ticket = 'DEAL:342001982'").run()

      // Neither close is a row any more — there is nothing of theirs to tick — and the read alone filled the blank.
      const seen = await preview()
      expect(seen.proposal?.ok === true && seen.proposal.rows.filter((row) => CLOSES.includes(row.ticket))).toEqual([])
      expect(closedOf(cards(), 'DEAL:342133428')).toBe(15)
      expect(closedOf(cards(), 'DEAL:342001982')).toBe(7)
    })
  })

  /** Linked to the `#trade` he typed, the trade row's id is his card's — and the result settles his card. */
  it('settles the #trade he typed when its row is linked to it', async () => {
    const { account, preview, apply, cards } = await journal()
    const typed = createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', volume_lots_hundredths: 15 }), { by: 'owner' })
    const seen = await preview()
    expect((await apply(seen.fingerprint, ['DEAL:342133428'], ['DEAL:342074340'])).status).toBe(201)
    expect(cards().find((card) => card.mt5_ticket === 'DEAL:342133428')?.settles_card_id).toBe(typed.id)
  })
})

/**
 * **A pyramid, proposed and corrected** (5L-B2, Addendum B §7). Two gold longs on 10-06, the second opened ten minutes
 * after the first and while it was open: the deals say it is the pyramid's second leg, and he may say it is not.
 *
 * Red-proofs, each run against this file alone (five): "not an add" ignored by the apply; "not an add" taken for a
 * row the preview never called an add; the pyramid's two columns made write-once; the later legs left at the deals'
 * numbers (5L-B); a refused row that is skipped counted as refused — each turned a case below red.
 */
describe('a pyramid’s legs (5L-B2)', () => {
  const leg = (number: number, minutes: number): DealsSnapshot['deals'][number] => ({
    ticket: `DEAL:${String(900_000_000 + number)}`, order: 900_000_000 + number, position_id: 900_000_000 + number, symbol: 'XAUUSD', deal_type: 'BUY',
    entry: 'IN', price_scale: 100, price_scaled: 414_000, volume_lots_hundredths: 10, commission_minor: -70,
    swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: midnight + 43_200 + minutes * 60,
  })
  const TWO_LEGS: DealsSnapshot = { ...DEALS, orders: [], opening_orders: [], deals: [leg(1, 0), leg(2, 10)] }
  const BOTH = ['DEAL:900000001', 'DEAL:900000002']
  const legsOf = (cards: Card[]) => cards.map((card) => [card.mt5_ticket, card.pyramid_id, card.leg_index])

  it('offers the second deal as leg 2 of the pyramid the first began, and writes both as proposed', async () => {
    const { preview, send, cards } = await journal(TWO_LEGS)
    const seen = await preview()
    const rows = seen.proposal?.ok === true ? seen.proposal.rows : []
    expect(rows.map((row) => [row.ticket, row.add])).toEqual([
      ['DEAL:900000001', null], ['DEAL:900000002', { leg_index: 2, began_broker_time: '2026-10-06T12:00:00' }],
    ])
    expect((await send(seen.fingerprint, { ticked: BOTH, linked: [], with_plan: [] })).status).toBe(201)
    expect(legsOf(cards())).toEqual([['DEAL:900000001', 'DEAL:900000001', 1], ['DEAL:900000002', 'DEAL:900000001', 2]])
  })

  it('writes the second as the first leg of a pyramid of its own when he says it is not an add', async () => {
    const { preview, send, cards } = await journal(TWO_LEGS)
    const { fingerprint } = await preview()
    expect((await send(fingerprint, { ticked: BOTH, linked: [], with_plan: [], not_adds: ['DEAL:900000002'] })).status).toBe(201)
    expect(legsOf(cards())).toEqual([['DEAL:900000001', 'DEAL:900000001', 1], ['DEAL:900000002', 'DEAL:900000002', 1]])
  })

  /**
   * 5L-B (D-422, reversing D-420's kept note). Three legs, ten minutes apart, each opened while the others are open.
   * He says the second is not an add: the third is then his pyramid's second leg — never "1, then 3".
   */
  describe('“not an add” on a middle leg', () => {
    const THREE_LEGS: DealsSnapshot = { ...TWO_LEGS, deals: [leg(1, 0), leg(2, 10), leg(3, 20)] }
    const ALL = [...BOTH, 'DEAL:900000003']

    it('renumbers the later legs of the same pyramid in the same confirm', async () => {
      const { preview, send, cards } = await journal(THREE_LEGS)
      const { fingerprint } = await preview()
      expect((await send(fingerprint, { ticked: ALL, linked: [], with_plan: [], not_adds: ['DEAL:900000002'] })).status).toBe(201)
      expect(legsOf(cards())).toEqual([
        ['DEAL:900000001', 'DEAL:900000001', 1], ['DEAL:900000002', 'DEAL:900000002', 1], ['DEAL:900000003', 'DEAL:900000001', 2],
      ])
    })

    it('leaves the numbers as the deals gave them when nothing is refused', async () => {
      const { preview, send, cards } = await journal(THREE_LEGS)
      await send((await preview()).fingerprint, { ticked: ALL, linked: [], with_plan: [] })
      expect(legsOf(cards()).map(([, , index]) => index)).toEqual([1, 2, 3])
    })

    it('makes each refused add the first leg of its own pyramid when he refuses both', async () => {
      const { preview, send, cards } = await journal(THREE_LEGS)
      await send((await preview()).fingerprint, { ticked: ALL, linked: [], with_plan: [], not_adds: ['DEAL:900000002', 'DEAL:900000003'] })
      expect(legsOf(cards())).toEqual([
        ['DEAL:900000001', 'DEAL:900000001', 1], ['DEAL:900000002', 'DEAL:900000002', 1], ['DEAL:900000003', 'DEAL:900000003', 1],
      ])
    })

    /** A refused row that is not written moves nothing: its deal is still the pyramid's second leg, for the sync that writes it. */
    it('does not renumber around a refused row that is skipped', async () => {
      const { preview, send, cards } = await journal(THREE_LEGS)
      const { fingerprint } = await preview()
      await send(fingerprint, { ticked: ['DEAL:900000001', 'DEAL:900000003'], linked: [], with_plan: [], not_adds: ['DEAL:900000002'] })
      expect(legsOf(cards())).toEqual([['DEAL:900000001', 'DEAL:900000001', 1], ['DEAL:900000003', 'DEAL:900000001', 3]])
    })
  })

  it('refuses "not an add" for a row the preview never called an add, and writes nothing', async () => {
    const { preview, send, cards } = await journal(TWO_LEGS)
    const { fingerprint } = await preview()
    const refused = await send(fingerprint, { ticked: BOTH, linked: [], with_plan: [], not_adds: ['DEAL:900000001'] })
    expect(refused.status).toBe(400)
    expect(await refused.json()).toEqual({ error: 'not a row offered as an add of this preview: DEAL:900000001' })
    expect(cards()).toEqual([])
  })

  /** His correction made later, in the trade's own form: the two columns are in the patch, and the ticket beside them is not. */
  it('lets him correct the leg afterwards through the card’s own route, and never the ticket', async () => {
    const { account, preview, send, cards } = await journal(TWO_LEGS)
    await send((await preview()).fingerprint, { ticked: BOTH, linked: [], with_plan: [] })
    const add = cards().find((card) => card.mt5_ticket === 'DEAL:900000002')
    const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
    const patch = (body: object) => app.request(`/api/cards/${add?.id ?? ''}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

    expect((await patch({ pyramid_id: 'DEAL:900000002', leg_index: 1 })).status).toBe(200)
    expect(getCard(temp.db, add?.id ?? '')).toMatchObject({ pyramid_id: 'DEAL:900000002', leg_index: 1, mt5_ticket: 'DEAL:900000002', account_id: account.id })
    // One without the other is refused as a sentence, and the row is as it was.
    expect((await patch({ leg_index: null })).status).toBe(400)
    expect((await patch({ mt5_ticket: 'DEAL:1' })).status).toBe(400)
    expect(getCard(temp.db, add?.id ?? '')).toMatchObject({ pyramid_id: 'DEAL:900000002', leg_index: 1, mt5_ticket: 'DEAL:900000002' })
  })
})

/**
 * **The owner's case, 2026-10-12: a second broker quotes XAUUSD to three decimals** (INSTR-1, migration 0027, D-481 …).
 *
 * His journal held ONE row for XAUUSD — two decimals, Alpari's — shared by every account. The new account's deals
 * arrived at a scale of 1000 and every one was refused `scale-mismatch` against a row that could not be changed
 * without re-pricing every Alpari card. A definition is now the account's own, written once from its own terminal.
 *
 * **The deals are SYNTHETIC** (`SYNTHETIC_THREE_DECIMAL_DEALS`): the login 96938, the position 12497401 and the third
 * decimal are his case's shape; every price and amount is made up, to be checkable by hand. The journal is the real
 * shape too: an Alpari account defining XAUUSD at 100 beside the new account, which starts with nothing.
 *
 * Red-proof, run against this file alone: with `listInstruments` made to answer the Alpari account's rows whatever
 * account is asked (a temporary `vi.mock` in this file — the pre-0027 behaviour, one row for everyone), the two
 * "at three decimals" cases went red on `scale-mismatch` and the "nothing defines it" case on the same. The true
 * red is the main session's: in `server/repository/sync-journal.ts`, `listInstruments(db, account.id)` read for any
 * other account — and in `shared/result-fill.ts`, the `deal.price_scale !== instrument.price_scale` refusal removed
 * (the last case's closing deal is then offered as a row).
 */
describe('a second broker quoting the same symbol to three decimals (INSTR-1)', () => {
  const FENEFX_LOGIN = SYNTHETIC_THREE_DECIMAL_LOGIN
  const OPENING = 'DEAL:900012497'
  const CLOSING = 'DEAL:900012498'
  /** What his terminal says of XAUUSD there: three decimals, both derivations of the multiplier agreeing. Synthetic. */
  const SPEC = {
    symbol: 'XAUUSD', price_scale: 1000, value_per_unit_minor: 10_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000,
    currency_profit: 'USD', account_currency: 'USD', account_login: FENEFX_LOGIN, server: 'FeneFX-Server', tick_value_symmetric: true,
  }
  let connector: FakeConnector | null = null

  afterEach(async () => {
    await connector?.close()
    connector = null
  })

  /**
   * His journal as it stood: `alpari` prices XAUUSD at two decimals; `fenefx` is linked to 96938 and defines whatever
   * `definitions` says — nothing, as a real new account, or the two-decimal row every account used to share.
   */
  async function hisJournal(definitions: 'none' | 'as-before-0027') {
    temp.cleanup()
    temp = makeTempDb(definitions)
    connector = await fakeConnector({ symbol: () => ({ body: SPEC }), deals: { body: SYNTHETIC_THREE_DECIMAL_DEALS } })
    const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
    mountTerminal(app, connector.source, temp.db)

    const alpari = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: HIS_LOGIN, opened_on: '2026-10-06', initial_balance_minor: 1_000_000 }))
    if (definitions === 'none') defineInstrument(temp.db, definitionBefore0027(alpari.id, DEFINITIONS_BEFORE_0027[0], AT))
    const fenefx = createAccount(temp.db, makeAccount({ name: 'FeneFX', broker: 'FeneFX', mt5_account_number: FENEFX_LOGIN, opened_on: '2026-10-06', initial_balance_minor: 1_000_000 }))

    const preview = async (): Promise<DaySyncAnswer> => (await (await app.request(`/api/terminal/day-sync?day=${DAY}&account=${fenefx.id}`)).json()) as DaySyncAnswer
    const apply = (fingerprint: string | null, ticked: string[]) =>
      app.request('/api/terminal/day-sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ day: DAY, account: fenefx.id, fingerprint, ticked }) })
    const define = () => app.request('/api/terminal/definitions/XAUUSD', { method: 'POST' })
    const cards = (): Card[] => listCardsByDay(temp.db, fenefx.id, DAY)
    const balance = async (): Promise<number> => ((await (await app.request(`/api/accounts/${fenefx.id}/months/2026-10`)).json()) as { balance_minor: number }).balance_minor
    return { alpari, fenefx, preview, apply, define, cards, balance }
  }

  const proposalOf = (answer: DaySyncAnswer) => {
    if (answer.proposal?.ok !== true) throw new Error(`expected a proposal, got ${JSON.stringify(answer.proposal)}`)
    return answer.proposal
  }

  /**
   * TERM-1 item 2 (D-831): the account defines nothing, and the day holds a proving trade of its own — 12497401, paid 9.42
   * at three decimals. The preview defines XAUUSD on THIS account from THIS terminal's reading, with that trade as its
   * evidence, before it proposes; the Alpari row is right there and is never what prices it.
   */
  it('defines the symbol on the account’s own terminal from its own proving trade — never priced by the other account’s row', async () => {
    const { preview, alpari, fenefx, cards } = await hisJournal('none')

    const seen = await preview()
    expect(seen.confirmed).toEqual([{ symbol: 'XAUUSD', ticket: 'POSITION:12497401', from_login: FENEFX_LOGIN, how: 'fill' }])
    expect(getInstrument(temp.db, fenefx.id, 'XAUUSD')).toMatchObject({
      price_scale: 1000, value_per_unit_minor: 10_000, value_source: 'MANUAL', fill_login: FENEFX_LOGIN, fill_ticket: 'POSITION:12497401', fill_profit_minor: 942, spec_login: FENEFX_LOGIN,
    })
    expect(proposalOf(seen).refused).toEqual([])
    expect(proposalOf(seen).rows.map((row) => [row.ticket, row.scale])).toEqual([[OPENING, 1000], [CLOSING, 1000]])
    expect(cards()).toEqual([]) // proposed, not written: the cards are still his confirm
    // The Alpari row the journal has always held is right there, and was not used.
    expect(getInstrument(temp.db, alpari.id, 'XAUUSD')?.price_scale).toBe(100)
  })

  it('proposes the #trade and its #result at three decimals once the account’s own terminal has defined the symbol', async () => {
    const { preview, define, fenefx, cards } = await hisJournal('none')
    expect((await define()).status).toBe(201)
    expect(getInstrument(temp.db, fenefx.id, 'XAUUSD')).toMatchObject({ price_scale: 1000, value_per_unit_minor: 10_000, value_source: 'MT5', spec_login: FENEFX_LOGIN })

    const proposal = proposalOf(await preview())

    expect(proposal.refused).toEqual([])
    expect(proposal.rows.map((row) => [row.ticket, row.kind, row.symbol, row.scale])).toEqual([[OPENING, 'TRADE', 'XAUUSD', 1000], [CLOSING, 'RESULT', 'XAUUSD', 1000]])
    // 4187.692, its order's stop 4182.982 and target 4197.112 — each ×1000, digit for digit.
    expect(proposal.rows[0]?.columns).toMatchObject({ symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 4_187_692, stop_price_scaled: 4_182_982, target_price_scaled: 4_197_112, volume_lots_hundredths: 2 })
    expect(proposal.rows[1]?.columns).toMatchObject({ exit_price_scaled: 4_192_402, exit_price_scale: 1000, exit_reason: 'TARGET', profit_minor: 928, loss_minor: 0 })
    expect(proposal.rows[1]?.settles).toEqual({ row_ticket: OPENING })
    expect(cards()).toEqual([]) // a preview writes nothing
  })

  it('writes them: prices stored at a scale of 1000, the result settling the trade, and the balance the broker’s', async () => {
    const { preview, apply, define, cards, balance, alpari, fenefx } = await hisJournal('none')
    await define()
    const seen = await preview()

    expect((await apply(seen.fingerprint, [OPENING, CLOSING])).status).toBe(201)

    const [trade, result] = cards()
    expect(cards()).toHaveLength(2)
    expect(trade).toMatchObject({
      kind: 'TRADE', account_id: fenefx.id, symbol: 'XAUUSD', direction: 'LONG', mt5_ticket: OPENING, mt5_position_ticket: 'POSITION:12497401',
      entry_price_scaled: 4_187_692, stop_price_scaled: 4_182_982, target_price_scaled: 4_197_112, volume_lots_hundredths: 2, commission_minor: -14, swap_minor: 0,
    })
    expect(result).toMatchObject({
      kind: 'RESULT', mt5_ticket: CLOSING, settles_card_id: trade?.id, profit_minor: 928, loss_minor: 0, commission_minor: -14,
      exit_price_scaled: 4_192_402, exit_price_scale: 1000, exit_reason: 'TARGET',
    })
    // 10,000.00 + 9.28 (the close's net: 9.42 − 0.14) − 0.14 (the entry's own commission) = 10,009.14.
    expect(await balance()).toBe(1_000_914)
    // The integer means 4187.692 because the card's OWN account says 1000 — and the other account's row is untouched.
    expect(getInstrument(temp.db, fenefx.id, 'XAUUSD')?.price_scale).toBe(1000)
    expect(getInstrument(temp.db, alpari.id, 'XAUUSD')).toMatchObject({ price_scale: 100, value_source: 'SEEDED' })
    expect(listCardsByDay(temp.db, alpari.id, DAY)).toEqual([])

    // And the day is synced: a second preview offers neither again.
    const again = proposalOf(await preview())
    expect([again.rows, again.refused]).toEqual([[], []])
    expect(again.synced.map((row) => row.ticket)).toEqual([OPENING, CLOSING])
  })

  /**
   * The other half, and `result-fill.ts`'s new check: an account that DOES define XAUUSD, at two decimals, is offered
   * neither deal — the opening as before, and now the closing too, so an exit price is never written in a scale its
   * account does not price the symbol in.
   */
  it('refuses the trade AND the result as a scale mismatch on an account that defines the symbol at two decimals', async () => {
    const { preview, apply, cards, fenefx } = await hisJournal('as-before-0027')
    expect(getInstrument(temp.db, fenefx.id, 'XAUUSD')?.price_scale).toBe(100)

    const seen = await preview()
    const mismatch = { reason: 'scale-mismatch', symbol: 'XAUUSD', terminalScale: 1000, journalScale: 100 }
    expect(proposalOf(seen).refused).toEqual([
      { ticket: OPENING, symbol: 'XAUUSD', refusal: mismatch },
      { ticket: CLOSING, symbol: 'XAUUSD', refusal: mismatch },
    ])
    expect(proposalOf(seen).rows).toEqual([])
    expect((await apply(seen.fingerprint, [OPENING, CLOSING])).status).not.toBe(201)
    expect(cards()).toEqual([])
  })

  /** A definition is not replaced, so that account stays refused: the route says so and the two-decimal row stands. */
  it('does not let the terminal redefine a symbol the account already defines, so the mismatch stands', async () => {
    const { preview, define, fenefx } = await hisJournal('as-before-0027')

    expect((await define()).status).toBe(409)
    expect(getInstrument(temp.db, fenefx.id, 'XAUUSD')).toMatchObject({ price_scale: 100, value_source: 'SEEDED' })
    expect(proposalOf(await preview()).refused.map((row) => row.refusal.reason)).toEqual(['scale-mismatch', 'scale-mismatch'])
  })
})
