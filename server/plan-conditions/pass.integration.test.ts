import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { brokerStampIso } from '../../shared/broker-clock.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { LivePosition } from '../../shared/schemas/live.ts'
import type { OhlcBar } from '../../shared/sp2l/bars.ts'
import { readOctoberBars } from '../../shared/sp2l/fixtures/read-fixtures.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { markMissed } from '../repository/plan-missed.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import { listAllPlanConditionEvents, listPlanConditionsOfDay } from '../repository/plan-condition-events.ts'
import type { Watched } from '../signals/pass.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'
import { INSTANT, makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createConditionPass } from './pass.ts'

/**
 * **SIG-A's condition engine as the loop runs it** (D-860) — 2026-10-06 served minute by minute by a connector fake that
 * answers what MetaTrader holds in each window, the minute then forming holding only its opening tick.
 *
 * What the pure rules do is `shared/plan-conditions/`'s (the fixture holds the whole day against the oracle); this holds
 * what the pass adds: which plans it watches, once a minute, the rows kept and kept once, a missed minute caught up, the
 * broker's clock against the host's (D-859), the quote for 1R — and that nothing but its own table is written.
 */
const LOGIN = 96_938
const OFFSET = 180 // FeneFX in October, UTC+3
const DAY = '2026-10-06'
const DAY_START = Date.UTC(2026, 9, 6) / 1000
const october = readOctoberBars().filter((bar) => bar.time >= DAY_START - 86_400 && bar.time < DAY_START + 86_400)
const at = (hour: number, minute: number, second = 5): number => DAY_START + hour * 3600 + minute * 60 + second
const nowAt = (brokerUnix: number): Date => new Date((brokerUnix - OFFSET * 60) * 1000)
const instantAt = (brokerUnix: number): string => new Date((brokerUnix - OFFSET * 60) * 1000).toISOString()

let temp: TempDb
let accountId: string
let watched: Watched
let positions: LivePosition[] | null
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  watched = { accountId, login: LOGIN }
  temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(accountId)
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: INSTANT })
  positions = []
})
afterEach(() => { temp.cleanup() })

const clock = { broker: 0 }

/** MetaTrader's bars in the window asked for, nothing the broker has not printed, the forming minute its open alone. */
function connector(skew = 0, bars: readonly OhlcBar[] = october) {
  const asked: (readonly [number, number])[] = []
  const source: OhlcBarsSource = {
    readOhlcBars: (symbol, from, to) => {
      asked.push([from, to])
      const real = clock.broker + skew
      const forming = real - (real % 60)
      const served = bars
        .filter((bar) => bar.time >= from && bar.time <= to && bar.time <= forming)
        .map((bar) => (bar.time === forming ? { ...bar, high: bar.open, low: bar.open, close: bar.open } : bar))
      return Promise.resolve({
        state: 'present',
        snapshot: { symbol, timeframe: 'M1', price_scale: 1000, bars: served.map((bar) => ({ time: bar.time, open_scaled: bar.open, high_scaled: bar.high, low_scaled: bar.low, close_scaled: bar.close })) },
      })
    },
  }
  return { source, asked }
}

/** The quote MetaTrader holds now: the forming minute's open on both sides. */
const QUOTES: QuoteSource = {
  readQuote: (symbol) => {
    const minute = clock.broker - (clock.broker % 60)
    const bar = october.find((one) => one.time === minute)
    return Promise.resolve(bar === undefined ? { state: 'absent', reason: 'terminal' } : {
      state: 'present', quote: { symbol, price_scale: 1000, bid_scaled: bar.open, ask_scaled: bar.open, quote_time: clock.broker, account_login: LOGIN, server: 'FeneFX-Demo' },
    })
  },
}

const passOf = (source: OhlcBarsSource) => createConditionPass({ db: temp.db, bars: source, quotes: QUOTES, positions: () => positions, newId: () => testId('event') })

async function lookAt(pass: ReturnType<typeof passOf>, brokerUnix: number): Promise<void> {
  clock.broker = brokerUnix
  await pass.look(nowAt(brokerUnix), watched)
}
async function runFrom(pass: ReturnType<typeof passOf>, from: number, to: number): Promise<void> {
  for (let broker = from; broker <= to; broker += 60) await lookAt(pass, broker)
}

/** A built plan of his, saved at a broker time. */
function plan(writtenAt: number, more: Partial<Card> = {}): Card {
  return createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, {
    day: DAY, occurred_at: instantAt(writtenAt), created_at: instantAt(writtenAt), symbol: 'XAUUSD', direction: 'LONG',
    entry_price_scaled: 4_153_000, stop_price_scaled: 4_148_000, target_price_scaled: 4_170_000,
    invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 4_151_000, at_1r_action: null, leg2_condition: 'NONE', exit_by_minute: null,
    ...more,
  }), BY_OWNER)
}

const stored = () => listPlanConditionsOfDay(temp.db, accountId, DAY).map((event) => `${event.condition} ${brokerStampIso(event.fired_time).slice(11, 16)}`)
const position = (ticket: string, openedAt: number): LivePosition => ({
  ticket, symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 10, price_scale: 1000, entry_scaled: 4_153_000, stop_scaled: 4_148_000,
  target_scaled: null, profit_minor: 0, swap_minor: 0, opened_broker_time_unix: openedAt,
})

describe('an open plan of today', () => {
  it('keeps its invalidation at the M5 bar\'s close — 12:15, the 12:10 bar — and says it changed', async () => {
    plan(at(11, 46, 0))
    const pass = passOf(connector().source)
    await runFrom(pass, at(11, 46), at(12, 14))
    expect(stored()).toEqual([])
    expect(pass.changedAt()).toBeNull()
    await lookAt(pass, at(12, 15))
    expect(listPlanConditionsOfDay(temp.db, accountId, DAY)).toMatchObject([
      { condition: 'INVALIDATION', invalidation_kind: 'M5_CLOSE_BEYOND', fired_time: at(12, 15, 0), bar_time: at(12, 10, 0), level_scaled: 4_151_000, price_scaled: 4_150_005, price_scale: 1000, broker_offset_minutes: OFFSET },
    ])
    expect(pass.changedAt()).not.toBeNull()
  })

  it('keeps it once, however many minutes meet it again, and catches up a minute it missed', async () => {
    plan(at(11, 46, 0))
    const pass = passOf(connector().source)
    await lookAt(pass, at(13, 0)) // the first look of the day, long after
    await runFrom(pass, at(13, 1), at(13, 10))
    expect(stored()).toEqual(['INVALIDATION 12:15'])
  })

  it('looks once a broker minute: a second look in the same minute reads nothing', async () => {
    plan(at(11, 46, 0))
    const { source, asked } = connector()
    const pass = passOf(source)
    await lookAt(pass, at(12, 14, 5)) // nothing has fired yet: every look of the minute would need the bars
    await lookAt(pass, at(12, 14, 40))
    expect(asked).toHaveLength(1)
  })

  it('never decides a bar is over by the host\'s clock: ten seconds ahead, it waits for the next minute (D-859)', async () => {
    plan(at(11, 46, 0))
    const pass = passOf(connector(-10).source)
    await lookAt(pass, at(12, 15, 5)) // the broker is still at 12:14:55 — the 12:14 bar is forming
    expect(stored()).toEqual([])
    await lookAt(pass, at(12, 16, 5))
    expect(stored()).toEqual(['INVALIDATION 12:15'])
  })

  it('and forty seconds behind, it asks no further than its own minute: the bar is taken a minute late, never early, and kept at 12:15', async () => {
    plan(at(11, 46, 0))
    const pass = passOf(connector(40).source)
    await lookAt(pass, at(12, 14, 25)) // the broker is already at 12:15:05; the journal asks through 12:14
    expect(stored()).toEqual([])
    await lookAt(pass, at(12, 15, 25))
    expect(stored()).toEqual(['INVALIDATION 12:15'])
  })
})

describe('which plans it watches', () => {
  it('not a plan written yesterday, withdrawn, marked missed, deleted, or typed by hand without rules', async () => {
    plan(at(11, 46, 0) - 86_400, { day: '2026-10-05' })
    withdrawPlan(temp.db, plan(at(11, 46, 0)).id, { id: testId('closure'), at: instantAt(at(11, 50)) }, BY_OWNER)
    markMissed(temp.db, plan(at(11, 46, 0)).id, { utc: instantAt(at(11, 50)), withOffset: '2026-10-06T12:20:00+03:30' }, BY_OWNER)
    deleteCard(temp.db, plan(at(11, 46, 0)).id, instantAt(at(11, 50)))
    plan(at(11, 46, 0), { invalidation_kind: null, invalidation_level_scaled: null, leg2_condition: null })
    await runFrom(passOf(connector().source), at(12, 10), at(12, 20))
    expect(listAllPlanConditionEvents(temp.db)).toEqual([]) // on any day: yesterday's plan would fire on yesterday's bars
  })

  it('a plan whose position MetaTrader holds open, whatever day it was written — with 1R from the quote and leg 2 from the fill', async () => {
    plan(at(11, 50, 0) - 86_400, {
      day: '2026-10-05', mt5_ticket: 'ORDER:5001', invalidation_level_scaled: 4_145_000, at_1r_action: 'BREAKEVEN', leg2_condition: 'FRESH_M5_SIGNAL',
    })
    positions = [position('POSITION:5001', at(12, 2, 30))]
    await runFrom(passOf(connector().source), at(12, 3), at(13, 40))
    expect(stored()).toEqual(['LEG2 12:25', 'ONE_R 13:37'])
  })

  it('today by the broker day of the save: a plan saved after his midnight, before the broker\'s, is today\'s (D-866)', async () => {
    // Saved at the broker's 23:45 — his 00:15, so the card is filed under his 10-07; out by his 00:20, the broker's 23:50.
    plan(at(23, 45, 0), { day: '2026-10-07', invalidation_kind: null, invalidation_level_scaled: null, leg2_condition: 'NONE', exit_by_minute: 20 })
    await runFrom(passOf(connector().source), at(23, 46), at(23, 51))
    expect(stored()).toEqual(['EXIT_BY_TIME 23:50'])
  })

  it('a plan whose window would reach back more than seven days has no bar rule judged — never a later bar kept as the first', async () => {
    // Every close of the month is below the level; the entry above it, as a LONG's invalidation lies (PLAN-CANCEL-1A).
    plan(at(11, 46, 0), { mt5_ticket: 'ORDER:5001', entry_price_scaled: 4_450_000, stop_price_scaled: 4_440_000, target_price_scaled: 4_500_000, invalidation_level_scaled: 4_400_000 })
    positions = [position('POSITION:5001', at(12, 2, 30))]
    const eightDaysOn = at(12, 15) + 8 * 86_400
    await lookAt(passOf(connector(0, readOctoberBars()).source), eightDaysOn)
    expect(listAllPlanConditionEvents(temp.db)).toEqual([])
  })

  it('no 1R and no leg 2 once MetaTrader no longer holds the position, nor while its read is unknown', async () => {
    plan(at(11, 50, 0), { mt5_ticket: 'ORDER:5001', invalidation_level_scaled: 4_145_000, at_1r_action: 'BREAKEVEN', leg2_condition: 'FRESH_M5_SIGNAL' })
    positions = null
    await runFrom(passOf(connector().source), at(12, 3), at(13, 40))
    expect(stored()).toEqual([])
  })
})

describe('what it writes', () => {
  it('its own rows and nothing else: no alert, no push, no card changed', async () => {
    const card = plan(at(11, 46, 0))
    const row = (): unknown => temp.db.prepare('SELECT * FROM cards WHERE id = ?').get(card.id)
    const revisions = (): unknown => temp.db.prepare('SELECT COUNT(*) AS n FROM card_revisions WHERE card_id = ?').get(card.id)
    const before = [row(), revisions()]
    await runFrom(passOf(connector().source), at(12, 10), at(12, 20))
    expect(stored()).toEqual(['INVALIDATION 12:15'])
    expect(temp.db.prepare('SELECT (SELECT COUNT(*) FROM alert_events) AS a, (SELECT COUNT(*) FROM alert_pushes) AS p').get()).toEqual({ a: 0, p: 0 })
    expect([row(), revisions()]).toEqual(before)
  })

  it('nothing while no account is watched', async () => {
    plan(at(11, 46, 0))
    const pass = passOf(connector().source)
    clock.broker = at(12, 20)
    await pass.look(nowAt(at(12, 20)), null)
    expect(stored()).toEqual([])
  })
})
