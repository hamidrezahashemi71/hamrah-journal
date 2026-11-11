import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { OhlcBar } from '../../shared/sp2l/bars.ts'
import { readOctoberBars } from '../../shared/sp2l/fixtures/read-fixtures.ts'
import { dayWatchView } from '../../shared/watch/view.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { getContextProposal } from '../repository/context-proposals.ts'
import { firstWatchedDay, getDayWatch } from '../repository/day-watch.ts'
import { listSignalsOfDay } from '../repository/signals.ts'
import type { OhlcBarsReading, OhlcBarsSource } from '../terminal/bars-source.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createSignalPass, type Watched } from './pass.ts'

/**
 * **SIG-A's pass writes down that it was watching** (WATCH-1, D-955) — on his October bars, 2026-10-09 (a Friday), served
 * minute by minute as `pass.integration.test.ts` serves them.
 *
 * Red-proofs, each a mutation of `pass.ts` run against this file alone, each red: the read noted before 09:30 (the gate
 * moved after it); the window's end one minute short (`DETECT_TO_MINUTE * M1_SECONDS`); a detector minute counted on a
 * read with no bars; the weekend not skipped; the watch write unguarded (a failure stops the detector); the failure
 * reported every minute instead of once.
 */
const LOGIN = 96_938
const OFFSET = 180
const DAY = '2026-10-09'
const DAY_START = Date.UTC(2026, 9, 9) / 1000
const october = readOctoberBars().filter((bar) => bar.time >= DAY_START && bar.time < DAY_START + 86_400)
const at = (hour: number, minute: number, second = 5, dayStart = DAY_START): number => dayStart + hour * 3600 + minute * 60 + second
const minute = (hour: number, minute: number, dayStart = DAY_START): number => at(hour, minute, 0, dayStart)
const nowAt = (brokerUnix: number): Date => new Date((brokerUnix - OFFSET * 60) * 1000)

let temp: TempDb
let accountId: string
let watched: Watched
const clock = { broker: 0 }

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  watched = { accountId, login: LOGIN }
  temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(accountId)
  temp.db.prepare("DELETE FROM instruments WHERE account_id = ? AND symbol <> 'XAUUSD'").run(accountId)
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: INSTANT })
})
afterEach(() => { temp.cleanup() })

/** MetaTrader's answer: the bars printed by now in the window, the one forming still at its opening tick. */
function connector(bars: readonly OhlcBar[] = october, answer?: OhlcBarsReading): OhlcBarsSource {
  return {
    readOhlcBars: (symbol, from, to) => {
      const forming = clock.broker - (clock.broker % 60)
      const served = bars
        .filter((bar) => bar.time >= from && bar.time <= to && bar.time <= forming)
        .map((bar) => (bar.time === forming ? { ...bar, high: bar.open, low: bar.open, close: bar.open } : bar))
      return Promise.resolve(answer ?? {
        state: 'present',
        snapshot: { symbol, timeframe: 'M1', price_scale: 1000, bars: served.map((bar) => ({ time: bar.time, open_scaled: bar.open, high_scaled: bar.high, low_scaled: bar.low, close_scaled: bar.close })) },
      })
    },
  }
}

const reports: unknown[] = []
const passOf = (source: OhlcBarsSource = connector(), sim = false) => {
  reports.length = 0
  return createSignalPass({ db: temp.db, bars: source, calendar: { of: () => null }, newId: () => testId('row'), sim, report: (cause) => { reports.push(cause) } })
}

async function lookAt(pass: ReturnType<typeof passOf>, brokerUnix: number, who: Watched | null = watched): Promise<void> {
  clock.broker = brokerUnix
  await pass.look(nowAt(brokerUnix), who)
}

async function session(pass: ReturnType<typeof passOf>, from: number, to: number, dayStart = DAY_START): Promise<void> {
  for (let broker = from; broker <= to; broker += 60) await lookAt(pass, broker + (dayStart - DAY_START))
}

const row = (day = DAY) => getDayWatch(temp.db, accountId, day)
const view = () => dayWatchView({ day: DAY, row: row(), proposal: getContextProposal(temp.db, accountId, DAY) !== null, firstDay: firstWatchedDay(temp.db, accountId), today: '2026-10-10' })

describe('a look is a read from 09:30 to 15:13', () => {
  it('nothing before 09:30; the 09:30 look is the day’s first read', async () => {
    const pass = passOf()
    await lookAt(pass, at(9, 29, 59))
    expect(row()).toBeNull()
    await lookAt(pass, at(9, 30))
    expect(row()).toMatchObject({ first_read_time: minute(9, 30), last_read_time: minute(9, 30), detector_minutes: 0 })
  })

  it('a whole session, 09:30 → 15:20: every one of the 282 detector minutes, the last read 15:13 — FULL', async () => {
    await session(passOf(), at(9, 30), at(15, 20))
    expect(row()).toMatchObject({ first_read_time: minute(9, 30), last_read_time: minute(15, 13), detector_minutes: 282, last_detector_time: minute(15, 13) })
    expect(view()).toEqual({ state: 'FULL', from: '09:30', to: '15:13', detector_minutes: 282, detector_of: 282, proposal: true, clock_reads: 0 })
  })

  it('a journal started at 13:00: read from 13:00, the minutes before it never counted — PARTIAL, though catch-up kept the signals', async () => {
    await session(passOf(), at(13, 0), at(15, 20))
    expect(row()).toMatchObject({ first_read_time: minute(13, 0), last_read_time: minute(15, 13), detector_minutes: 15 * 60 + 13 - 13 * 60 + 1 })
    expect(view()).toMatchObject({ state: 'PARTIAL', from: '13:00', to: '15:13', proposal: true })
    expect(listSignalsOfDay(temp.db, accountId, DAY).length).toBeGreaterThan(0)
  })
})

describe('a read that does not come back is not a detector minute', () => {
  it('MetaTrader looked at but its bars refused: the looks are reads, the detector counted nothing', async () => {
    await session(passOf(connector(october, { state: 'absent', reason: 'connector' })), at(10, 30), at(10, 40))
    expect(row()).toMatchObject({ first_read_time: minute(10, 30), last_read_time: minute(10, 40), detector_minutes: 0 })
  })

  it('the looks alone end the window at 15:13 — a look at 15:14 is not a read of it', async () => {
    await session(passOf(connector(october, { state: 'absent', reason: 'connector' })), at(15, 5), at(15, 20))
    expect(row()).toMatchObject({ first_read_time: minute(15, 5), last_read_time: minute(15, 13), detector_minutes: 0 })
  })

  it('an answer with no bar of the day counts nothing', async () => {
    await session(passOf(connector([])), at(10, 32), at(10, 40))
    expect(row()?.detector_minutes).toBe(0)
  })
})

describe('where nothing is written', () => {
  it('a Saturday', async () => {
    const saturday = DAY_START + 86_400
    await session(passOf(connector([])), at(9, 30), at(11, 0), saturday)
    expect(row('2026-10-10')).toBeNull()
  })

  it('the simulator, and no account watched', async () => {
    await lookAt(passOf(connector(), true), at(11, 0))
    await lookAt(passOf(), at(11, 0), null)
    expect(row()).toBeNull()
  })
})

describe('the watch never costs the shadow series', () => {
  it('a watch write that fails is said once per writer and day — the proposal and every signal are still kept', async () => {
    temp.db.prepare('DROP TABLE day_watch').run()
    const pass = passOf()
    await session(pass, at(9, 30), at(15, 20))
    expect(getContextProposal(temp.db, accountId, DAY)).not.toBeNull()
    expect(listSignalsOfDay(temp.db, accountId, DAY).length).toBeGreaterThan(0)
    expect(reports.map((cause) => (cause as Error).message)).toEqual([
      `[signals] the day's watch fact was not written: ${accountId}|${DAY}|read`,
      `[signals] the day's watch fact was not written: ${accountId}|${DAY}|detector`,
    ])
  })
})
