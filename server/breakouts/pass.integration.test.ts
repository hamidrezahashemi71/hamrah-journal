import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { NO_FIGURES } from '../../shared/schemas/breakout.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { OhlcBar } from '../../shared/sp2l/bars.ts'
import { readOctoberBars } from '../../shared/sp2l/fixtures/read-fixtures.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import { createAccount } from '../repository/accounts.ts'
import { addPendingBreakout, breakoutsOfCards } from '../repository/breakout-snapshots.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCardWithBreakout } from '../repository/card-breakout.ts'
import { AS_RECORDED, BY_OWNER, type WrittenBy } from '../repository/card-revisions.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import type { Watched } from '../signals/pass.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createBreakoutPass } from './pass.ts'

/**
 * **BRK-1's pass as the loop runs it** (D-872, D-875) — his October bars served by a connector fake that answers only
 * what MetaTrader had printed, the minute forming its open alone. The figures are the October oracle's
 * (`shared/breakout/fixtures/breakout_reference.csv`); this holds what the pass adds: whose cards, once, and never too
 * early — under a host clock off either way, a terminal still filling its history, a clock not measured since the
 * moment's date, a typed #trade before MetaTrader's stamp — and all-NULL exactly when the brief says.
 */
const LOGIN = 96_938
const OFFSET = 180
const DAY_START = Date.UTC(2026, 9, 6) / 1000
const october = readOctoberBars().filter((bar) => bar.time >= DAY_START - 3 * 86_400 && bar.time < DAY_START + 2 * 86_400)
const at = (hour: number, minute: number, second = 0): number => DAY_START + hour * 3600 + minute * 60 + second
const nowAt = (brokerUnix: number): Date => new Date((brokerUnix - OFFSET * 60) * 1000)
const instantAt = (brokerUnix: number): string => nowAt(brokerUnix).toISOString()
const BY_SYNC: WrittenBy = { by: 'sync' }

let temp: TempDb
let accountId: string
let watched: Watched
beforeEach(() => {
  host.ms = null
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  watched = { accountId, login: LOGIN }
  temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(accountId)
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-06', offset_minutes: OFFSET, measured_at: INSTANT })
})
afterEach(() => { temp.cleanup() })

const clock = { broker: 0 }
/**
 * The host's clock, which times the pair of reads (D-880). By default the broker's less its offset — one pace, as
 * `Date.now` is in his journal (`main.ts`); a test of the simulator sets it apart, as the replay's clock runs at 30×.
 */
const host: { ms: number | null } = { ms: null }
const hostNowMs = (): number => host.ms ?? nowAt(clock.broker).getTime()
/**
 * MetaTrader's bars as it had printed them, the forming minute its open alone — and, until `holeUntil`, a terminal just
 * started that has not yet filled 12:01–12:02 of its own history.
 */
function connector(skew = 0, answering: () => boolean = () => true, holeUntil = 0) {
  const source: OhlcBarsSource & { asked: number } = {
    asked: 0,
    readOhlcBars: (symbol, from, to) => {
      source.asked += 1
      if (!answering()) return Promise.resolve({ state: 'absent', reason: 'connector' })
      const real = clock.broker + skew
      const forming = real - (real % 60)
      const served = october.filter((bar) => bar.time >= from && bar.time <= to && bar.time <= forming)
        .filter((bar) => clock.broker >= holeUntil || bar.time < at(12, 1) || bar.time >= at(12, 3))
        .map((bar): OhlcBar => (bar.time === forming ? { ...bar, high: bar.open, low: bar.open, close: bar.open } : bar))
      return Promise.resolve({ state: 'present', snapshot: { symbol, timeframe: 'M1', price_scale: 1000, bars: served.map((bar) => ({ time: bar.time, open_scaled: bar.open, high_scaled: bar.high, low_scaled: bar.low, close_scaled: bar.close })) } })
    },
  }
  return source
}
const NO_CALENDAR: CalendarSource = { of: () => null }
const passOf = (source: OhlcBarsSource, calendar: CalendarSource = NO_CALENDAR) => createBreakoutPass({ db: temp.db, bars: source, calendar, hostNowMs })
async function lookAt(pass: ReturnType<typeof passOf>, brokerUnix: number, who: Watched | null = watched): Promise<void> {
  clock.broker = brokerUnix
  await pass.look(nowAt(brokerUnix), who)
}
/** Two looks a minute apart — a fill needs the same figures read twice, 60–119 s apart (D-875, D-880). */
async function settleAt(pass: ReturnType<typeof passOf>, brokerUnix: number, who: Watched | null = watched): Promise<void> {
  await lookAt(pass, brokerUnix, who)
  await lookAt(pass, brokerUnix + 60, who)
}

const planAt = (brokerUnix: number, over: Partial<Card> = {}, account = accountId): Card => createCardWithBreakout(temp.db, makeCardOfKind(account, CARD_KINDS.PLAN, {
  day: '2026-10-06', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 4_143_885, stop_price_scaled: 4_137_915, target_price_scaled: null,
  volume_lots_hundredths: null, risk_input_mode: null, risk_pct_bp: null, created_at: instantAt(brokerUnix), updated_at: instantAt(brokerUnix), occurred_at: instantAt(brokerUnix), ...over,
}), BY_OWNER)
const snapshotOf = (card: Card) => breakoutsOfCards(temp.db, [card.id])[0]
const pending = (card: Card): boolean => snapshotOf(card)?.brk_computed_at === null

/** The oracle's row `plan-long-at-a-swing-high` (12:07:30), the calendar aside. */
const AT_1207 = {
  brk_level_source: 'PLAN_ENTRY', brk_level_scaled: 4_143_885, brk_touch_count: 6, brk_compression_bp: 10_529, brk_overlap_bp: 6017, brk_approach: 'CHANNEL',
  brk_bar_body_bp: -5628, brk_bar_size_bp: 8156, brk_room_r_hundredths: 17, brk_session: 'LONDON', brk_news_minutes: null, brk_atr_scaled: 4095, price_scale: 1000,
}

describe('a plan at its save, from his October bars', () => {
  it('is filled with the oracle\'s figures on the second equal read, once — a later look, or an edit, changes nothing', async () => {
    const plan = planAt(at(12, 7, 30))
    const pass = passOf(connector())
    await lookAt(pass, at(12, 7, 35))
    expect(pending(plan)).toBe(true) // read once: not yet
    expect(pass.changedAt()).toBeNull()
    await lookAt(pass, at(12, 8, 35))
    expect(snapshotOf(plan)).toMatchObject({ ...AT_1207, as_of: instantAt(at(12, 7, 30)), brk_computed_at: expect.any(String) as string })
    const first = snapshotOf(plan)
    expect(pass.changedAt()).not.toBeNull()
    updateCard(temp.db, plan.id, { entry_price_scaled: 4_150_000, stop_price_scaled: 4_140_000 }, instantAt(at(12, 9)), BY_OWNER)
    await settleAt(pass, at(12, 9, 5))
    expect(snapshotOf(plan)).toEqual(first)
  })

  it.each([[-10], [40]])('waits until MetaTrader has printed past the moment\'s bar — a host clock %i s off gives the same row', async (skew) => {
    const plan = planAt(at(12, 5, 0), { entry_price_scaled: 4_153_000, stop_price_scaled: 4_150_000 })
    const pass = passOf(connector(skew))
    await lookAt(pass, at(12, 5, 2))
    if (skew < 0) expect(pending(plan)).toBe(true) // 12:04:52 by MetaTrader: 12:05 not printed yet
    await settleAt(pass, at(12, 6, 5))
    // The oracle's `plan-read-through-the-minute-forming`: the 12:00 bar is the signal bar either way.
    expect(snapshotOf(plan)).toMatchObject({ brk_level_scaled: 4_153_000, brk_touch_count: 3, brk_compression_bp: 10_529, brk_overlap_bp: 6017, brk_bar_body_bp: -5628, brk_atr_scaled: 4095, brk_room_r_hundredths: null })
  })

  it('never freezes a read a terminal is still filling: its hole changes the figures, and the fill waits for two equal reads', async () => {
    const plan = planAt(at(12, 7, 30))
    const pass = passOf(connector(0, () => true, at(12, 8, 30)))
    await lookAt(pass, at(12, 7, 35)) // 12:01–12:02 missing: the 12:00 bar read from 3 of its 5 minutes
    await lookAt(pass, at(12, 8, 35)) // filled in: the figures differ, so nothing is kept
    expect(pending(plan)).toBe(true)
    await lookAt(pass, at(12, 9, 35))
    expect(snapshotOf(plan)).toMatchObject(AT_1207)
  })

  it('names the nearest release of its currency, from the login\'s calendar', async () => {
    const plan = planAt(at(12, 7, 30))
    const calendar: CalendarSource = { of: (login) => (login !== LOGIN ? null : { written_unix: at(9, 0), from_unix: at(0, 0), to_unix: at(23, 59), events: [{ value_id: '1', event_id: '1', at_unix: at(12, 52, 30), currency: 'USD', code: 'cpi', name: 'CPI', importance: 'HIGH' }] }) }
    await settleAt(passOf(connector(), calendar), at(12, 7, 35))
    expect(snapshotOf(plan)?.brk_news_minutes).toBe(-45)
  })

  it('waits for a broker clock measured on or after the moment\'s date — never an offset from before a DST change', async () => {
    temp.db.prepare('DELETE FROM broker_clock_offsets').run()
    recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-05', offset_minutes: OFFSET, measured_at: INSTANT })
    const plan = planAt(at(12, 7, 30))
    const pass = passOf(connector())
    await settleAt(pass, at(12, 7, 35))
    expect(pending(plan)).toBe(true)
    recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-06', offset_minutes: OFFSET, measured_at: INSTANT })
    await settleAt(pass, at(12, 9, 35))
    expect(snapshotOf(plan)).toMatchObject(AT_1207)
  })
})

describe('never too early — a print, and two reads a full minute apart (D-880, BRK-2\'s standard)', () => {
  /** Gold's daily break on the 6th: its last minute 23:54, the 7th's first 01:05. */
  const REOPEN = DAY_START + 86_400 + 65 * 60

  it('never freezes by a quiet clock — a plan saved in the daily break waits for the reopen\'s first print', async () => {
    const plan = planAt(at(23, 57, 30))
    const pass = passOf(connector())
    for (const minutes of [0, 16, 30, 60]) await settleAt(pass, at(23, 58) + minutes * 60) // the clock runs on, nothing is printed
    expect(pending(plan)).toBe(true)
    await settleAt(pass, REOPEN + 5) // MetaTrader prints 01:05: the 23:50 bar is final
    expect(snapshotOf(plan)?.brk_computed_at).toEqual(expect.any(String))
    expect(snapshotOf(plan)?.brk_atr_scaled).not.toBeNull()
  })

  it('never pairs two reads seconds apart across a minute\'s turn — the second is not even asked for', async () => {
    const plan = planAt(at(12, 7, 30))
    const source = connector()
    const pass = passOf(source)
    for (const second of [59, 61, 66, 71]) await lookAt(pass, at(12, 8) + second) // 12:08:59 … 12:09:11, the loop's ticks
    expect([source.asked, pending(plan)]).toEqual([1, true])
    await lookAt(pass, at(12, 10, 1)) // 62 s after the first read
    expect(source.asked).toBe(2)
    expect(snapshotOf(plan)).toMatchObject(AT_1207)
  })

  it('forgets a first read across a look not watching, and one 120 s old or more', async () => {
    const plan = planAt(at(12, 7, 30))
    const pass = passOf(connector())
    await lookAt(pass, at(12, 7, 35))
    await lookAt(pass, at(12, 8, 5), null) // the guard not watching for a moment: a laptop asleep, a terminal restarted
    await lookAt(pass, at(12, 8, 35)) // so this is a first read again
    expect(pending(plan)).toBe(true)
    await lookAt(pass, at(12, 10, 35)) // two minutes on: too old to agree with — the first once more
    expect(pending(plan)).toBe(true)
    await lookAt(pass, at(12, 11, 35))
    expect(snapshotOf(plan)).toMatchObject(AT_1207)
  })

  it('says once that a row has waited a week for a print — and still never reads it by the clock (data-integrity-reviewer)', async () => {
    recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-08', offset_minutes: OFFSET, measured_at: INSTANT })
    const plan = planAt(DAY_START + 2 * 86_400 + 3600, { day: '2026-10-08' }) // the fixture prints nothing after the 7th
    const said: unknown[] = []
    const pass = createBreakoutPass({ db: temp.db, bars: connector(), calendar: NO_CALENDAR, hostNowMs, report: (cause) => { said.push(cause) } })
    await settleAt(pass, DAY_START + 10 * 86_400)
    await settleAt(pass, DAY_START + 10 * 86_400 + 120)
    expect(pending(plan)).toBe(true)
    expect(said).toHaveLength(1)
    expect(String(said[0])).toMatch(/still waits/)
  })

  it('pairs on the host\'s clock in the simulator — its clock 150 s a look at 30×, or standing still while paused', async () => {
    const playing = planAt(at(12, 7, 30))
    const pass = passOf(connector())
    host.ms = 1_000_000
    for (let look = 0; look < 12; look += 1) { // twelve 5-second ticks: the replay's clock moves 30 minutes
      await lookAt(pass, at(12, 7, 35) + look * 150)
      host.ms += 5000
    }
    expect(pending(playing)).toBe(true)
    await lookAt(pass, at(12, 7, 35) + 12 * 150) // the host's minute is up: the second equal read
    expect(snapshotOf(playing)).toMatchObject(AT_1207)
    const paused = planAt(at(12, 40, 30), { entry_price_scaled: 4_150_000, stop_price_scaled: 4_140_000 })
    host.ms += 60_000
    await lookAt(pass, at(12, 41, 5))
    expect(pending(paused)).toBe(true)
    host.ms += 60_000 // paused: the replay's clock has not moved, the host's has
    await lookAt(pass, at(12, 41, 5))
    expect(pending(paused)).toBe(false)
  })
})

describe('whose cards, and when the whole snapshot is NULL', () => {
  it('leaves every other login\'s card pending — an account with no login yet too — and fills it exactly once MetaTrader is on it', async () => {
    const other = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 111_222 })).id
    temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(other)
    recordOffset(temp.db, { account_id: other, login: 111_222, broker_day: '2026-10-06', offset_minutes: OFFSET, measured_at: INSTANT })
    const waiting = planAt(at(12, 7, 30), {}, other)
    const unbound = createAccount(temp.db, makeAccount({ name: 'new prop', mt5_account_number: null })).id
    temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(unbound)
    const early = planAt(at(12, 7, 30), {}, unbound)
    const pass = passOf(connector())
    await settleAt(pass, at(12, 7, 35))
    expect([pending(waiting), pending(early)]).toEqual([true, true])
    await settleAt(pass, at(16, 0), { accountId: other, login: 111_222 }) // hours later, MetaTrader on its login: still exact
    expect(snapshotOf(waiting)).toMatchObject(AT_1207)
    temp.db.prepare('UPDATE accounts SET mt5_account_number = ? WHERE id = ?').run(333_444, unbound) // its first fill binds it (D-244)
    recordOffset(temp.db, { account_id: unbound, login: 333_444, broker_day: '2026-10-06', offset_minutes: OFFSET, measured_at: INSTANT })
    await settleAt(pass, at(16, 5), { accountId: unbound, login: 333_444 })
    expect(snapshotOf(early)).toMatchObject(AT_1207)
  })

  it('stores an all-NULL snapshot for a symbol MetaTrader prices at another scale (unpriced), and for a plan with no symbol', async () => {
    temp.db.prepare("UPDATE instruments SET price_scale = 100 WHERE account_id = ? AND symbol = 'XAUUSD'").run(accountId)
    const unpriced = planAt(at(12, 7, 30), { entry_price_scaled: 414_388, stop_price_scaled: 413_791 })
    const bare = planAt(at(12, 7, 30), { symbol: null, direction: null, entry_price_scaled: null, stop_price_scaled: null })
    await lookAt(passOf(connector()), at(12, 7, 35))
    for (const card of [unpriced, bare]) expect(snapshotOf(card)).toMatchObject({ ...NO_FIGURES, price_scale: null, brk_computed_at: expect.any(String) as string })
  })

  it('stores all-NULL for a card with no revision 0 to read as first saved (D-866)', async () => {
    const card = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, { symbol: 'XAUUSD', created_at: instantAt(at(12, 7, 30)) }), AS_RECORDED)
    addPendingBreakout(temp.db, { card_id: card.id, account_id: accountId, as_of: instantAt(at(12, 7, 30)), auto_analysis_card_id: null })
    await lookAt(passOf(connector()), at(12, 7, 35))
    expect(snapshotOf(card)).toMatchObject({ ...NO_FIGURES, brk_computed_at: expect.any(String) as string })
  })

  it('leaves the rows pending while the connector does not answer, and asks again a minute later', async () => {
    const plan = planAt(at(12, 7, 30))
    let up = false
    const pass = passOf(connector(0, () => up))
    await lookAt(pass, at(12, 7, 35))
    up = true
    await lookAt(pass, at(12, 7, 50)) // within a minute of the last ask: not asked again
    await lookAt(pass, at(12, 8, 5))
    await lookAt(pass, at(12, 8, 35)) // a minute on: the first read
    expect(pending(plan)).toBe(true)
    await lookAt(pass, at(12, 9, 35))
    expect(snapshotOf(plan)).toMatchObject(AT_1207)
  })
})

describe('a #trade at its entry', () => {
  const trade = (over: Partial<Card>, written: WrittenBy = BY_SYNC): Card => createCardWithBreakout(temp.db, makeCardOfKind(accountId, CARD_KINDS.TRADE, {
    day: '2026-10-06', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 4_138_000, stop_price_scaled: 4_144_000, mt5_broker_time: '2026-10-06T12:07:30',
    occurred_at: instantAt(at(12, 7, 30)), created_at: instantAt(at(12, 9)), updated_at: instantAt(at(12, 9)), ...over,
  }), written)
  /** The oracle's `trade-short-near-a-swing-low` (12:07:30). */
  const SWING_1207 = { brk_level_source: 'SWING', brk_level_scaled: 4_137_915, brk_touch_count: 9, brk_approach: 'NONE', brk_bar_body_bp: 5628, brk_room_r_hundredths: 1 }

  it('takes MetaTrader\'s own stamp, and its plan\'s entry as first saved for its level — or a swing with none', async () => {
    const plan = planAt(at(12, 7, 30))
    updateCard(temp.db, plan.id, { entry_price_scaled: 4_160_000, stop_price_scaled: 4_150_000 }, instantAt(at(12, 7, 40)), BY_OWNER)
    const recorded = trade({ from_plan_card_id: plan.id, mt5_ticket: 'DEAL:1' })
    const unplanned = trade({ mt5_ticket: 'DEAL:2' })
    await settleAt(passOf(connector()), at(12, 9, 5))
    expect(snapshotOf(recorded)).toMatchObject({ brk_level_source: 'PLAN_ENTRY', brk_level_scaled: 4_143_885 })
    expect(snapshotOf(unplanned)).toMatchObject(SWING_1207)
  })

  it('waits, for one he typed, until the sync fills MetaTrader\'s stamp — and is read at that stamp, never the form\'s minute', async () => {
    const typed = trade({ mt5_broker_time: null, occurred_at: instantAt(at(12, 9, 40)) }, BY_OWNER) // he opened the form two minutes late
    const pass = passOf(connector())
    await settleAt(pass, at(12, 10, 5))
    expect(pending(typed)).toBe(true)
    temp.db.prepare("UPDATE cards SET mt5_broker_time = '2026-10-06T12:07:30', mt5_ticket = 'DEAL:3' WHERE id = ?").run(typed.id) // the sync's fill (BLANK_FILL_COLUMNS)
    await settleAt(pass, at(12, 12, 5))
    const filled = snapshotOf(typed)
    expect(filled).toMatchObject(SWING_1207)
    expect(Date.parse(filled?.as_of ?? '')).toBe(Date.parse(instantAt(at(12, 7, 30))))
  })
})
