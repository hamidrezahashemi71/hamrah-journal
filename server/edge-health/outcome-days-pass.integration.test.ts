import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../../shared/broker-day.ts'
import { bar, calm, clock as clockOf, LEVELS, P, setup, syntheticDay } from '../../shared/edge-health/fixtures/synthetic-day.ts'
import type { SignalShadowOutcome } from '../../shared/schemas/edge-health.ts'
import type { OhlcBar } from '../../shared/sp2l/bars.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { addContextProposal } from '../repository/context-proposals.ts'
import { listAllShadowOutcomes } from '../repository/signal-shadow-outcomes.ts'
import { addSignal } from '../repository/signals.ts'
import type { Watched } from '../signals/pass.ts'
import type { OhlcBarsReading, OhlcBarsSource } from '../terminal/bars-source.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createOutcomeDaysPass } from './outcome-days-pass.ts'
import { createEdgeHealthPass } from './pass.ts'

/**
 * **The daily outcomes pass** (SIG-HIST-1, D-1073) on hand-built days (`synthetic-day.ts`: a setup at 10:30 filled at
 * 10:32; a win reaches the target on 10:33, a calm day is open at 16:00 and flat at the next day's first open). What a
 * signal's outcome IS is `shadowOutcomes`' (`shadow.test.ts`); this holds what the pass adds — when, what it reads, which
 * days it judges, that it writes each row once and the weekly pass's very rows (data-integrity-reviewer's parity cases).
 */
const LOGIN = 96_938
const OFFSET = 120
const at = (day: string, hhmm: string): number => clockOf(day, hhmm)
const nowAt = (brokerUnix: number): Date => new Date((brokerUnix - OFFSET * 60) * 1000)
const SATURDAY = brokerMidnight('2026-10-31')

function weekdays(last: string, count: number): string[] {
  const days: string[] = []
  for (let time = brokerMidnight(last); days.length < count; time -= DAY_SECONDS) {
    const weekday = new Date(time * 1000).getUTCDay()
    if (weekday !== 0 && weekday !== 6) days.unshift(brokerDayOfUnix(time))
  }
  return days
}
const UP_DAYS = ['2026-10-21']
/** A day that runs to 23:59, its own setup at 23:45 filled at 23:47 — flat at 23:50, in the day's last minutes. */
function lateDay(day: string): OhlcBar[] {
  const morning = syntheticDay(day, 'FLAT', []).filter((one) => one.time < at(day, '16:00'))
  return [...morning, ...calm(at(day, '16:00'), at(day, '23:45')), ...setup(at(day, '23:45')), bar(at(day, '23:47'), LEVELS.e1, P + 900, P + 800), ...calm(at(day, '23:48'), at(day, '23:48') + 12 * 60)]
}
const dayBars = (day: string): OhlcBar[] => (day === '2026-10-28' ? lateDay(day) : syntheticDay(day, UP_DAYS.includes(day) ? 'UP' : 'FLAT', UP_DAYS.includes(day) ? [['10:30', 'win']] : []))
const historyTo = (last: string, count: number): OhlcBar[] => weekdays(last, count).flatMap(dayBars)

let temp: TempDb
let accountId: string
let watched: Watched
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  watched = { accountId, login: LOGIN }
  temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(accountId)
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-19', offset_minutes: OFFSET, measured_at: INSTANT })
  addContextProposal(temp.db, { id: crypto.randomUUID(), account_id: accountId, broker_day: '2026-10-30', symbol: 'XAUUSD', label: 'RANGE', ratio_bp: 0, move_atr_hundredths: 0, m5_bars: 102, computed_at: INSTANT })
})
afterEach(() => { temp.cleanup() })

function connector(bars: readonly OhlcBar[], extra?: OhlcBar) {
  const asked: (readonly [number, number])[] = []
  const source: OhlcBarsSource = {
    readOhlcBars: (symbol, from, to) => {
      asked.push([from, to])
      const served = [...bars.filter((one) => one.time >= from && one.time <= to), ...(extra === undefined ? [] : [extra])]
      return Promise.resolve<OhlcBarsReading>({
        state: 'present',
        snapshot: { symbol, timeframe: 'M1', price_scale: 1000, bars: served.map((one) => ({ time: one.time, open_scaled: one.open, high_scaled: one.high, low_scaled: one.low, close_scaled: one.close })) },
      })
    },
  }
  return { source, asked }
}

function signalAt(day: string, hhmm = '10:30', overrides: { account?: string; scale?: number } = {}): string {
  const id = crypto.randomUUID()
  addSignal(temp.db, {
    id, account_id: overrides.account ?? accountId, symbol: 'XAUUSD', signal_time: at(day, hhmm), broker_day: day, side: 'LONG',
    e1_scaled: LEVELS.e1, sl_scaled: LEVELS.sl, tp_scaled: LEVELS.tp, atr_scaled: 1036, price_scale: overrides.scale ?? 1000,
    broker_offset_minutes: 180, context_in_force: 'RANGE', news_blocked: 0, status: 'SHADOW', detected_at: INSTANT,
  })
  return id
}

const daily = (source: OhlcBarsSource, sim = false) => createOutcomeDaysPass({ db: temp.db, bars: source, sim })
const weekly = (source: OhlcBarsSource) => createEdgeHealthPass({ db: temp.db, bars: source, newId: () => crypto.randomUUID(), sim: false })
const withoutStamp = (rows: readonly SignalShadowOutcome[]) => rows.map((row) => ({ ...row, computed_at: '' })).sort((a, b) => a.signal_id.localeCompare(b.signal_id))

describe('the same rows as the weekly pass — every column but the stamp (data-integrity-reviewer\'s parity cases)', () => {
  it('a calm day, a win, a walk across a chunk\'s edge, a signal in a day\'s last minutes; a day the weekly wrote first', async () => {
    const history = historyTo('2026-10-30', 62)
    signalAt('2026-10-19') // calm: flat at 10-20's first open
    signalAt('2026-10-21') // the win
    const acrossChunks = signalAt('2026-10-23') // Friday, open at 16:00: flat at Monday 10-26's open, in the daily read's 2nd chunk
    signalAt('2026-10-28', '23:45') // filled at 23:47, flat at 23:50
    const friday = signalAt('2026-10-30') // open when the read ends: no row from either pass

    await weekly(connector(history).source).look(nowAt(SATURDAY + 3_700), watched)
    const byWeekly = listAllShadowOutcomes(temp.db)
    expect(byWeekly.map((row) => row.signal_id)).not.toContain(friday)
    expect(byWeekly.map((row) => `${row.bt_outcome}/${row.day_rule}`).sort()).toEqual(['TARGET/TAKEN', 'TIME/TAKEN', 'TIME/TAKEN', 'TIME/TAKEN'])
    expect(byWeekly.find((row) => row.signal_id === acrossChunks)).toMatchObject({ bt_outcome: 'TIME', bt_exit_time: at('2026-10-26', '01:00') })

    // The weekly wrote first: the daily pass keeps every one of its rows as it is, and adds nothing for Friday.
    const pass = daily(connector(history).source)
    await pass.look(nowAt(SATURDAY + 3_700), watched)
    expect(listAllShadowOutcomes(temp.db)).toEqual(byWeekly)
    expect(pass.withheldOf(accountId)).toEqual(new Map([[friday, 'NOT_OVER']]))

    // From nothing, the daily pass alone: the weekly's rows, column for column.
    temp.db.prepare('DELETE FROM signal_shadow_outcomes').run()
    const { source, asked } = connector(history)
    await daily(source).look(nowAt(SATURDAY + 3_700), watched)
    expect(withoutStamp(listAllShadowOutcomes(temp.db))).toEqual(withoutStamp(byWeekly))
    // Two day-aligned weeks from the earliest pending day, nothing of the Saturday (R4).
    expect(asked).toEqual([[brokerMidnight('2026-10-19'), brokerMidnight('2026-10-26') - 60], [brokerMidnight('2026-10-26'), SATURDAY - 60]])
  })

  it('an early close: Friday waits until Monday is over, then is the row the next weekly run writes', async () => {
    const history = historyTo('2026-11-06', 67)
    const friday = signalAt('2026-10-30')
    await daily(connector(history).source).look(nowAt(brokerMidnight('2026-11-03') + 3_700), watched) // Tuesday 01:01
    const byDaily = listAllShadowOutcomes(temp.db)
    expect(byDaily).toMatchObject([{ signal_id: friday, bt_outcome: 'TIME', bt_exit_time: at('2026-11-02', '01:00'), bt_exit_scaled: P }])

    temp.db.prepare('DELETE FROM signal_shadow_outcomes').run()
    await weekly(connector(history).source).look(nowAt(brokerMidnight('2026-11-07') + 3_700), watched)
    expect(withoutStamp(listAllShadowOutcomes(temp.db))).toEqual(withoutStamp(byDaily))
  })
})

describe('after the release: the days already in the journal, then each day once', () => {
  const week = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20']
  // Each day runs to 23:59, as MetaTrader's do: the 23:50 bar proves it over.
  const fullDay = (day: string): OhlcBar[] => [...syntheticDay(day, 'FLAT', [['10:30', 'loss']]).filter((one) => one.time < at(day, '16:00')), ...calm(at(day, '16:00'), at(day, '23:59') + 60)]
  const bars = week.flatMap(fullDay)
  const SUNDAY_NIGHT = at('2026-11-22', '21:00')

  it('back-fills every finished day at the first look, once; a second look writes and reads nothing', async () => {
    const ids = week.map((day) => signalAt(day))
    const { source, asked } = connector(bars)
    const pass = daily(source)
    await pass.look(nowAt(SUNDAY_NIGHT), watched)
    expect(listAllShadowOutcomes(temp.db).map((row) => [row.signal_id, row.account_id, row.bt_outcome, row.day_rule]))
      .toEqual(ids.map((id) => [id, accountId, 'STOP', 'TAKEN']))
    expect(pass.changedAt()).not.toBeNull()
    asked.length = 0
    await pass.look(nowAt(SUNDAY_NIGHT + 3_600), watched)
    await daily(source).look(nowAt(SUNDAY_NIGHT + 3_600), watched) // a restart: nothing pending, nothing asked
    expect([listAllShadowOutcomes(temp.db).length, asked]).toEqual([5, []])
  })

  it('looks only in the weekly run\'s window, on the watched account, off in the simulator', async () => {
    signalAt('2026-11-20')
    const other = createAccount(temp.db, makeAccount({ name: 'Another', mt5_account_number: 1 })).id
    signalAt('2026-11-19', '10:30', { account: other })
    const { source, asked } = connector(bars)
    await daily(source).look(nowAt(at('2026-11-23', '09:30')), watched) // Monday 09:30: his session
    await daily(source, true).look(nowAt(SUNDAY_NIGHT), watched)
    await daily(source).look(nowAt(SUNDAY_NIGHT), null)
    expect(asked).toEqual([])
    await daily(source).look(nowAt(SUNDAY_NIGHT), watched)
    expect(listAllShadowOutcomes(temp.db).map((row) => row.account_id)).toEqual([accountId])
  })

  it('waits while the weekly pass reads, without spending its hour', async () => {
    signalAt('2026-11-20')
    let busy = true
    const pass = createOutcomeDaysPass({ db: temp.db, bars: connector(bars).source, sim: false, otherReading: () => busy })
    await pass.look(nowAt(SUNDAY_NIGHT), watched)
    expect(listAllShadowOutcomes(temp.db)).toEqual([])
    busy = false
    await pass.look(nowAt(SUNDAY_NIGHT + 60), watched)
    expect(listAllShadowOutcomes(temp.db)).toHaveLength(1)
  })

  it('judges no day its bars do not prove over — a stop at 10:33 waits while the day\'s last bar is 15:59 (R4 by data)', async () => {
    const friday = signalAt('2026-11-20')
    const short = [...bars.filter((one) => brokerDayOfUnix(one.time) !== '2026-11-20'), ...syntheticDay('2026-11-20', 'FLAT', [['10:30', 'loss']])]
    const pass = daily(connector(short).source)
    await pass.look(nowAt(SUNDAY_NIGHT), watched)
    expect([listAllShadowOutcomes(temp.db), pass.withheldOf(accountId)]).toEqual([[], new Map([[friday, 'NOT_OVER']])])
    const monday = syntheticDay('2026-11-23', 'FLAT', [])
    await daily(connector([...short, ...monday]).source).look(nowAt(at('2026-11-24', '01:00')), watched)
    expect(listAllShadowOutcomes(temp.db)).toMatchObject([{ signal_id: friday, bt_outcome: 'STOP', bt_exit_time: at('2026-11-20', '10:33') }])
  })

  it('a bar past what was asked refuses the whole read (R4: nothing of today) — no row, tried again next hour', async () => {
    signalAt('2026-11-20')
    const { source, asked } = connector(bars, bar(brokerMidnight('2026-11-22'), P, P + 1, P))
    const pass = daily(source)
    await pass.look(nowAt(SUNDAY_NIGHT), watched)
    expect(listAllShadowOutcomes(temp.db)).toEqual([])
    expect(pass.withheldOf(accountId).size).toBe(0)
    const once = asked.length
    await pass.look(nowAt(SUNDAY_NIGHT + 60), watched) // the same hour: not asked again
    expect(asked).toHaveLength(once)
    await pass.look(nowAt(SUNDAY_NIGHT + 3_600), watched)
    expect(asked.length).toBeGreaterThan(once)
  })

  it('a signal whose minute the history lacks is said NO_BAR, its day withheld, and tried once a broker day', async () => {
    const lacking = signalAt('2026-11-18')
    const sibling = signalAt('2026-11-18', '13:00')
    const { source, asked } = connector(bars.filter((one) => one.time !== at('2026-11-18', '10:30')))
    const pass = daily(source)
    await pass.look(nowAt(SUNDAY_NIGHT), watched)
    expect([listAllShadowOutcomes(temp.db), pass.withheldOf(accountId)]).toEqual([[], new Map([[lacking, 'NO_BAR'], [sibling, 'DAY_INCOMPLETE']])])
    asked.length = 0
    await pass.look(nowAt(SUNDAY_NIGHT + 3_600), watched) // the same broker day
    expect(asked).toEqual([])
    await pass.look(nowAt(at('2026-11-23', '01:00')), watched) // the next: once more
    expect(asked.length).toBeGreaterThan(0)
  })

  it('never reads for a signal the rule can never walk — another price scale', async () => {
    signalAt('2026-11-20', '10:30', { scale: 100 })
    const { source, asked } = connector(bars)
    await daily(source).look(nowAt(SUNDAY_NIGHT), watched)
    expect([listAllShadowOutcomes(temp.db), asked]).toEqual([[], []])
  })
})
