import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { CALENDAR_HEADER_V1 as CALENDAR_HEADER } from '../../shared/news/calendar.ts'
import type { BrokerQuote } from '../../shared/quote.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import type { DealsReading } from '../../shared/schemas/deal.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import type { LiveReading } from '../../shared/schemas/live.ts'
import type { PriceAlert } from '../../shared/schemas/price-alert.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAlerts } from '../repository/alert-events.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { ignoreNews } from '../repository/news-ignores.ts'
import { riskFacts } from '../domain/day-review/risk.ts'
import { createPriceAlert, deletePriceAlert, expirePriceAlert, getPriceAlert, rearmPriceAlert } from '../repository/price-alerts.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { QuoteReading, QuoteSource } from '../terminal/quote-source.ts'
import type { Deliver } from './deliver.ts'
import { createCalendarSource } from './calendar-source.ts'
import { createNewsPass } from './news.ts'
import { createPricePass } from './prices.ts'
import { createGuard, type Guard } from './tick.ts'
import { NO_DAY_GATE, NO_ENDS } from './judged-day.ts'

/**
 * **5L-D through the live guard's tick, end to end against a real database**: the recorder's calendar as R22/R23 and
 * his price alerts as R24. The connector is faked — its `/live`, its deals and its `/quote` — and the calendar file is
 * a string; everything between them and `alert_events` / `price_alerts` is real.
 *
 * Broker +03:00 (measured by the first tick's own deals read, from `DEALS`' real samples); Tehran +03:30. Now is broker
 * 14:00 on 2026-10-06. No position is open, so the rest of the guard says nothing a case here has to step around.
 */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

const LOGIN = 53_196_379
const MIDNIGHT = 1_791_244_800 // the broker's 2026-10-06 00:00, on its own clock
const BROKER_NOW = MIDNIGHT + 14 * 3_600
const NOW = new Date((BROKER_NOW - 3 * 3_600) * 1000)
const MINUTE = 60

const BALANCE = DEALS.account.balance_minor
const live: LiveReading = { state: 'present', snapshot: { account: { number: LOGIN, currency: 'USD', balance_minor: BALANCE, equity_minor: BALANCE }, positions: [] } }
const history: DealsReading = { state: 'present', snapshot: { ...DEALS, deals: [], deals_refused: [], opening_orders: [], orders: [], orders_refused: [], balance_deals: [], balance_deal_times: [] } }

let temp: TempDb
let accountId: string
let now: Date
let calendar: string | null
let quote: Partial<BrokerQuote> | null
const deliver = vi.fn<Deliver>(() => 'answering')
const readQuote = vi.fn((symbol: string): Promise<QuoteReading> => Promise.resolve(quote === null
  ? { state: 'absent', reason: 'terminal' }
  : { state: 'present', quote: { symbol, price_scale: 100, bid_scaled: 1, ask_scaled: 1, quote_time: Math.floor(now.getTime() / 1000) + 3 * 3_600, account_login: LOGIN, server: 'FeneFX-Server', ...quote } }))
const quotes: QuoteSource = { readQuote }

function guardOn(): Guard {
  const news = createNewsPass({ db: temp.db, calendar: createCalendarSource({ files: { read: (name) => (name === `calendar-${String(LOGIN)}.csv` ? calendar : null) } }) })
  const prices = createPricePass({ db: temp.db, quotes })
  return createGuard({ endsOf: NO_ENDS, dayGateOf: NO_DAY_GATE,
    db: temp.db, live: { readLive: () => Promise.resolve(live) }, terminal: { readHistory: () => Promise.resolve(history) },
    stops: { readRecorderFiles: () => Promise.resolve([]) }, now: () => now, newId: () => testId('alert'), deliver, news, prices,
  })
}

const calendarOf = (...events: string[]): string => [`${CALENDAR_HEADER},${String(BROKER_NOW - 600)}`, ...events, `#end,${String(events.length)}`].join('\r\n')
const event = (valueId: string, atBroker: number, currency = 'USD'): string => `v1,${valueId},840030016,${String(atBroker)},${currency},nonfarm-payrolls,Nonfarm Payrolls,end`

const fired = (...rules: string[]): Omit<AlertEvent, 'id' | 'account_id' | 'day' | 'occurred_at'>[] =>
  listAllAlerts(temp.db)
    .filter((alert) => rules.includes(alert.rule))
    .map(({ rule, level, subject, step, broker_day, broker_time, measured }) => ({ rule, level, subject, step, broker_day, broker_time, measured }))
    .sort((a, b) => `${a.rule}/${String(a.step)}`.localeCompare(`${b.rule}/${String(b.step)}`))

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, auto_record: 0 }, INSTANT)
  now = NOW
  calendar = null
  quote = null
  deliver.mockClear()
  readQuote.mockClear()
})
afterEach(() => { temp.cleanup() })

describe('R22 and R23 from the recorder’s calendar (5L-D)', () => {
  it('warns at fifteen minutes and again at five, opens the window once, and hands both warnings on to be delivered', async () => {
    calendar = calendarOf(event('1001', BROKER_NOW + 15 * MINUTE), event('1002', BROKER_NOW + 15 * MINUTE, 'JPY'))
    const guard = guardOn()
    await guard.tick()
    now = new Date(NOW.getTime() + 10 * MINUTE * 1000)
    await guard.tick()
    await guard.tick()

    const measured = { currency: 'USD', event: 'Nonfarm Payrolls', at_broker_unix: BROKER_NOW + 15 * MINUTE }
    expect(fired('R22', 'R23')).toEqual([
      { rule: 'R22', level: 2, subject: 'NEWS:1001', step: 15, broker_day: '2026-10-06', broker_time: '2026-10-06T14:00:00', measured },
      { rule: 'R22', level: 2, subject: 'NEWS:1001', step: 5, broker_day: '2026-10-06', broker_time: '2026-10-06T14:10:00', measured },
      { rule: 'R23', level: 1, subject: 'NEWS:1001', step: 0, broker_day: '2026-10-06', broker_time: '2026-10-06T14:00:00', measured },
    ].sort((a, b) => `${a.rule}/${String(a.step)}`.localeCompare(`${b.rule}/${String(b.step)}`)))
    // The day's start line (R15) is the guard's own, and is handed on beside them on the first tick.
    const news = (rule: string): boolean => rule === 'R22' || rule === 'R23'
    expect(deliver.mock.calls.map(([input]) => input.fired.filter((alert) => news(alert.rule)).map((alert) => `${alert.rule}/${String(alert.step)}`).sort())).toEqual([['R22/15', 'R23/0'], ['R22/5'], []])
    expect(guard.status()).toMatchObject({ state: 'watching', calendar: 'fresh' })
  })

  it('says nothing about a release he marked «نادیده»', async () => {
    calendar = calendarOf(event('1001', BROKER_NOW + 15 * MINUTE))
    ignoreNews(temp.db, { account_id: accountId, value_id: '1001', broker_day: '2026-10-06', created_at: INSTANT })
    await guardOn().tick()
    expect(fired('R22', 'R23')).toEqual([])
  })

  it('keeps the last whole calendar while the EA is rewriting the file, and says when there is none', async () => {
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toMatchObject({ calendar: 'none' })

    calendar = calendarOf(event('1001', BROKER_NOW + 15 * MINUTE))
    await guard.tick()
    calendar = `${CALENDAR_HEADER},${String(BROKER_NOW)}\r\nv1,1001` // caught mid-write
    now = new Date(NOW.getTime() + 10 * MINUTE * 1000)
    await guard.tick()
    expect(fired('R22').map((alert) => alert.step)).toEqual([15, 5])
  })

  it('says the calendar is stale when the EA has not rewritten it for two hours, and still judges it', async () => {
    calendar = [`${CALENDAR_HEADER},${String(BROKER_NOW - 3 * 3_600)}`, event('1001', BROKER_NOW + 15 * MINUTE), '#end,1'].join('\r\n')
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toMatchObject({ calendar: 'stale' })
    expect(fired('R22')).toHaveLength(1)
  })
})

describe('R24 — his price alerts against MetaTrader’s quote (5L-D part B)', () => {
  const LEVEL = 415_000 // 4150.00
  const armed = (over: Partial<PriceAlert> = {}): PriceAlert => {
    const alert: PriceAlert = {
      id: testId('price'), account_id: accountId, symbol: 'XAUUSD', price_scaled: LEVEL, price_scale: 100, direction: 'up', approach: 'from_below',
      note: '', card_id: null, multi_day: 0, state: 'armed', armed_count: 1, armed_broker_day: '2026-10-06', fired_at: null, fired_quote_scaled: null,
      created_at: INSTANT, ...over,
    }
    createPriceAlert(temp.db, alert)
    return alert
  }

  it('fires once when the Ask reaches the level from below — marked «فعال شد» with the price — and never again', async () => {
    const alert = armed({ note: 'سقف دیروز' })
    const guard = guardOn()
    quote = { bid_scaled: LEVEL - 30, ask_scaled: LEVEL - 1 }
    await guard.tick()
    expect(fired('R24')).toEqual([])

    quote = { bid_scaled: LEVEL - 29, ask_scaled: LEVEL }
    await guard.tick()
    await guard.tick()
    expect(fired('R24')).toEqual([{
      rule: 'R24', level: 2, subject: `PRICE:${alert.id}`, step: 1, broker_day: '2026-10-06', broker_time: '2026-10-06T14:00:00',
      measured: { symbol: 'XAUUSD', price_scale: 100, level_scaled: LEVEL, quote_scaled: LEVEL, side: 'ask', direction: 'up', note: 'سقف دیروز' },
    }])
    expect(getPriceAlert(temp.db, alert.id)).toMatchObject({ state: 'fired', fired_quote_scaled: LEVEL, fired_at: '2026-10-06T14:30:00+03:30' })
    // A fired alert is no longer armed: the quote is not even asked for.
    expect(readQuote).toHaveBeenCalledTimes(2)
  })

  it('fires when the Bid crosses the level from above, and an either alert learns its side first', async () => {
    const down = armed({ direction: 'down', approach: 'from_above' })
    const either = armed({ direction: 'either', approach: null, price_scaled: LEVEL + 100 })
    const guard = guardOn()
    quote = { bid_scaled: LEVEL + 10, ask_scaled: LEVEL + 40 }
    await guard.tick()
    expect(getPriceAlert(temp.db, either.id)?.approach).toBe('from_below')

    quote = { bid_scaled: LEVEL - 5, ask_scaled: LEVEL + 100 }
    await guard.tick()
    const bySubject = (rows: (string | number | undefined)[][]) => [...rows].sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    expect(bySubject(fired('R24').map((alert) => [alert.subject, alert.measured.side, alert.measured.quote_scaled]))).toEqual(bySubject([
      [`PRICE:${down.id}`, 'bid', LEVEL - 5],
      [`PRICE:${either.id}`, 'ask', LEVEL + 100],
    ]))
  })

  it('fires once more after he re-arms it, as the next step', async () => {
    const alert = armed()
    const guard = guardOn()
    quote = { bid_scaled: LEVEL - 10, ask_scaled: LEVEL + 10 }
    await guard.tick()
    rearmPriceAlert(temp.db, alert.id, '2026-10-06', null)
    await guard.tick()
    await guard.tick()
    expect(fired('R24').map((one) => one.step)).toEqual([1, 2])
  })

  /** `data-integrity-reviewer` (M2): a firing is stored only for a row that really moved to «فعال شد». */
  it('fires nothing for an alert he deleted while the quotes were being read', async () => {
    const alert = armed()
    quote = { bid_scaled: LEVEL - 10, ask_scaled: LEVEL + 10 }
    readQuote.mockImplementationOnce((symbol) => {
      deletePriceAlert(temp.db, accountId, alert.id)
      return Promise.resolve({ state: 'present', quote: { symbol, price_scale: 100, bid_scaled: LEVEL - 10, ask_scaled: LEVEL + 10, quote_time: BROKER_NOW, account_login: LOGIN, server: 'FeneFX-Server' } })
    })
    await guardOn().tick()
    expect(fired('R24')).toEqual([])
    expect(deliver.mock.calls.flatMap(([input]) => input.fired.map((one) => one.rule))).not.toContain('R24')
  })

  /** FIELD-1A item 3 (D-575): «منقضی کردن» — judged no more, and not in the day review's risk block. */
  it('fires nothing for an alert he expired, even with the price at its level, and the review counts none', async () => {
    const alert = armed()
    expect(expirePriceAlert(temp.db, accountId, alert.id)).toBe(1)
    quote = { bid_scaled: LEVEL - 10, ask_scaled: LEVEL + 10 }
    await guardOn().tick()
    expect(fired('R24')).toEqual([])
    expect(readQuote, 'an expired alert is not even asked a quote for').not.toHaveBeenCalled()
    expect(getPriceAlert(temp.db, alert.id)).toMatchObject({ state: 'expired', fired_at: null, fired_quote_scaled: null })
    // The guard logs its other rules in the same tick (the calendar's state); the review's R24 row is what is asked.
    expect(riskFacts({ alerts: listAllAlerts(temp.db), lock: null }).alerts.filter((row) => row.rule === 'R24')).toEqual([])
  })

  it('fires nothing for an alert he expired while the quotes were being read', async () => {
    const alert = armed()
    readQuote.mockImplementationOnce((symbol) => {
      expirePriceAlert(temp.db, accountId, alert.id)
      return Promise.resolve({ state: 'present', quote: { symbol, price_scale: 100, bid_scaled: LEVEL - 10, ask_scaled: LEVEL + 10, quote_time: BROKER_NOW, account_login: LOGIN, server: 'FeneFX-Server' } })
    })
    await guardOn().tick()
    expect(fired('R24')).toEqual([])
    expect(getPriceAlert(temp.db, alert.id)?.state).toBe('expired')
  })

  it('keeps what an alert fired before he re-armed and expired it, in the log and in the review', async () => {
    const alert = armed()
    quote = { bid_scaled: LEVEL - 10, ask_scaled: LEVEL + 10 }
    const guard = guardOn()
    await guard.tick()
    rearmPriceAlert(temp.db, alert.id, '2026-10-06', null)
    expect(expirePriceAlert(temp.db, accountId, alert.id)).toBe(1)
    await guard.tick()
    expect(fired('R24').map((one) => one.step)).toEqual([1])
    expect(riskFacts({ alerts: listAllAlerts(temp.db), lock: null }).alerts.filter((row) => row.rule === 'R24')).toMatchObject([{ rule: 'R24', n: 1 }])
  })

  it('expires an alert of one day when its broker day ends, and keeps a «چندروزه» one', async () => {
    const oneDay = armed({ armed_broker_day: '2026-10-05' })
    const multi = armed({ armed_broker_day: '2026-10-05', multi_day: 1 })
    quote = { bid_scaled: LEVEL - 30, ask_scaled: LEVEL - 10 }
    await guardOn().tick()
    expect(getPriceAlert(temp.db, oneDay.id)?.state).toBe('expired')
    expect(getPriceAlert(temp.db, multi.id)?.state).toBe('armed')
    expect(fired('R24')).toEqual([])
  })

  it('judges nothing against a quote at another scale, or one too old, and names the symbol as not checked', async () => {
    armed()
    const guard = guardOn()
    quote = { price_scale: 1000, bid_scaled: LEVEL * 10, ask_scaled: LEVEL * 10 + 10 }
    await guard.tick()
    expect(guard.status()).toMatchObject({ price_unjudged: ['XAUUSD'] })
    quote = { bid_scaled: LEVEL, ask_scaled: LEVEL + 10, quote_time: BROKER_NOW - 60 }
    await guard.tick()
    expect(fired('R24')).toEqual([])
    expect(guard.status()).toMatchObject({ price_unjudged: ['XAUUSD'] })
  })
})
