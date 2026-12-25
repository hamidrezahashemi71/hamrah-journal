import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { DayHeatSchema } from '../../shared/schemas/day-heat.ts'
import { DayResultsSchema, type DayResults } from '../../shared/schemas/day-results.ts'
import { StatsReportSchema, type StatsReport } from '../../shared/schemas/stats.ts'
import { dayLoss } from '../domain/balance.ts'
import { tradeFacts } from '../domain/day-review/trades.ts'
import { createAccount, getAccount } from '../repository/accounts.ts'
import { createCard, listBalanceAffectingCards } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { makeAccount, makeCard, makeCardOfKind, makeResultCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { readDayReviewInput } from './day-review-input.ts'
import { statsRoutes } from './stats-routes.ts'

/**
 * **«کارنامهٔ روز»'s read IS «آمار»'s count, for every day** (DAY-STATS-1 C1, D-1155; the plan's §4.2, scope-warden's
 * binding pin). A journal of eight days, each holding one case the one-day read must survive (XAUUSD at 0.01 lot: the stop
 * 4.71 below the entry risks 4.71 USD):
 *
 * - D0 — nothing filed: zeros, no balance.
 * - D1 — a pyramid of two legs recorded from two plans (+9.42 YES, −4.71 PARTLY), a trade netting exactly 0 (NO), a trade
 *   with no stop (+2.35, unanswered): 4 trades, 3 ideas; the balance moved by the trades alone.
 * - D2 — a trade carried overnight, closed by a #result filed on D3: closed here with its whole net, the balance unmoved.
 * - D3 — that close: no trade, the balance moved by it.
 * - D4 — a #result settling no #trade. D5 — a #result whose trade is in the bin. D6 — a deposit (never P/L, D-340).
 * - D7 — a trade closed in PART (half its volume, +3.00) and an open trade: «آمار» reads the first as closed (any settling
 *   card closes it — data-integrity-reviewer's M2, pinned so a ruling on «آمار» moves the box with it); the open one's own
 *   commission (−0.70) moves the balance beside its trades' net (C1's review, MINOR 1).
 *
 * Red-proofs, each against this file alone after a green no-op: an open trade counted as closed (pin 1); `moved_otherwise`
 * without its (end − start) term (the deposit day).
 */
const [D0, D1, D2, D3, D4, D5, D6, D7] = ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26']
const DAYS = [D0, D1, D2, D3, D4, D5, D6, D7]
const at = (day: string, hhmm: string): string => `${day}T${hhmm}:00+03:30`

let temp: TempDb
let roots: string[]
let accountId: string
let carried: Card
const mkdir = (): string => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-day-results-'))
  roots.push(root)
  return root
}

function seed(): void {
  const account = createAccount(temp.db, makeAccount({ name: 'Day results', opened_on: '2026-10-01' }))
  accountId = account.id
  const card = (one: Card, by: 'owner' | 'system' | 'sync' = 'owner'): Card => createCard(temp.db, one, { by })
  const trade = (day: string, hhmm: string, extra: Partial<Card> = {}, by: 'owner' | 'sync' = 'owner'): Card =>
    card(makeTradeCard(account.id, { day, occurred_at: at(day, hhmm), volume_lots_hundredths: 1, ...extra }), by)
  const result = (day: string, hhmm: string, settles: string | null, money: Partial<Card>, by: 'owner' | 'sync' = 'owner'): Card =>
    card(makeResultCard(account.id, { day, occurred_at: at(day, hhmm), settles_card_id: settles, ...money }), by)

  const planA = card(makeCard(account.id, { kind: 'PLAN', day: D1, occurred_at: at(D1, '08:00'), body: 'leg 1', ...POSITION }))
  const planB = card(makeCard(account.id, { kind: 'PLAN', day: D1, occurred_at: at(D1, '08:01'), body: 'leg 2', ...POSITION }))
  const legA = trade(D1, '09:00', { from_plan_card_id: planA.id, mt5_ticket: 'DEAL:7001', pyramid_id: 'DEAL:7001', leg_index: 1, plan_adherence: 'YES' }, 'sync')
  const legB = trade(D1, '09:01', { from_plan_card_id: planB.id, mt5_ticket: 'DEAL:7002', pyramid_id: 'DEAL:7001', leg_index: 2, plan_adherence: 'PARTLY' }, 'sync')
  result(D1, '10:00', legA.id, { profit_minor: 942 })
  result(D1, '10:01', legB.id, { loss_minor: 471 })
  result(D1, '11:05', trade(D1, '11:00', { plan_adherence: 'NO' }).id, { profit_minor: 0, loss_minor: 0 })
  result(D1, '12:05', trade(D1, '12:00', { stop_price_scaled: null }).id, { profit_minor: 235 })

  carried = trade(D2, '16:00')
  result(D3, '09:00', carried.id, { profit_minor: 471 })
  result(D4, '10:00', null, { profit_minor: 1_000 })
  const binned = trade(D5, '10:00')
  result(D5, '10:30', binned.id, { loss_minor: 471 })
  expect(deleteCard(temp.db, binned.id, '2026-10-24T08:00:00Z')).toBe(0)
  card(makeCardOfKind(account.id, getCardKind('BALANCE'), { day: D6, occurred_at: at(D6, '12:00'), amount_minor: 50_000 }), 'system')
  // A part close is MetaTrader's exit fact: written by the sync, with its deal's ticket.
  const half = trade(D7, '09:00', { volume_lots_hundredths: 2, mt5_ticket: 'DEAL:7100' }, 'sync')
  result(D7, '09:30', half.id, { profit_minor: 300, closed_volume_lots_hundredths: 1, mt5_ticket: 'DEAL:7101' }, 'sync')
  // Its own commission moves the balance while it is open (D-312) — the reviewer's MINOR 1: a cause of `moved_otherwise`.
  trade(D7, '11:00', { mt5_ticket: 'DEAL:7200', commission_minor: -70 }, 'sync')
}

beforeEach(() => {
  temp = makeTempDb()
  roots = []
  seed()
})
afterEach(() => {
  temp.cleanup()
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true })
})

const routes = () => statsRoutes({
  db: temp.db, dbFile: temp.dbFile, mediaRoot: mkdir(), exportRoot: null, newId: () => crypto.randomUUID(), pickFolder: () => Promise.resolve(null), today: () => D7, dataRoot: mkdir(),
})
async function dayOf(day: string, id = accountId): Promise<DayResults> {
  const response = await routes().request(`/accounts/${id}/days/${day}`)
  expect(response.status).toBe(200)
  return DayResultsSchema.parse(await response.json())
}
async function reportOf(day: string): Promise<StatsReport> {
  const response = await routes().request(`/accounts/${accountId}?from=${day}&to=${day}`)
  expect(response.status).toBe(200)
  return StatsReportSchema.parse(await response.json())
}

/** «آمار»'s best line, by the rule the box names: the highest R, a tie to the earliest fill by instant, then the id. */
function bestLine(report: StatsReport): DayResults['best'] {
  const withR = report.trades.flatMap((line) => (line.figure.r_hundredths === null ? [] : [{ line, r: line.figure.r_hundredths }]))
  const [first] = [...withR].sort((a, b) => b.r - a.r || Date.parse(a.line.occurred_at) - Date.parse(b.line.occurred_at) || (a.line.card_id < b.line.card_id ? -1 : 1))
  if (first === undefined) return null
  const { line: best } = first
  return { card_id: best.card_id, occurred_at: best.occurred_at, figure: best.figure, direction: best.direction, symbol: best.symbol }
}

describe('GET /accounts/:id/days/:day — «آمار»’s own count of one day', () => {
  it('is, for every day, what «آمار»’s report says for that day alone — figure for figure', async () => {
    for (const day of DAYS) {
      const [answer, report] = [await dayOf(day), await reportOf(day)]
      const said = `on ${day}`
      expect(answer.day, said).toBe(day)
      expect(answer.currency, said).toBe(report.currency)
      expect(answer.closed.n, said).toBe(report.closed_n)
      expect(answer.trades.open_n, said).toBe(report.open_n)
      expect(answer.trades.n, said).toBe(report.closed_n + report.open_n)
      expect({ wins: answer.closed.wins, losses: answer.closed.losses, flat_n: answer.closed.flat_n }, said).toEqual({ wins: report.win_loss.wins, losses: report.win_loss.losses, flat_n: report.win_loss.flat_n })
      expect(answer.closed.net, said).toEqual(report.daily[0]?.total ?? null)
      const lines = report.trades
      expect(answer.adherence, said).toEqual({
        yes: lines.filter((line) => line.plan_adherence === 'YES').length,
        partly: lines.filter((line) => line.plan_adherence === 'PARTLY').length,
        no: lines.filter((line) => line.plan_adherence === 'NO').length,
        unanswered: lines.filter((line) => line.plan_adherence === null).length,
      })
      expect(answer.best, said).toEqual(bestLine(report))
      expect(answer.balance?.end_minor, said).toBe(report.equity.points[0]?.balance_minor)
      // The day row's net against the closed trades' own figures: two sources of one sum — the money, and the R over the
      // trades that have one (data-integrity-reviewer, NOTE 4).
      expect(answer.closed.net?.net_minor ?? null, said).toBe(lines.length === 0 ? null : lines.reduce((total, line) => total + line.figure.net_minor, 0))
      const rs = lines.flatMap((line) => (line.figure.r_hundredths === null ? [] : [line.figure.r_hundredths]))
      expect({ r: answer.closed.net?.r_hundredths ?? null, n: answer.closed.net?.r_n ?? 0 }, said).toEqual({ r: rs.length === 0 ? null : rs.reduce((total, r) => total + r, 0), n: rs.length })
    }
  })

  it('counts by hand what «آمار» does not: the ideas, and each day’s trades', async () => {
    const counted = await Promise.all(DAYS.map(async (day) => [day, (await dayOf(day)).trades] as const))
    expect(Object.fromEntries(counted)).toEqual({
      [D0]: { n: 0, open_n: 0, ideas_n: 0 },
      [D1]: { n: 4, open_n: 0, ideas_n: 3 }, // two legs of one pyramid from two plans: one idea
      [D2]: { n: 1, open_n: 0, ideas_n: 1 },
      [D3]: { n: 0, open_n: 0, ideas_n: 0 },
      [D4]: { n: 0, open_n: 0, ideas_n: 0 },
      [D5]: { n: 0, open_n: 0, ideas_n: 0 }, // its trade is in the bin
      [D6]: { n: 0, open_n: 0, ideas_n: 0 },
      [D7]: { n: 2, open_n: 1, ideas_n: 2 }, // the trade closed in part is closed, as «آمار» reads it
    })
    const d1 = await dayOf(D1)
    expect({ flat: d1.closed.flat_n, wins: d1.closed.wins.n, losses: d1.closed.losses.n, adherence: d1.adherence }).toEqual({ flat: 1, wins: 2, losses: 1, adherence: { yes: 1, partly: 1, no: 1, unanswered: 1 } })
    expect(d1.closed.net?.r_n).toBe(3) // the trade with no stop has no R
  })

  it('reads a trade carried overnight closed on its own day with its whole net, and the next day’s balance moved by its close', async () => {
    const filed = await dayOf(D2)
    expect({ closed: filed.closed.n, net: filed.closed.net?.net_minor, moved: filed.balance?.moved_otherwise }).toEqual({ closed: 1, net: 471, moved: true })
    expect(filed.best?.card_id).toBe(carried.id)
    const closedOn = await dayOf(D3)
    expect({ trades: closedOn.trades.n, net: closedOn.closed.net, pnl: closedOn.balance?.pnl_minor, moved: closedOn.balance?.moved_otherwise }).toEqual({ trades: 0, net: null, pnl: 471, moved: true })
  })

  it('takes the balance the day page shows (D-205), each day starting where the last ended; says when it moved otherwise', async () => {
    const account = getAccount(temp.db, accountId)
    if (account === null) throw new Error('the seeded account is gone')
    const cards = listBalanceAffectingCards(temp.db, accountId)
    let previousEnd: number | null = null
    const moved: Record<string, boolean | undefined> = {}
    for (const day of DAYS.slice(1)) {
      const { balance } = await dayOf(day)
      const view = dayLoss(account.initial_balance_minor, cards, day)
      expect({ start: balance?.start_minor, pnl: balance?.pnl_minor }, day).toEqual({ start: view.balance_at_day_start_minor, pnl: view.day_net_minor })
      if (previousEnd !== null) expect(balance?.start_minor, day).toBe(previousEnd)
      previousEnd = balance?.end_minor ?? null
      moved[day] = balance?.moved_otherwise
    }
    // D2 moved LESS than its trades (its close is filed on D3), D7 by its open trade's commission: either way, a flag.
    expect(moved).toEqual({ [D1]: false, [D2]: true, [D3]: true, [D4]: true, [D5]: true, [D6]: true, [D7]: true })
    const { balance: deposit } = await dayOf(D6)
    if (deposit === null) throw new Error('the deposit day holds a card: it has a balance')
    expect({ pnl: deposit.pnl_minor, change: deposit.end_minor - deposit.start_minor }).toEqual({ pnl: 0, change: 50_000 })
    expect((await dayOf(D0)).balance).toBeNull()
  })

  it('agrees with the day review’s facts — its trades, and the net of those closed', async () => {
    for (const day of DAYS) {
      const facts = tradeFacts(readDayReviewInput(temp.db, accountId, day))
      const answer = await dayOf(day)
      expect({ n: answer.trades.n, net: answer.closed.net?.net_minor ?? null }, day).toEqual({ n: facts.n, net: facts.net_minor })
    }
  })

  it('answers 404 for no such account, 400 for a malformed day, a SIM account in its own currency — and writes nothing', async () => {
    const sim = createAccount(temp.db, makeAccount({ name: 'Day results — sim', account_type: 'SIM', currency: 'EUR' }))
    // Another connection's commit moves this one's `data_version`; every table's rows, counted.
    const version = (): unknown => temp.db.pragma('data_version', { simple: true })
    const tables = temp.db.prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name)
    const counts = (): Record<string, unknown> => Object.fromEntries(tables.map((name) => [name, temp.db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get()]))
    const [before, rows] = [version(), counts()]
    expect((await routes().request(`/accounts/${crypto.randomUUID()}/days/${D1}`)).status).toBe(404)
    expect((await routes().request(`/accounts/${accountId}/days/2026-13-40`)).status).toBe(400)
    expect((await routes().request(`/accounts/${accountId}/days/yesterday`)).status).toBe(400)
    expect(await dayOf(D1, sim.id)).toMatchObject({ currency: 'EUR', trades: { n: 0 }, balance: null })
    for (const day of DAYS) await dayOf(day)
    expect({ version: version(), rows: counts() }).toEqual({ version: before, rows })
  })
})

/**
 * **«نقشهٔ عملکرد» reads every day as «کارنامهٔ روز» reads it, and sums as «آمار» sums** (HEATMAP-1, D-1232) — over the same
 * eight days, whose D2, D3 and D7 move the balance by other than their trades' net. Red-proof: the day's net put where
 * the balance's P/L is.
 */
describe('GET /accounts/:id/days?from&to — every day by the one-day count', () => {
  const ask = (query: string, id = accountId) => routes().request(`/accounts/${id}/days?${query}`)

  it('answers each day as the one-day read does, and the range’s sums as the report does', async () => {
    const response = await ask(`from=${D0}&to=${D7}`)
    expect(response.status).toBe(200)
    const heat = DayHeatSchema.parse(await response.json())
    const report = StatsReportSchema.parse(await (await routes().request(`/accounts/${accountId}?from=${D0}&to=${D7}`)).json())
    const withCards = (await Promise.all(DAYS.map((day) => dayOf(day)))).filter((one) => one.balance !== null)
    expect(withCards).toHaveLength(7)
    expect(heat.days).toEqual(withCards.map((one) => ({
      day: one.day, trades_n: one.trades.n, wins_n: one.closed.wins.n, losses_n: one.closed.losses.n, net_minor: one.closed.net?.net_minor ?? null,
      start_minor: one.balance?.start_minor, pnl_minor: one.balance?.pnl_minor, pnl_bp: one.balance?.pnl_bp,
    })))
    expect(heat.totals).toEqual({
      trades_n: report.closed_n + report.open_n, wins_n: report.win_loss.wins.n, losses_n: report.win_loss.losses.n,
      win_rate: report.win_rate, net_minor: report.daily.at(-1)?.cumulative.net_minor,
    })
    // The carried trade: its net on the day it was filed, the balance moved on the day it closed.
    expect(heat.days.find((one) => one.day === D2)).toMatchObject({ net_minor: 471, pnl_minor: 0 })
    expect(heat.days.find((one) => one.day === D3)).toMatchObject({ trades_n: 0, net_minor: null, pnl_minor: 471 })
  })

  it('refuses a range that ends before it begins, and an account that is not there', async () => {
    expect((await ask(`from=${D7}&to=${D0}`)).status).toBe(400)
    expect((await ask(`from=${D0}&to=${D7}`, '7d1b2c3e-0000-4000-8000-0000000000ff')).status).toBe(404)
  })
})
