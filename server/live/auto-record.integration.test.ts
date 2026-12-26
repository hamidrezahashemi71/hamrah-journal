import { createServer, type Server } from 'node:http'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { openedDuringPause } from '../../shared/day-pause/rule.ts'
import type { Reconciliation } from '../../shared/reconcile/reconcile.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { DayOrder } from '../../shared/schemas/day-order.ts'
import type { Deal, DealsSnapshot } from '../../shared/schemas/deal.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import type { LivePosition, LiveSnapshot } from '../../shared/schemas/live.ts'
import { createApp } from '../http/app.ts'
import type { DaySyncAnswer } from '../http/day-sync.ts'
import { mountTerminal } from '../http/terminal.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAlerts } from '../repository/alert-events.ts'
import { createCard, listCardsByDay, updateCard } from '../repository/cards.ts'
import { deleteCard, deleteCardPermanently } from '../repository/deleted-cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { listFreshPlanTrades } from '../repository/plan-fills.ts'
import { listScenarioMembers } from '../repository/scenario-groups.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import type { Deliver } from './deliver.ts'
import { createGuard, type Guard } from './tick.ts'
import { NO_DAY_GATE, NO_ENDS } from './judged-day.ts'
import type { BarsSource } from '../terminal/bars-source.ts'

/**
 * **Automatic recording, end to end** (5L-B; spec §3 L-B and the owner's rulings of 2026-10-11): the guard's real tick
 * against a real database, then the real app — the reconciliation's route and the day sync's — against a stand-in
 * connector that answers both with the same MetaTrader the tick was shown.
 *
 * One gold position on the broker's 2026-10-06 (+03:00; Tehran +03:30), on an account opened that day with 10,000.00:
 *
 *   11:00   opened 0.10 lot, commission −0.70                          MetaTrader's balance   9,999.30
 *   11:30   0.05 closed, +25.00, commission −0.35     net +24.65                             10,023.95
 *   12:00   the rest closed, −10.00, commission −0.35  net −10.35                            10,013.60
 *
 * The journal's balance is derived from the cards alone (R-b, D-312): 10,000.00 − 0.70 on the `#trade`, + 24.65 and
 * − 10.35 on its two `#result`s. So the badge can only read ✅ if each card was written, once, with the broker's figures.
 *
 * Red-proofs, each run against this file alone (eleven — the last three are session 6's): the `#trade` held back until the first exit; a result per
 * position instead of per exit deal; a deal of an earlier broker day written; a row the proposal left unticked written
 * anyway — the deleted card came back; the destroyed ticket not read — the destroyed card came back; R17 fired while the position was still open; R17 fired over a reason and a setup
 * already written; R17 silent for an untagged setup; the recorder's card written without its position; the fee refusal not said; the switch ignored — each turned a case below red.
 */
const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const LOGIN = 53_196_379
const DAY = '2026-10-06'
const MIDNIGHT = 1_791_244_800 // the broker's 2026-10-06 00:00, on its own clock
const INITIAL = 1_000_000
const POSITION = 900_000_001
const at = (hours: number, minutes = 0): number => MIDNIGHT + hours * 3_600 + minutes * 60
const nowAt = (brokerUnix: number): Date => new Date((brokerUnix - 3 * 3_600) * 1000)

const deal = (ticket: number, entry: Deal['entry'], atBroker: number, more: Partial<Deal> = {}): Deal => ({
  ticket: `DEAL:${String(ticket)}`, order: ticket, position_id: POSITION, symbol: 'XAUUSD', deal_type: entry === 'IN' ? 'BUY' : 'SELL', entry,
  price_scale: 100, price_scaled: 414_000, volume_lots_hundredths: 5, commission_minor: 0, swap_minor: 0, profit_minor: 0, fee_minor: 0,
  broker_time_unix: atBroker, ...more,
})
const OPENED = deal(800_000_001, 'IN', at(11), { volume_lots_hundredths: 10, commission_minor: -70 })
const PARTIAL = deal(800_000_002, 'OUT', at(11, 30), { profit_minor: 2_500, commission_minor: -35 })
const CLOSED = deal(800_000_003, 'OUT', at(12), { profit_minor: -1_000, commission_minor: -35 })
const [TRADE, FIRST, SECOND] = [OPENED.ticket, PARTIAL.ticket, CLOSED.ticket]

const open = (volume_lots_hundredths: number, more: Partial<LivePosition> = {}): LivePosition => ({
  ticket: `POSITION:${String(POSITION)}`, symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths, price_scale: 100,
  entry_scaled: 414_000, stop_scaled: 413_000, target_scaled: null, profit_minor: 0, swap_minor: 0, opened_broker_time_unix: at(11), ...more,
})

/** MetaTrader at one moment: its deals so far, the balance they add up to, and what is still open. */
interface Moment {
  readonly deals: readonly Deal[]
  readonly positions: readonly LivePosition[]
  readonly now: Date
  /** The day's orders, where a case has a pending one; none otherwise. */
  readonly orders?: readonly DayOrder[]
}
const balanceOf = (deals: readonly Deal[]): number =>
  deals.reduce((sum, one) => sum + one.profit_minor + one.commission_minor + one.swap_minor + one.fee_minor, INITIAL)
const AT_ENTRY: Moment = { deals: [OPENED], positions: [open(10)], now: nowAt(at(11, 1)) }
const AT_PARTIAL: Moment = { deals: [OPENED, PARTIAL], positions: [open(5)], now: nowAt(at(11, 31)) }
const AT_CLOSE: Moment = { deals: [OPENED, PARTIAL, CLOSED], positions: [], now: nowAt(at(12, 1)) }

let temp: TempDb
let fake: Server | null = null
let moment: Moment
let accountId: string
const afterWrite = vi.fn()
const deliver = vi.fn<Deliver>(() => 'never')
/** The recorder's files as the connector lists them. None here: the account is recorded from the connector alone. */
let recorderFiles: [] | null
/** The M1 bars source, where a case has one (EXIT-PRICE part 2); none otherwise, and then nothing is read. */
let bars: BarsSource | undefined

const historyOf = (): DealsSnapshot => ({
  ...DEALS, account: { ...DEALS.account, number: LOGIN, balance_minor: balanceOf(moment.deals) },
  deals: [...moment.deals], deals_refused: [], opening_orders: [], orders: [...(moment.orders ?? [])], orders_refused: [], balance_deals: [], balance_deal_times: [],
})
const liveOf = (): LiveSnapshot => {
  const balance_minor = balanceOf(moment.deals)
  return { account: { number: LOGIN, currency: 'USD', balance_minor, equity_minor: balance_minor }, positions: [...moment.positions] }
}

const guardOn = (report?: (cause: unknown) => void): Guard => createGuard({ endsOf: NO_ENDS, dayGateOf: NO_DAY_GATE,
  db: temp.db, live: { readLive: () => Promise.resolve({ state: 'present', snapshot: liveOf() }) },
  terminal: { readHistory: () => Promise.resolve({ state: 'present', snapshot: historyOf() }) },
  stops: { readRecorderFiles: () => Promise.resolve(recorderFiles) }, now: () => moment.now, newId: () => crypto.randomUUID(), deliver, afterWrite, ...(report === undefined ? {} : { report }), ...(bars === undefined ? {} : { bars }),
})

/** One tick at a moment of the day. */
async function seen(guard: Guard, next: Moment): Promise<void> {
  moment = next
  await guard.tick()
}

beforeEach(() => {
  temp = makeTempDb()
  moment = AT_ENTRY
  recorderFiles = []
  bars = undefined
  afterWrite.mockClear()
  deliver.mockClear()
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: LOGIN, opened_on: DAY, initial_balance_minor: INITIAL })).id
  // The same MetaTrader, for the app's own reads: the balance the badge compares, and the deals the day sync proposes from.
  fake = createServer((request, response) => {
    const path = new URL(request.url ?? '', 'http://x').pathname
    const account = { ...SNAPSHOT.account, number: LOGIN, balance_minor: balanceOf(moment.deals) }
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(path === '/snapshot' ? { ...SNAPSHOT, account, orders: [], positions: [] } : historyOf()))
  })
})
afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

/** The real app over the same journal, reading the stand-in connector. */
async function app() {
  if (fake === null) throw new Error('no connector')
  const port = fake.listening ? (fake.address() as { port: number }).port : await listenFetchable(fake)
  const built = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(built, connectorAt(`http://127.0.0.1:${String(port)}`), temp.db)
  return {
    badge: async (): Promise<Reconciliation> => (await (await built.request(`/api/terminal/reconciliation?account=${accountId}`)).json()) as Reconciliation,
    proposals: async (): Promise<unknown> => (await built.request(`/api/accounts/${accountId}/plan-proposals`)).json(),
    link: (cardId: string, planId: string) => built.request(`/api/cards/${cardId}/plan-link`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan_id: planId }) }),
    preview: async (): Promise<DaySyncAnswer> => (await (await built.request(`/api/terminal/day-sync?day=${DAY}&account=${accountId}`)).json()) as DaySyncAnswer,
  }
}

const cards = (): Card[] => listCardsByDay(temp.db, accountId, DAY)
const written = () => cards().map((card) => [card.kind, card.mt5_ticket])
const cardOf = (ticket: string): Card => {
  const card = cards().find((one) => one.mt5_ticket === ticket)
  if (card === undefined) throw new Error(`no card holds ${ticket}`)
  return card
}
const alertsOf = (rule: string) => listAllAlerts(temp.db).filter((alert) => alert.rule === rule)
/** What a day sync would still write, and the rows it holds back with a card he removed beside them. */
const stillToWrite = (answer: DaySyncAnswer): string[] => (answer.proposal?.ok === true ? answer.proposal.rows.filter((row) => row.choice === 'write').map((row) => row.ticket) : ['no proposal'])
const removedRows = (answer: DaySyncAnswer) => (answer.proposal?.ok === true ? answer.proposal.rows.filter((row) => row.deleted !== null).map((row) => [row.ticket, row.choice, row.deleted?.destroyed ?? false]) : [])

describe('the cards it writes', () => {
  it('writes the #trade when the position opens — the broker’s figures, no reason, his to write', async () => {
    await seen(guardOn(), AT_ENTRY)
    expect(written()).toEqual([['TRADE', TRADE]])
    expect(cardOf(TRADE)).toMatchObject({
      day: DAY, body: '', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 10, entry_price_scaled: 414_000, commission_minor: -70, swap_minor: 0,
      mt5_broker_time: '2026-10-06T11:00:00', occurred_at: '2026-10-06T11:30:00+03:30', pyramid_id: TRADE, leg_index: 1, balance_at_plan_minor: INITIAL,
    })
  })

  it('writes one #result per exit deal — profit, commission and swap as one net — each settling the #trade', async () => {
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    await seen(guard, AT_PARTIAL)
    expect(written()).toEqual([['TRADE', TRADE], ['RESULT', FIRST]])
    await seen(guard, AT_CLOSE)
    expect(written()).toEqual([['TRADE', TRADE], ['RESULT', FIRST], ['RESULT', SECOND]])
    const trade = cardOf(TRADE)
    expect(cardOf(FIRST)).toMatchObject({ profit_minor: 2_465, loss_minor: 0, commission_minor: -35, settles_card_id: trade.id, body: '' })
    expect(cardOf(SECOND)).toMatchObject({ profit_minor: 0, loss_minor: 1_035, commission_minor: -35, settles_card_id: trade.id })
  })

  /**
   * **Each result carries what its own exit deal was filled at, and why** (EXIT-PRICE part 1, 0024) — the day sync's
   * one writer (D-423), so the same three columns. A partial close by hand at 4152.50, then the stop at 4129.75.
   * Red first, against this file alone: with the three left out of the row's `columns` both results held nulls.
   */
  it('writes each #result’s exit price, its scale and the reason, and none of them on the #trade', async () => {
    const partial = { ...PARTIAL, price_scaled: 415_250, reason: 0 }
    const stopped = { ...CLOSED, price_scaled: 412_975, reason: 4 }
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    await seen(guard, { ...AT_PARTIAL, deals: [OPENED, partial] })
    await seen(guard, { ...AT_CLOSE, deals: [OPENED, partial, stopped] })
    expect(cardOf(FIRST)).toMatchObject({ exit_price_scaled: 415_250, exit_price_scale: 100, exit_reason: 'OTHER' })
    expect(cardOf(SECOND)).toMatchObject({ exit_price_scaled: 412_975, exit_price_scale: 100, exit_reason: 'STOP' })
    expect(cardOf(TRADE)).toMatchObject({ exit_price_scaled: null, exit_price_scale: null, exit_reason: null })

    // A later look, MetaTrader now answering another price for the same deals: nothing is written over.
    const before = JSON.stringify(cards())
    await seen(guard, { ...AT_CLOSE, deals: [OPENED, { ...partial, price_scaled: 1 }, { ...stopped, price_scaled: 1, reason: 5 }] })
    expect(JSON.stringify(cards())).toBe(before)
  })

  /** The journal was started after the position had come and gone: one look writes all three, the trade before its results. */
  /**
   * **The trade takes how far it went at its LAST exit, and not before** (EXIT-PRICE part 2, D-477). In 0.10 at
   * 4140.00 at 11:00; 0.05 out at 4152.50 at 11:30, the rest stopped at 4129.75 at 12:00. Whole minutes between:
   * 11:01 … 11:59. One bar in them reached 4156.00 and 4127.00 (bid; the made-up bars of a test).
   * Average exit: (415250 × 5 + 412975 × 5) ÷ 10 = 414112.5 → 414113, half away from zero.
   * Red first, against this file alone: with the look left out of the tick, all four stayed null.
   */
  it('fills the #trade’s excursion at the last exit — nothing at the entry or the partial close — and once', async () => {
    const asked: [string, number, number][] = []
    bars = {
      readBars: (symbol, from, to) => (asked.push([symbol, from, to]), Promise.resolve({
        state: 'present', snapshot: { symbol, timeframe: 'M1', price_scale: 100, bars: [{ time: at(11, 10), high_scaled: 415_600, low_scaled: 412_700 }] },
      })),
    }
    const partial = { ...PARTIAL, price_scaled: 415_250 }
    const stopped = { ...CLOSED, price_scaled: 412_975 }
    const blank = { mfe_price_scaled: null, mae_price_scaled: null, avg_exit_price_scaled: null, excursion_timeframe: null }
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    await seen(guard, { ...AT_PARTIAL, deals: [OPENED, partial] })
    expect(cardOf(TRADE)).toMatchObject(blank)
    expect(asked).toEqual([])

    const closed = { ...AT_CLOSE, deals: [OPENED, partial, stopped] }
    await seen(guard, closed)
    expect(cardOf(TRADE)).toMatchObject({ mfe_price_scaled: 415_600, mae_price_scaled: 412_700, avg_exit_price_scaled: 414_113, excursion_timeframe: 'M1' })
    expect(asked).toEqual([['XAUUSD', at(11, 1), at(11, 59)]])
    // The results hold none of it, and a later tick — or a restart — reads nothing again.
    for (const ticket of [FIRST, SECOND]) expect(cardOf(ticket)).toMatchObject(blank)
    await seen(guard, closed)
    await seen(guardOn(), closed)
    expect(asked).toHaveLength(1)
  })

  it('writes a position that opened and closed before it looked, whole', async () => {
    await seen(guardOn(), AT_CLOSE)
    expect(written()).toEqual([['TRADE', TRADE], ['RESULT', FIRST], ['RESULT', SECOND]])
    expect(cardOf(SECOND).settles_card_id).toBe(cardOf(TRADE).id)
  })

  it('writes a round trip only his «خواندن دوباره» reads — at exactly no money, so neither the balance nor the positions moved — at that very tick (GUARD-READ-1, B4)', async () => {
    bars = {
      readBars: (symbol) => Promise.resolve({
        state: 'present', snapshot: { symbol, timeframe: 'M1', price_scale: 100, bars: [{ time: at(11, 15), high_scaled: 415_600, low_scaled: 412_700 }] },
      }),
    }
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    const roundIn = deal(800_000_011, 'IN', at(11, 10), { position_id: POSITION + 1 })
    const roundOut = deal(800_000_012, 'OUT', at(11, 20), { position_id: POSITION + 1 })
    const unseen: Moment = { deals: [OPENED, roundIn, roundOut], positions: [open(10)], now: nowAt(at(11, 25)) }
    await seen(guard, unseen)
    expect(written(), 'nothing changed that the guard reads: the deals are not read again').toEqual([['TRADE', TRADE]])
    expect(guard.ask(accountId)).toBe(1)
    await seen(guard, { ...unseen, now: nowAt(at(11, 25) + 5) })
    expect(written()).toEqual([['TRADE', TRADE], ['TRADE', roundIn.ticket], ['RESULT', roundOut.ticket]])
    expect(cardOf(roundIn.ticket), 'and its excursion, at the same tick').toMatchObject({ mfe_price_scaled: 415_600, mae_price_scaled: 412_700, excursion_timeframe: 'M1' })
  })

  it('is the same on an account with no recorder, and when the recorder’s files were not read at all', async () => {
    recorderFiles = null
    await seen(guardOn(), AT_CLOSE)
    expect(written()).toHaveLength(3)
  })

  it('writes nothing while the account’s switch is off, and takes up where the day stands when it is switched on', async () => {
    saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, auto_record: 0 }, INSTANT)
    const guard = guardOn()
    await seen(guard, AT_CLOSE)
    expect(cards()).toEqual([])
    expect(alertsOf('R17')).toEqual([])
    saveGuardSettings(temp.db, accountId, DEFAULT_GUARD_SETTINGS, INSTANT)
    await seen(guard, AT_CLOSE)
    expect(written()).toHaveLength(3)
  })

  /** First read the morning after: yesterday's position is the day sync's to write — and R19 says it is waiting there. */
  it('never writes a deal of an earlier broker day, and says that it is waiting for the day sync', async () => {
    await seen(guardOn(), { ...AT_CLOSE, now: nowAt(at(24 + 9)) })
    expect(listCardsByDay(temp.db, accountId, DAY)).toEqual([])
    expect(alertsOf('R19')).toMatchObject([{ level: 2, subject: `POSITION:${String(POSITION)}`, broker_day: '2026-10-07', measured: { reason: 'earlier-day', ticket: TRADE } }])
  })

  it('says nothing of a deal two broker days old: that is history, and the reconciliation’s to name', async () => {
    await seen(guardOn(), { ...AT_CLOSE, now: nowAt(at(48 + 9)) })
    expect(alertsOf('R19')).toEqual([])
  })
})

describe('the reconciliation badge, on the real balance path', () => {
  it('stays ✅ after each automatic write: at the entry, after a partial close, after the last', async () => {
    const guard = guardOn()
    const { badge } = await app()
    expect((await badge()).state).toBe('differs') // the entry's commission is in MetaTrader's balance and on no card yet

    await seen(guard, AT_ENTRY)
    expect(await badge()).toEqual({ state: 'reconciled', journal_minor: 999_930, mt5_minor: 999_930 })
    await seen(guard, AT_PARTIAL)
    expect(await badge()).toEqual({ state: 'reconciled', journal_minor: 1_002_395, mt5_minor: 1_002_395 })
    await seen(guard, AT_CLOSE)
    expect(await badge()).toEqual({ state: 'reconciled', journal_minor: 1_001_360, mt5_minor: 1_001_360 })
  })
})

describe('idempotent on tickets', () => {
  it('writes nothing on a second look, nothing after a restart, and leaves the day sync nothing to do', async () => {
    const guard = guardOn()
    await seen(guard, AT_CLOSE)
    const before = cards()

    await seen(guard, AT_CLOSE)
    await seen(guard, { ...AT_CLOSE, now: nowAt(at(12, 5)) })
    await seen(guardOn(), AT_CLOSE) // a restart: nothing in memory, the tickets alone
    expect(cards()).toEqual(before)

    const { preview } = await app()
    const answer = await preview()
    expect(stillToWrite(answer)).toEqual([])
    expect(answer.proposal?.ok === true && answer.proposal.synced.map((row) => row.ticket)).toEqual([TRADE, FIRST, SECOND])
  })

  /** The other way round: he pressed the day sync first. The guard finds the tickets held and writes none of them again. */
  it('writes nothing the day sync already wrote', async () => {
    moment = AT_CLOSE
    const { preview } = await app()
    const first = await preview()
    expect(stillToWrite(first)).toEqual([TRADE, FIRST, SECOND])
    await seen(guardOn(), AT_CLOSE)
    expect(written()).toHaveLength(3)
    await seen(guardOn(), AT_CLOSE)
    expect(written()).toHaveLength(3)
  })
})

describe('a card he removed is never written back', () => {
  it('leaves a deleted card deleted — on the next look, after a restart, and in the day sync’s preview', async () => {
    const guard = guardOn()
    await seen(guard, AT_CLOSE)
    deleteCard(temp.db, cardOf(SECOND).id, INSTANT)

    await seen(guard, { ...AT_CLOSE, now: nowAt(at(12, 5)) })
    await seen(guardOn(), AT_CLOSE)
    expect(written()).toEqual([['TRADE', TRADE], ['RESULT', FIRST]])
    expect(alertsOf('R19')).toEqual([]) // his own doing: nothing to tell him

    const { preview } = await app()
    const answer = await preview()
    expect(stillToWrite(answer)).toEqual([])
    expect(removedRows(answer)).toEqual([[SECOND, 'skip', false]])
  })

  it('leaves a destroyed card gone the same way: its ticket outlives its row (0022)', async () => {
    const guard = guardOn()
    await seen(guard, AT_CLOSE)
    const gone = cardOf(SECOND).id
    deleteCard(temp.db, gone, INSTANT)
    deleteCardPermanently(temp.db, temp.mediaRoot, gone)

    await seen(guard, { ...AT_CLOSE, now: nowAt(at(12, 5)) })
    await seen(guardOn(), AT_CLOSE)
    expect(written()).toEqual([['TRADE', TRADE], ['RESULT', FIRST]])

    const { preview } = await app()
    const answer = await preview()
    expect(stillToWrite(answer)).toEqual([])
    expect(removedRows(answer)).toEqual([[SECOND, 'skip', true]])
  })

  /** The `#trade` itself removed: its results are not written onto nothing, and he is not asked for a reason. */
  it('writes no result for a trade he deleted while it was open', async () => {
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    deleteCard(temp.db, cardOf(TRADE).id, INSTANT)
    await seen(guard, AT_CLOSE)
    expect(cards()).toEqual([])
    expect(alertsOf('R17')).toEqual([])
    expect(alertsOf('R19')).toEqual([]) // nor told that its results were not recorded: removing it was his
  })
})

describe('R17 — write the reason', () => {
  it('is silent at the entry and after a partial close, and asks at the last exit, once, on his phone too', async () => {
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    await seen(guard, AT_PARTIAL)
    expect(alertsOf('R17')).toEqual([])

    await seen(guard, AT_CLOSE)
    expect(alertsOf('R17')).toMatchObject([{
      level: 2, subject: `POSITION:${String(POSITION)}`, step: 0, broker_day: DAY, day: DAY, measured: { symbol: 'XAUUSD', local_minute: 11 * 60 + 30 },
    }])
    expect(deliver.mock.calls.flatMap(([input]) => input.fired.map((alert) => alert.rule))).toContain('R17')

    await seen(guard, { ...AT_CLOSE, now: nowAt(at(12, 5)) })
    await seen(guardOn(), AT_CLOSE)
    expect(alertsOf('R17')).toHaveLength(1)
  })

  /** Since session 6 (D-453) the setup is asked for too, so "silent" needs both — and the plan answer is not needed. */
  it('is silent when he wrote the reason and named the setup while the trade was open', async () => {
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    updateCard(temp.db, cardOf(TRADE).id, { body: 'Breakout of the Asian high, retest held.', setup_id: 'SP2L@1.0' }, INSTANT, { by: 'owner' })
    await seen(guard, AT_CLOSE)
    expect(alertsOf('R17')).toEqual([])
    expect(cardOf(TRADE).body).toBe('Breakout of the Asian high, retest held.')
  })

  it('asks for the setup of a trade whose reason is written, and names the plan answer beside it', async () => {
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    updateCard(temp.db, cardOf(TRADE).id, { body: 'Breakout of the Asian high, retest held.' }, INSTANT, { by: 'owner' })
    await seen(guard, AT_CLOSE)
    expect(alertsOf('R17').map((alert) => alert.measured.missing)).toEqual(['setup+adherence'])
  })

  /**
   * **Item 8 of session 6: what he decided is never written over.** Everything of his is set while the trade is open;
   * the partial close and the last exit then run — two looks that write two `#result`s and fill the card's stops.
   */
  it('leaves his setup, checklist, plan answer and mistakes exactly as he set them, through every look', async () => {
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    const his = {
      setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 3: 'NO' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'],
    } as const
    updateCard(temp.db, cardOf(TRADE).id, { ...his, checklist_answers: { ...his.checklist_answers }, mistake_tags: [...his.mistake_tags] }, INSTANT, { by: 'owner' })
    await seen(guard, AT_PARTIAL)
    await seen(guard, AT_CLOSE)
    expect(cardOf(TRADE)).toMatchObject({ ...his, mt5_position_ticket: `POSITION:${String(POSITION)}` })
  })

  it('asks on the look after the one that wrote the card, for a position that came and went unseen', async () => {
    const guard = guardOn()
    await seen(guard, AT_CLOSE)
    expect(alertsOf('R17')).toHaveLength(1)
  })
})

describe('R19 — a deal it could not record', () => {
  /** A fee on the last exit: the journal has no fee column, so the `#result` is refused — and said, never skipped silently. */
  it('says a fee refusal at level 2, naming the position, and leaves the row refused in the day sync’s preview', async () => {
    const withFee: Moment = { ...AT_CLOSE, deals: [OPENED, PARTIAL, { ...CLOSED, fee_minor: -10 }] }
    const guard = guardOn()
    await seen(guard, withFee)
    expect(written()).toEqual([['TRADE', TRADE], ['RESULT', FIRST]])
    expect(alertsOf('R19')).toMatchObject([{
      level: 2, subject: `POSITION:${String(POSITION)}`, step: 0, measured: { symbol: 'XAUUSD', position: POSITION, reason: 'fee-charged', ticket: SECOND },
    }])
    expect(deliver.mock.calls.flatMap(([input]) => input.fired.map((alert) => alert.rule))).toContain('R19')

    await seen(guard, { ...withFee, now: nowAt(at(12, 5)) })
    await seen(guardOn(), withFee)
    expect(alertsOf('R19')).toHaveLength(1)

    const { preview } = await app()
    const answer = await preview()
    expect(answer.proposal?.ok === true && answer.proposal.refused).toMatchObject([{ ticket: SECOND, refusal: { reason: 'fee-charged', fee_minor: -10 } }])
  })
})

/**
 * **A `#plan` never holds the `#trade` back** (5L-B-fix, owner's ruling 2026-10-11: plan first, then the entry, is how he
 * trades — so waiting for the plan switched the recording off exactly when he traded correctly). A ticket links the two;
 * nothing else does, and a plan he typed is left for him to link (`shared/card-kinds/plan-proposal.ts`).
 *
 * Red-proofs, each against this file alone: the ticket's link by a mutation of `planForDeal` (it was already so, and
 * untested); the typed plan and the pending order with no plan by the hold-back itself, as it stood at 38d7112.
 */
describe('a #plan beside the entry', () => {
  const planned = (more: Partial<Card>): Card => createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, {
    day: DAY, occurred_at: '2026-10-06T11:20:00+03:30', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 414_000, stop_price_scaled: 413_000,
    target_price_scaled: null, volume_lots_hundredths: 10, body: 'Buy the retest.', ...more,
  }), { by: 'owner' })
  const tradeCard = (): Card => cardOf(TRADE)
  /** The Buy Limit that became the position: set up at 10:00, filled at 11:00 by the opening deal's own order. */
  const PENDING: DayOrder = {
    ticket: `ORDER:${String(OPENED.order)}`, symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'FILLED', setup_unix: at(10), done_unix: at(11),
    position_id: POSITION, volume_lots_hundredths: 10, price_scale: 100, entry_scaled: 414_000, stop_scaled: 413_000, target_scaled: null,
  }

  it('links the #trade to the #plan holding the entry deal’s order ticket', async () => {
    const plan = planned({ mt5_ticket: PENDING.ticket, plan_source: 'PENDING_ORDER' })
    await seen(guardOn(), AT_ENTRY)
    expect(tradeCard().from_plan_card_id).toBe(plan.id)
    expect(alertsOf('R19')).toEqual([])
  })

  /**
   * **The recording's own link decides between two alternatives** (PLAN-1): the plan whose order filled is one of an
   * either/or pair. Nothing is written to the other plan — it is still an open plan, with a sibling that is now filled,
   * which is all "not taken — the other scenario was filled" is derived from. Red-proof, against this file alone: with
   * the trade recorded from a plan not read as filling it (`listScenarioMembers`), the sibling's state did not move.
   */
  it('leaves the other alternative open beside a sibling the recording has just filled', async () => {
    const group = '5c3e0000-0000-4000-8000-000000000001'
    const taken = planned({ mt5_ticket: PENDING.ticket, plan_source: 'PENDING_ORDER', scenario_group_id: group, scenario_label: 'Buy pullback' })
    const other = planned({ direction: 'SHORT', entry_price_scaled: 416_000, stop_price_scaled: 416_500, scenario_group_id: group, scenario_label: 'Sell high', occurred_at: '2026-10-06T11:21:00+03:30' })
    expect(listScenarioMembers(temp.db, accountId).map((member) => member.state)).toEqual(['open', 'open'])

    await seen(guardOn(), AT_ENTRY)

    expect(tradeCard().from_plan_card_id).toBe(taken.id)
    expect(listScenarioMembers(temp.db, accountId).map((member) => [member.id, member.state])).toEqual([[taken.id, 'filled'], [other.id, 'open']])
    // The other plan is untouched, and still counts as an open plan: its order, if he placed one, may still be working.
    expect(cards().find((card) => card.id === other.id)).toEqual(other)
    expect(listOpenPlans(temp.db, accountId).map((card) => card.id)).toEqual([other.id])
  })

  it('writes the #trade unlinked beside a #plan he typed that looks like it, says no R19, and the badge is ✅', async () => {
    planned({})
    const { badge } = await app()
    await seen(guardOn(), AT_ENTRY)
    expect(tradeCard()).toMatchObject({ from_plan_card_id: null, commission_minor: -70 })
    expect(alertsOf('R19')).toEqual([])
    expect(await badge()).toEqual({ state: 'reconciled', journal_minor: 999_930, mt5_minor: 999_930 })
  })

  /** The whole of rule 2 and rule 3 on one journal: the proposal the page would show, the one write, and what is left. */
  it('offers that one typed #plan on the card, and one link later it is the trade’s plan and nothing is offered', async () => {
    const plan = planned({})
    const { proposals, link, badge } = await app()
    await seen(guardOn(), AT_ENTRY)
    expect(await proposals()).toEqual([{ trade_id: tradeCard().id, plan_id: plan.id, plan_occurred_at: plan.occurred_at }])

    expect((await link(tradeCard().id, plan.id)).status).toBe(201)
    expect(tradeCard().from_plan_card_id).toBe(plan.id)
    expect(await proposals()).toEqual([])
    expect(await badge()).toEqual({ state: 'reconciled', journal_minor: 999_930, mt5_minor: 999_930 })
  })

  it('offers nothing when two #plans he typed fit, or none does', async () => {
    const { proposals } = await app()
    planned({})
    planned({ occurred_at: '2026-10-06T09:00:00+03:30', volume_lots_hundredths: 20 })
    planned({ direction: 'SHORT', stop_price_scaled: 415_000 })
    await seen(guardOn(), AT_ENTRY)
    expect(tradeCard().from_plan_card_id).toBeNull()
    expect(await proposals()).toEqual([])
  })

  it('writes the #trade unlinked when the pending order’s #plan is not in the journal, and writes no #plan itself', async () => {
    const { badge } = await app()
    await seen(guardOn(), { ...AT_ENTRY, orders: [PENDING] })
    expect(written()).toEqual([['TRADE', TRADE]])
    expect(tradeCard().from_plan_card_id).toBeNull()
    expect(alertsOf('R19')).toEqual([])
    expect(await badge()).toEqual({ state: 'reconciled', journal_minor: 999_930, mt5_minor: 999_930 })
  })

  /** The plan arrives afterwards holding the order's ticket — he filled it from MetaTrader, or synced the day it was set up on. */
  it('links that trade by the ticket on the first look after its #plan is in the journal, and says it wrote', async () => {
    const guard = guardOn()
    await seen(guard, { ...AT_ENTRY, orders: [PENDING] })
    expect(tradeCard().from_plan_card_id).toBeNull()

    const plan = planned({ mt5_ticket: PENDING.ticket, plan_source: 'PENDING_ORDER' })
    afterWrite.mockClear()
    await seen(guard, { ...AT_ENTRY, orders: [PENDING], positions: [open(10, { stop_scaled: 413_500 })], now: nowAt(at(11, 5)) })
    expect(tradeCard().from_plan_card_id).toBe(plan.id)
    expect(afterWrite).toHaveBeenCalledTimes(1)
    expect(written().filter(([, ticket]) => ticket === TRADE)).toHaveLength(1)
  })

  /**
   * **The trade takes the setup its plan names, on each way the two are linked** (owner's ruling, 2026-10-13, D-536):
   * written already linked, linked by the ticket on a later look (rule 1), and linked by his one press on the proposal.
   * Red-proofs, each against this file alone: the INSERT path with `createdWithItsPlanSetup` reduced to `createCard`
   * (the first case red); the two fills with `fillBlanks` not calling `inheritPlanSetup` (the second and third red).
   */
  describe('whose plan names a setup', () => {
    const ITS_SETUP = { setup_id: 'SP2L@1.0', checklist_answers: null, plan_adherence: null, mistake_tags: null }

    it('writes the #trade with it when the plan holds the order’s ticket at the entry', async () => {
      planned({ mt5_ticket: PENDING.ticket, plan_source: 'PENDING_ORDER', setup_id: 'SP2L@1.0' })
      await seen(guardOn(), AT_ENTRY)
      expect(tradeCard()).toMatchObject(ITS_SETUP)
    })

    it('gives it to a #trade linked by the ticket on a later look', async () => {
      const guard = guardOn()
      await seen(guard, { ...AT_ENTRY, orders: [PENDING] })
      expect(tradeCard().setup_id).toBeNull()

      const plan = planned({ mt5_ticket: PENDING.ticket, plan_source: 'PENDING_ORDER', setup_id: 'SP2L@1.0' })
      await seen(guard, { ...AT_ENTRY, orders: [PENDING], positions: [open(10, { stop_scaled: 413_500 })], now: nowAt(at(11, 5)) })
      expect(tradeCard()).toMatchObject({ ...ITS_SETUP, from_plan_card_id: plan.id })
    })

    it('gives it to a #trade he links with the proposal’s one press', async () => {
      const plan = planned({ setup_id: 'SP2L@1.0' })
      const { link } = await app()
      await seen(guardOn(), AT_ENTRY)
      expect(tradeCard().setup_id).toBeNull()
      expect((await link(tradeCard().id, plan.id)).status).toBe(201)
      expect(tradeCard()).toMatchObject({ ...ITS_SETUP, from_plan_card_id: plan.id })
    })
  })

  it('writes the results of such a trade as it writes any other', async () => {
    planned({})
    await seen(guardOn(), { ...AT_CLOSE, orders: [PENDING] })
    expect(written().filter(([, ticket]) => ticket !== null)).toEqual([['TRADE', TRADE], ['RESULT', FIRST], ['RESULT', SECOND]])
    expect(alertsOf('R19')).toEqual([])
  })

  /**
   * **A plan the executor sent** (UX-9 4a, 4b; D-708, D-1012, D-1013): the plan holds no ticket of its own — the ledger
   * lends it its order's. The trade is recorded from it whether the ledger learned the order before the fill was read
   * or after it, and a plan sent again links the fill of its newest order. Its other orders are the executor's: never a
   * #plan of their own, never a closure of the plan (M3, his ruling with the plan).
   */
  describe('sent by the executor', () => {
    const EARLIER: DayOrder = { ...PENDING, ticket: 'ORDER:700000001', state: 'EXPIRED', setup_unix: at(9), done_unix: at(10), position_id: null }
    const sent = (planId: string, id: string, more: Partial<ExecutorOrder> = {}): ExecutorOrder => insertExecutorOrder(temp.db, {
      id, account_id: accountId, plan_card_id: planId, login: LOGIN, status: 'SENT', refusal: null, retcode: null, risk_minor: 1_000,
      expires_broker: '2026-10-06T11:30:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null,
      cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null,
      last_ack_n: 0, created_at: '2026-10-06T06:30:00.000Z', updated_at: '2026-10-06T06:30:00.000Z', ...more,
    })
    const answered = (id: string, status: 'PLACED' | 'FILLED', ticket: string): void => {
      temp.db.prepare('UPDATE executor_orders SET status = ?, order_ticket = ?, last_ack_n = last_ack_n + 1 WHERE id = ?').run(status, ticket, id)
    }
    // A pending order's row is a #plan row: its ticket is the order's own (`ORDER:<n>`), a deal's is `DEAL:<n>`.
    const planRows = (answer: DaySyncAnswer): string[] =>
      answer.proposal?.ok === true ? answer.proposal.rows.map((row) => row.ticket).filter((ticket) => ticket.startsWith('ORDER:')) : ['no proposal']
    const closuresOf = (answer: DaySyncAnswer): string[] => (answer.proposal?.ok === true ? answer.proposal.closures.map((row) => row.ticket) : ['no proposal'])

    it('links the fill when the order was placed before the fill was read', async () => {
      const plan = planned({ setup_id: 'SP2L@1.0' })
      answered(sent(plan.id, 'k3f9x2ab').id, 'PLACED', PENDING.ticket)
      await seen(guardOn(), { ...AT_ENTRY, orders: [PENDING] })
      expect(tradeCard()).toMatchObject({ from_plan_card_id: plan.id, setup_id: 'SP2L@1.0' })
    })

    it('links the fill on the next look when the ledger learns the order only after the #trade was written (gap a)', async () => {
      const plan = planned({ setup_id: 'SP2L@1.0' })
      const order = sent(plan.id, 'k3f9x2ab')
      const guard = guardOn()
      await seen(guard, { ...AT_ENTRY, orders: [PENDING] })
      expect(tradeCard().from_plan_card_id).toBeNull()

      answered(order.id, 'PLACED', PENDING.ticket)
      await seen(guard, { ...AT_ENTRY, orders: [PENDING], now: nowAt(at(11, 2)) }) // nothing in MetaTrader moved
      expect(tradeCard()).toMatchObject({ from_plan_card_id: plan.id, setup_id: 'SP2L@1.0' })
    })

    it('links the fill of a plan sent again to that plan, and offers its earlier order as nothing (gap b)', async () => {
      const plan = planned({})
      answered(sent(plan.id, 'a0000001', { status: 'SENT' }).id, 'PLACED', EARLIER.ticket)
      temp.db.prepare("UPDATE executor_orders SET status = 'EXPIRED', last_ack_n = 2 WHERE id = 'a0000001'").run()
      answered(sent(plan.id, 'b0000002', { created_at: '2026-10-06T07:05:00.000Z', updated_at: '2026-10-06T07:05:00.000Z' }).id, 'PLACED', PENDING.ticket)
      const { preview } = await app()
      await seen(guardOn(), { ...AT_ENTRY, orders: [EARLIER, PENDING] })
      expect(tradeCard().from_plan_card_id).toBe(plan.id)
      const answer = await preview()
      expect(planRows(answer)).toEqual([])
      expect(closuresOf(answer)).toEqual([])
    })

    /** Two halves, two orders, two positions a second apart: each #trade finds the one plan by its own order (D-1240). */
    const HALF1 = deal(700_000_011, 'IN', at(11), { position_id: 700_000_011, commission_minor: -35 })
    const HALF2 = deal(700_000_012, 'IN', at(11) + 1, { position_id: 700_000_012, commission_minor: -35 })
    const halfOpen = (number: number, more: Partial<LivePosition> = {}) => open(5, { ticket: `POSITION:${String(number)}`, opened_broker_time_unix: at(11) + (number % 10) - 1, ...more })
    const orderOf = (number: number, id: string): DayOrder => ({ ...PENDING, ticket: `ORDER:${String(number)}`, position_id: number, volume_lots_hundredths: 5, comment: `H#${id}`, magic: 26_102_201 })
    const BOTH_IN: Moment = { deals: [HALF1, HALF2], positions: [halfOpen(700_000_011), halfOpen(700_000_012)], now: nowAt(at(11, 1)), orders: [orderOf(700_000_011, 'a0000001'), orderOf(700_000_012, 'a0000002')] }
    const pairSent = (planId: string): void => {
      sent(planId, 'a0000001', { part: 1 })
      sent(planId, 'a0000002', { part: 2, part_of: 'a0000001' })
    }

    it('links both fills of a two-target send to its plan — so neither was opened by hand in a pause, and both are heard', async () => {
      const plan = planned({ volume_lots_hundredths: 10 })
      pairSent(plan.id)
      answered('a0000001', 'PLACED', 'ORDER:700000011')
      answered('a0000002', 'PLACED', 'ORDER:700000012')
      const { preview } = await app()
      await seen(guardOn(), BOTH_IN)
      const trades = [cardOf(HALF1.ticket), cardOf(HALF2.ticket)]
      expect(trades.map((trade) => trade.from_plan_card_id)).toEqual([plan.id, plan.id])
      const pause = { account_id: accountId, paused_at: '2026-10-06T07:00:00.000Z', ends_at: '2026-10-06T09:00:00.000Z', ended_at: null }
      expect(trades.map((trade) => openedDuringPause(trade, [pause])), 'the plan’s order, not his hand').toEqual([false, false])
      expect(trades.map((trade) => openedDuringPause({ ...trade, from_plan_card_id: null }, [pause])), 'the pause covers both').toEqual([true, true])
      expect(listFreshPlanTrades(temp.db, 0).map((trade) => trade.mt5_ticket)).toEqual([HALF1.ticket, HALF2.ticket])
      expect(planRows(await preview())).toEqual([])
    })

    it('links half 2 filled on a later look, its plan no longer open', async () => {
      const plan = planned({ volume_lots_hundredths: 10 })
      pairSent(plan.id)
      answered('a0000001', 'PLACED', 'ORDER:700000011')
      answered('a0000002', 'PLACED', 'ORDER:700000012')
      const waiting: DayOrder = { ...orderOf(700_000_012, 'a0000002'), state: 'PLACED', done_unix: null, position_id: null }
      const guard = guardOn()
      await seen(guard, { ...BOTH_IN, deals: [HALF1], positions: [halfOpen(700_000_011)], orders: [orderOf(700_000_011, 'a0000001'), waiting] })
      expect(listOpenPlans(temp.db, accountId)).toEqual([])
      await seen(guard, { ...BOTH_IN, now: nowAt(at(11, 5)) })
      expect([cardOf(HALF1.ticket), cardOf(HALF2.ticket)].map((trade) => trade.from_plan_card_id)).toEqual([plan.id, plan.id])
    })

    /**
     * **One leg, from the first look on** (D-1241): both cards at leg 1, both rows at leg 1 with the pair's allowance on the first, and
     * both cards the plan's setup. The second case is the race: both filled before the journal read either answer, so the
     * pair is known by the marks the EA wrote on the orders.
     */
    it.each([['answered', true], ['not answered yet', false]] as const)('writes both halves as one leg of one pyramid — %s', async (_, read) => {
      saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, budget_bp: 200 }, INSTANT)
      const plan = planned({ volume_lots_hundredths: 10, setup_id: 'SP2L@1.0' })
      pairSent(plan.id)
      const guard = guardOn()
      if (read) {
        answered('a0000001', 'PLACED', 'ORDER:700000011')
        answered('a0000002', 'PLACED', 'ORDER:700000012')
      }
      await seen(guard, BOTH_IN)
      if (!read) {
        answered('a0000001', 'PLACED', 'ORDER:700000011')
        answered('a0000002', 'PLACED', 'ORDER:700000012')
        await seen(guard, { ...BOTH_IN, now: nowAt(at(11, 2)) })
      }
      const leg1 = { pyramid_id: HALF1.ticket, leg_index: 1, from_plan_card_id: plan.id, setup_id: 'SP2L@1.0' }
      expect([cardOf(HALF1.ticket), cardOf(HALF2.ticket)]).toEqual([expect.objectContaining(leg1), expect.objectContaining(leg1)])
      const rows = temp.db.prepare('SELECT position_id, pyramid_id, leg_index, allowed_risk_minor IS NULL AS no_allowance, risk_minor FROM pyramid_legs ORDER BY position_id').all()
      expect(rows).toEqual([
        { position_id: 700_000_011, pyramid_id: HALF1.ticket, leg_index: 1, no_allowance: 0, risk_minor: 10_000 },
        { position_id: 700_000_012, pyramid_id: HALF1.ticket, leg_index: 1, no_allowance: 1, risk_minor: 5_000 },
      ])
      expect([...alertsOf('R10'), ...alertsOf('R12')]).toEqual([])
    })

    /** A preview while the EA's answers are unread: 5 lots are not the plan's 10, so each half looked like a plan of his own. */
    it('never offers a half’s order as a #plan, though the ledger does not know its number yet', async () => {
      const plan = planned({ volume_lots_hundredths: 10 })
      pairSent(plan.id)
      const { preview } = await app()
      const waiting = [orderOf(700_000_011, 'a0000001'), orderOf(700_000_012, 'a0000002')].map((order): DayOrder => ({ ...order, state: 'PLACED', done_unix: null, position_id: null }))
      moment = { deals: [], positions: [], now: nowAt(at(10, 30)), orders: waiting }
      expect(planRows(await preview())).toEqual([])
      moment = { ...moment, orders: waiting.map((order) => ({ ...order, comment: 'by hand' })) }
      expect(planRows(await preview()), 'an order of his own is still offered').toEqual(['ORDER:700000011', 'ORDER:700000012'])
    })

    /**
     * Half 2 filled a look later, half 1 out at its target, the broker's day turned, then an add: judged by half 1's row, though
     * its position is closed and its day is over (data-integrity-reviewer's S1).
     */
    it('an add on the next broker day to the half still open is leg 2, with the allowance the pair’s row gives it', async () => {
      saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, budget_bp: 200 }, INSTANT)
      const plan = planned({ volume_lots_hundredths: 10 })
      pairSent(plan.id)
      answered('a0000001', 'PLACED', 'ORDER:700000011')
      answered('a0000002', 'PLACED', 'ORDER:700000012')
      const guard = guardOn()
      await seen(guard, { ...BOTH_IN, deals: [HALF1], positions: [halfOpen(700_000_011)] })
      await seen(guard, { ...BOTH_IN, now: nowAt(at(11, 2)) })
      const out = deal(700_000_013, 'OUT', at(12), { position_id: 700_000_011, profit_minor: 5_000, commission_minor: -35 })
      const add = deal(700_000_014, 'IN', at(26), { position_id: 700_000_014, commission_minor: -35 })
      await seen(guard, { deals: [HALF1, HALF2, out, add], positions: [halfOpen(700_000_012), halfOpen(700_000_014, { opened_broker_time_unix: at(26) })], now: nowAt(at(26, 1)), orders: BOTH_IN.orders ?? [] })
      const rows = temp.db.prepare('SELECT position_id, leg_index, allowed_risk_minor IS NULL AS no_allowance FROM pyramid_legs ORDER BY position_id').all()
      expect(rows).toEqual([
        { position_id: 700_000_011, leg_index: 1, no_allowance: 0 }, { position_id: 700_000_012, leg_index: 1, no_allowance: 1 }, { position_id: 700_000_014, leg_index: 2, no_allowance: 0 },
      ])
    })

    it('offers no closure of the plan when its only order expired unfilled — the plan stays open to be sent again (M3)', async () => {
      const plan = planned({})
      answered(sent(plan.id, 'a0000001').id, 'PLACED', EARLIER.ticket)
      temp.db.prepare("UPDATE executor_orders SET status = 'EXPIRED', last_ack_n = 2 WHERE id = 'a0000001'").run()
      const { preview } = await app()
      moment = { deals: [], positions: [], now: nowAt(at(10, 30)), orders: [EARLIER] }
      const answer = await preview()
      expect(planRows(answer)).toEqual([])
      expect(closuresOf(answer)).toEqual([])
      expect(listOpenPlans(temp.db, accountId).map((card) => card.id)).toEqual([plan.id])
    })
  })
})

/**
 * **A look that throws** (`data-integrity-reviewer`, 5L-B, M2 — D-428 said no input was found that makes one throw).
 * The fault is injected where a real one would come from: a trigger on this test's own database refuses every insert
 * into `cards`, so the sync's one transaction aborts. No seam in the code under test.
 */
describe('a look that throws', () => {
  const refuseInserts = (): void => { temp.db.exec("CREATE TRIGGER injected_fault BEFORE INSERT ON cards BEGIN SELECT RAISE(ABORT, 'injected fault'); END") }

  it('is reported by the tick, said once as R19, and the guard goes on judging', async () => {
    refuseInserts()
    const reports: unknown[] = []
    const guard = guardOn((cause) => void reports.push(cause))

    await seen(guard, AT_ENTRY)
    expect(reports).toHaveLength(1)
    expect(String(reports[0])).toContain('injected fault')
    expect(cards()).toEqual([])
    expect(alertsOf('R19')).toMatchObject([{ level: 2, subject: '', step: 0, broker_day: DAY, measured: { reason: 'recording-failed' } }])
    expect(deliver.mock.calls.flatMap(([input]) => input.fired.map((alert) => alert.rule))).toContain('R19')
    // The rest of the tick ran: the day's budget line was judged and stored, and the guard is watching.
    expect(alertsOf('R15')).toHaveLength(1)
    expect(guard.status()).toMatchObject({ state: 'watching', recorded_at: null })

    // Nothing changed in MetaTrader: no second look, no second report, no second alert.
    await seen(guard, { ...AT_ENTRY, now: nowAt(at(11, 2)) })
    expect(reports).toHaveLength(1)
    expect(alertsOf('R19')).toHaveLength(1)

    // MetaTrader moved: it looks again, fails again, and the alert's own key still holds it to one.
    await seen(guard, AT_PARTIAL)
    expect(reports).toHaveLength(2)
    expect(alertsOf('R19')).toHaveLength(1)
  })

  it('writes what it missed on the first look after the fault is gone', async () => {
    refuseInserts()
    const guard = guardOn(() => undefined)
    await seen(guard, AT_ENTRY)
    expect(cards()).toEqual([])

    temp.db.exec('DROP TRIGGER injected_fault')
    await seen(guard, AT_PARTIAL)
    expect(written()).toEqual([['TRADE', TRADE], ['RESULT', FIRST]])
  })
})

describe('what a write sets off', () => {
  it('takes the day’s backup hook on a look that wrote, and not on one that did not', async () => {
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    expect(afterWrite).toHaveBeenCalledTimes(1)
    await seen(guard, { ...AT_ENTRY, now: nowAt(at(11, 2)) })
    expect(afterWrite).toHaveBeenCalledTimes(1)
    await seen(guard, AT_PARTIAL)
    expect(afterWrite).toHaveBeenCalledTimes(2)
  })

  it('says on its status when it last wrote, so the open day view re-reads its cards and the badge', async () => {
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    expect(guard.status()).toMatchObject({ state: 'watching', recorded_at: '2026-10-06T11:31:00+03:30' })
    await seen(guard, { ...AT_ENTRY, now: nowAt(at(11, 2)) })
    expect(guard.status()).toMatchObject({ recorded_at: '2026-10-06T11:31:00+03:30' })
    await seen(guard, AT_CLOSE)
    expect(guard.status()).toMatchObject({ recorded_at: '2026-10-06T12:31:00+03:30' })
  })

  it('counts each look that wrote, so a second write at the SAME instant still moves the day view (D-1176)', async () => {
    // Under the simulator the guard's clock is the played one: a replay that stands still writes the #result and then
    // a manual Buy's #trade at one instant. The instant cannot say "again"; the count can.
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    expect(guard.status()).toMatchObject({ recorded_at: '2026-10-06T11:31:00+03:30', writes: 1 })
    await seen(guard, AT_ENTRY)
    expect(guard.status(), 'nothing new: no write, no count').toMatchObject({ writes: 1 })
    // A look that RUNS and writes nothing — the stop moved in MetaTrader, so the look's key changed — counts nothing
    // either: a count that moved on every look would turn the 5 s status read into a 5 s re-read of the day (D-623).
    await seen(guard, { ...AT_ENTRY, positions: [open(10, { stop_scaled: 413_500 })] })
    expect(written()).toEqual([['TRADE', TRADE]])
    expect(guard.status(), 'a look with nothing to write').toMatchObject({ writes: 1 })
    await seen(guard, { ...AT_PARTIAL, now: AT_ENTRY.now })
    expect(written()).toEqual([['TRADE', TRADE], ['RESULT', FIRST]])
    expect(guard.status(), 'a second write, the clock where it was').toMatchObject({ recorded_at: '2026-10-06T11:31:00+03:30', writes: 2 })
  })
})

describe('R18 — the day that ended', () => {
  /** Net +25.00 − 10.00 − 0.70 − 0.35 − 0.35 = +13.60; one R17 and one R15 fired that day; the one trade has no reason. */
  it('is one line on the first look after the broker’s midnight: the net result, the alerts, the trades without a reason', async () => {
    const guard = guardOn()
    await seen(guard, AT_CLOSE)
    expect(alertsOf('R18')).toEqual([])
    const fired = listAllAlerts(temp.db).length

    await seen(guard, { ...AT_CLOSE, now: nowAt(at(24, 5)) })
    expect(alertsOf('R18')).toMatchObject([{
      level: 1, subject: '', step: 0, broker_day: DAY, day: DAY, broker_time: '2026-10-06T23:59:59',
      measured: { net_minor: 1_360, alerts: fired, trades: 1, without_reason: 1 },
    }])
    expect(deliver.mock.calls.flatMap(([input]) => input.fired.map((alert) => alert.rule))).not.toContain('R18')

    await seen(guard, { ...AT_CLOSE, now: nowAt(at(24, 10)) })
    await seen(guardOn(), { ...AT_CLOSE, now: nowAt(at(24, 15)) })
    expect(alertsOf('R18')).toHaveLength(1)
  })

  /**
   * A voided alert is counted nowhere (0072, D-1008) — the day's line included, when it is written after the void. The
   * raw rows still decide whether the line exists, so a voided line is never written again. Red-proof, against this file
   * alone: `recording.ts` counting the raw rows — the line said one alert more.
   */
  it('does not count an alert voided before the day was summed up', async () => {
    const guard = guardOn()
    await seen(guard, AT_CLOSE)
    const [first] = listAllAlerts(temp.db)
    if (first === undefined) throw new Error('the day fired nothing to void')
    temp.db.prepare("INSERT INTO alert_voids (alert_id, decision, reason, evidence, voided_at) VALUES (?, 'D-1008', 'a test', '{}', ?)").run(first.id, INSTANT)
    const fired = listAllAlerts(temp.db).length

    await seen(guard, { ...AT_CLOSE, now: nowAt(at(24, 5)) })
    expect(alertsOf('R18')).toMatchObject([{ measured: { alerts: fired - 1 } }])
  })

  it('counts a trade whose reason he wrote as written, and says nothing of a day with no deal', async () => {
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    updateCard(temp.db, cardOf(TRADE).id, { body: 'A reason.' }, INSTANT, { by: 'owner' })
    await seen(guard, AT_CLOSE)
    await seen(guard, { ...AT_CLOSE, now: nowAt(at(24, 5)) })
    expect(alertsOf('R18')).toMatchObject([{ measured: { trades: 1, without_reason: 0 } }])

    await seen(guard, { ...AT_CLOSE, now: nowAt(at(48, 5)) }) // the day after: nothing traded — R15 alone fired, and that is no day to sum up
    expect(alertsOf('R18')).toHaveLength(1)
  })
})
