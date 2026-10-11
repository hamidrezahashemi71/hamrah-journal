import { createServer, type Server } from 'node:http'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Reconciliation } from '../../shared/reconcile/reconcile.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Deal, DealsSnapshot } from '../../shared/schemas/deal.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import type { LivePosition, LiveSnapshot } from '../../shared/schemas/live.ts'
import { createApp } from '../http/app.ts'
import type { DaySyncAnswer } from '../http/day-sync.ts'
import { mountTerminal } from '../http/terminal.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAlerts } from '../repository/alert-events.ts'
import { listCardsByDay, updateCard } from '../repository/cards.ts'
import { deleteCard, deleteCardPermanently } from '../repository/deleted-cards.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import type { Deliver } from './deliver.ts'
import { createGuard, type Guard } from './tick.ts'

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
 * Red-proofs, each run against this file alone (nine): the `#trade` held back until the first exit; a result per
 * position instead of per exit deal; a deal of an earlier broker day written; a row the proposal left unticked written
 * anyway — the deleted card came back; the destroyed ticket not read — the destroyed card came back; R17 fired while the position was still open; R17 fired over a reason already
 * written; the fee refusal not said; the switch ignored — each turned a case below red.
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

const historyOf = (): DealsSnapshot => ({
  ...DEALS, account: { ...DEALS.account, number: LOGIN, balance_minor: balanceOf(moment.deals) },
  deals: [...moment.deals], opening_orders: [], orders: [], orders_refused: [], balance_deals: [], balance_deal_times: [],
})
const liveOf = (): LiveSnapshot => {
  const balance_minor = balanceOf(moment.deals)
  return { account: { number: LOGIN, currency: 'USD', balance_minor, equity_minor: balance_minor }, positions: [...moment.positions] }
}

const guardOn = (): Guard => createGuard({
  db: temp.db, live: { readLive: () => Promise.resolve({ state: 'present', snapshot: liveOf() }) },
  terminal: { readHistory: () => Promise.resolve({ state: 'present', snapshot: historyOf() }) },
  stops: { readRecorderFiles: () => Promise.resolve(recorderFiles) }, now: () => moment.now, newId: () => crypto.randomUUID(), deliver, afterWrite,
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

  /** The journal was started after the position had come and gone: one look writes all three, the trade before its results. */
  it('writes a position that opened and closed before it looked, whole', async () => {
    await seen(guardOn(), AT_CLOSE)
    expect(written()).toEqual([['TRADE', TRADE], ['RESULT', FIRST], ['RESULT', SECOND]])
    expect(cardOf(SECOND).settles_card_id).toBe(cardOf(TRADE).id)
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

  it('is silent when he wrote the reason while the trade was open', async () => {
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    updateCard(temp.db, cardOf(TRADE).id, { body: 'Breakout of the Asian high, retest held.' }, INSTANT)
    await seen(guard, AT_CLOSE)
    expect(alertsOf('R17')).toEqual([])
    expect(cardOf(TRADE).body).toBe('Breakout of the Asian high, retest held.')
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

  it('counts a trade whose reason he wrote as written, and says nothing of a day with no deal', async () => {
    const guard = guardOn()
    await seen(guard, AT_ENTRY)
    updateCard(temp.db, cardOf(TRADE).id, { body: 'A reason.' }, INSTANT)
    await seen(guard, AT_CLOSE)
    await seen(guard, { ...AT_CLOSE, now: nowAt(at(24, 5)) })
    expect(alertsOf('R18')).toMatchObject([{ measured: { trades: 1, without_reason: 0 } }])

    await seen(guard, { ...AT_CLOSE, now: nowAt(at(48, 5)) }) // the day after: nothing traded — R15 alone fired, and that is no day to sum up
    expect(alertsOf('R18')).toHaveLength(1)
  })
})
