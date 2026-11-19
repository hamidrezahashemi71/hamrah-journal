import { createServer, type Server } from 'node:http'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { PlanClosure } from '../../shared/schemas/plan-closure.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, listCardsByDay } from '../repository/cards.ts'
import { deleteCard, restoreCard } from '../repository/deleted-cards.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { closeOwn, getClosure, listAllClosures } from '../repository/plan-closures.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeAccount, makeCardOfKind, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { createApp } from './app.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **A plan closed, with its evidence** (day 23B-5, HAMRAH_DAY_SYNC_SPEC §3 and §6, D-359) — through the real routes:
 * the broker's own order state closing a plan in one confirm, and "I withdrew this plan" with its undo. A closed plan
 * is not open: it leaves the strip and its risk (`listOpenPlans`).
 */

let temp: TempDb
let fake: Server | null = null
const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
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
/** His Buy Stop 0.20 @ 4195.97, placed broker 15:17:53, cancelled 16:33:56. */
const BUY_STOP = 'ORDER:385836186'
const AT = '2026-10-06T18:00:00+03:30'

async function journal() {
  fake = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(DEALS))
  })
  const source: TerminalSource = connectorAt(`http://127.0.0.1:${String(await listenFetchable(fake))}`)
  const app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date(AT),
  })
  mountTerminal(app, source, temp.db)
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: HIS_LOGIN, opened_on: DAY, initial_balance_minor: 1_000_000 }))

  const plan = (overrides: Partial<Card> = {}): Card =>
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
      day: DAY, occurred_at: '2026-10-06T15:48:00+03:30', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 419_597,
      volume_lots_hundredths: 20, stop_price_scaled: null, target_price_scaled: null, ...overrides,
    }), { by: 'owner' })
  const preview = async (): Promise<DaySyncAnswer> =>
    (await (await app.request(`/api/terminal/day-sync?day=${DAY}&account=${account.id}`)).json()) as DaySyncAnswer
  const apply = (fingerprint: string | null, choices: { ticked?: string[]; closed?: string[] }) =>
    app.request('/api/terminal/day-sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: DAY, account: account.id, fingerprint, ticked: [], ...choices }),
    })
  const withdraw = (id: string) => app.request(`/api/cards/${id}/withdrawal`, { method: 'POST' })
  const reopen = (id: string) => app.request(`/api/cards/${id}/withdrawal`, { method: 'DELETE' })
  const expire = (id: string) => app.request(`/api/cards/${id}/expiry`, { method: 'POST' })
  const open = () => listOpenPlans(temp.db, account.id).map((card) => card.id)
  const dayClosures = async () =>
    ((await (await app.request(`/api/accounts/${account.id}/days/${DAY}`)).json()) as { closures: PlanClosure[] }).closures
  return { account, plan, preview, apply, withdraw, reopen, expire, open, dayClosures }
}

const ticketedPlan = { mt5_ticket: BUY_STOP, plan_source: 'PENDING_ORDER' } as const

describe('the broker closes the plan holding its cancelled order', () => {
  it('in one confirm, with the order’s state and the broker’s stamp as evidence — and the plan is no longer open', async () => {
    const { plan, preview, apply, open } = await journal()
    const held = plan(ticketedPlan)
    expect(open()).toEqual([held.id])

    const seen = await preview()
    expect(seen.proposal?.ok === true && seen.proposal.closures.map((row) => row.ticket)).toEqual([BUY_STOP])
    expect((await apply(seen.fingerprint, { closed: [BUY_STOP] })).status).toBe(201)

    expect(getClosure(temp.db, held.id)).toMatchObject({
      source: 'BROKER', order_ticket: BUY_STOP, order_state: 'CANCELED', broker_time: '2026-10-06T16:33:56',
      closed_at: '2026-10-06T17:03:56+03:30',
    })
    expect(open()).toEqual([])

    const again = await preview()
    expect(again.proposal?.ok === true && again.proposal.closures).toEqual([])
    expect(again.proposal?.ok === true && again.proposal.synced.map((row) => row.ticket)).toContain(BUY_STOP)
  })

  it('is not closed when the closure is left unticked', async () => {
    const { plan, preview, apply, open } = await journal()
    const held = plan(ticketedPlan)
    expect((await apply((await preview()).fingerprint, { closed: [] })).status).toBe(201)
    expect(open()).toEqual([held.id])
  })

  it('refuses a closure the preview did not offer, and writes nothing', async () => {
    const { account, preview, apply } = await journal()
    const seen = await preview()
    const response = await apply(seen.fingerprint, { ticked: ['DEAL:341997839'], closed: [BUY_STOP] })
    expect(response.status).toBe(400)
    expect(listCardsByDay(temp.db, account.id, DAY)).toEqual([])
    expect(listAllClosures(temp.db)).toEqual([])
  })

  it('writes the cancelled order as a plan already closed, when he ticks its row', async () => {
    const { account, preview, apply, open } = await journal()
    expect((await apply((await preview()).fingerprint, { ticked: [BUY_STOP] })).status).toBe(201)
    const [written] = listCardsByDay(temp.db, account.id, DAY)
    expect(written).toMatchObject({ kind: 'PLAN', mt5_ticket: BUY_STOP, occurred_at: '2026-10-06T15:47:53+03:30' })
    expect(getClosure(temp.db, written?.id ?? '')).toMatchObject({ source: 'BROKER', order_state: 'CANCELED' })
    expect(open()).toEqual([])
  })
})

describe('"I withdrew this plan"', () => {
  it('closes a plan he typed, shows on its day, and "Reopen" puts it back', async () => {
    const { plan, withdraw, reopen, open, dayClosures } = await journal()
    const typed = plan()
    expect((await withdraw(typed.id)).status).toBe(201)
    expect(open()).toEqual([])
    expect(await dayClosures()).toMatchObject([{ card_id: typed.id, source: 'WITHDRAWN', closed_at: AT, order_ticket: null }])

    expect((await reopen(typed.id)).status).toBe(204)
    expect(open()).toEqual([typed.id])
    expect(await dayClosures()).toEqual([])
  })

  it('is refused, by name, on a plan holding an order, twice, on a trade, and on one a trade is recorded from', async () => {
    const { account, plan, withdraw } = await journal()
    const ticketed = plan(ticketedPlan)
    expect(await (await withdraw(ticketed.id)).json()).toEqual({
      error: `this plan holds ${BUY_STOP} — MetaTrader's own order state closes it, through the sync`,
    })

    const typed = plan()
    expect((await withdraw(typed.id)).status).toBe(201)
    expect(await (await withdraw(typed.id)).json()).toEqual({ error: 'this plan is already closed' })

    const trade = createCard(temp.db, makeTradeCard(account.id, { day: DAY }), { by: 'owner' })
    expect(await (await withdraw(trade.id)).json()).toEqual({ error: 'only a plan can be withdrawn' })

    const recorded = plan()
    createCard(temp.db, makeTradeCard(account.id, { day: DAY, from_plan_card_id: recorded.id }), { by: 'owner' })
    expect(await (await withdraw(recorded.id)).json()).toEqual({ error: 'a trade is already recorded from this plan' })
  })

  it('never reopens a plan the broker closed', async () => {
    const { plan, preview, apply, reopen, open } = await journal()
    const held = plan(ticketedPlan)
    await apply((await preview()).fingerprint, { closed: [BUY_STOP] })
    expect((await reopen(held.id)).status).toBe(400)
    expect(open()).toEqual([])
  })

  it('a withdrawn plan deleted and restored comes back withdrawn — the soft delete fires no cascade', async () => {
    const { plan, withdraw, open } = await journal()
    const typed = plan()
    await withdraw(typed.id)
    deleteCard(temp.db, typed.id, AT)
    restoreCard(temp.db, typed.id)
    expect(getClosure(temp.db, typed.id)?.source).toBe('WITHDRAWN')
    expect(open()).toEqual([])
  })
})

/**
 * **«منقضی شد», by his press** (UX-11A1 items 1 + 8, D-1029): its own closure, judged where a withdrawal is, a line of
 * the plan's history, and undone by «باز کردن دوباره» — as is a plan that closed by itself. Red-proof, this file alone:
 * `reopenPlan`'s DELETE left at WITHDRAWN only — "Reopen puts it back" red.
 */
describe('«منقضی شد»', () => {
  // Oldest first: `listRevisions` answers newest first.
  const closureLines = (cardId: string) => listRevisions(temp.db, cardId).toReversed()
    .flatMap((revision) => revision.changes.filter((change) => change.field === 'plan_closure').map((change) => [revision.actor, change.from, change.to]))

  it('closes a plan he typed as EXPIRED — his history line says so — and "Reopen" puts it back', async () => {
    const { plan, reopen, expire, open, dayClosures } = await journal()
    const typed = plan()
    expect((await expire(typed.id)).status).toBe(201)
    expect(open()).toEqual([])
    expect(await dayClosures()).toMatchObject([{ card_id: typed.id, source: 'EXPIRED', closed_at: AT, order_ticket: null, order_state: null, broker_time: null }])

    expect((await reopen(typed.id)).status).toBe(204)
    expect(open()).toEqual([typed.id])
    expect(closureLines(typed.id)).toEqual([['owner', null, 'EXPIRED'], ['owner', 'EXPIRED', null]])
  })

  it('is refused where a withdrawal is: a plan holding an order, one already closed, one a trade is recorded from', async () => {
    const { account, plan, withdraw, expire } = await journal()
    const ticketed = plan(ticketedPlan)
    expect(await (await expire(ticketed.id)).json()).toEqual({
      error: `this plan holds ${BUY_STOP} — MetaTrader's own order state closes it, through the sync`,
    })
    const withdrawn = plan()
    await withdraw(withdrawn.id)
    expect(await (await expire(withdrawn.id)).json()).toEqual({ error: 'this plan is already closed' })
    expect(getClosure(temp.db, withdrawn.id)?.source).toBe('WITHDRAWN')
    const recorded = plan()
    createCard(temp.db, makeTradeCard(account.id, { day: DAY, from_plan_card_id: recorded.id }), { by: 'owner' })
    expect(await (await expire(recorded.id)).json()).toEqual({ error: 'a trade is already recorded from this plan' })
  })

  it('a plan that closed by itself is his to reopen too', async () => {
    const { plan, reopen, open } = await journal()
    const typed = plan()
    closeOwn(temp.db, typed.id, 'LAPSED', { id: '00000000-0000-4000-8000-0000000000aa', at: AT }, { by: 'system' })
    expect(open()).toEqual([])
    expect((await reopen(typed.id)).status).toBe(204)
    expect(open()).toEqual([typed.id])
    expect(closureLines(typed.id)).toEqual([['system', null, 'LAPSED'], ['owner', 'LAPSED', null]])
  })
})
