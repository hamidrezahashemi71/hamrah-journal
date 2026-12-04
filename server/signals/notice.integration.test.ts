import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { JUDGED_FRESH_MS } from '../../shared/executor/send-gates.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, position } from '../../shared/live-guard/test-facts.ts'
import { formatScaled } from '../../shared/price.ts'
import { readOctoberBars } from '../../shared/sp2l/fixtures/read-fixtures.ts'
import { localDateTime } from '../../shared/time.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { addDayEnd } from '../repository/day-ends.ts'
import { addPause, endPause } from '../repository/day-pauses.ts'
import { saveVoice } from '../repository/guard-settings.ts'
import { listSignalsOfDay } from '../repository/signals.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createSignalNotice, signalNoticeReads, type SignalNotice } from './notice.ts'
import { createSignalPass, type Watched } from './pass.ts'

/**
 * **A new shadow signal on the desktop, through the real pass** (DESK-NOTIFY-1 part A, D-1136; the plan's S-1…S-11, PAUSE-1's
 * drop) — SIG-A's pass on his 10-09 bars, served minute by minute as MetaTrader holds them; the door a fake that records. The
 * day's first hit is 10:42 LONG: its key bar closes at 10:44:00 broker (the look that keeps it), its E1 window ends at 10:50:00.
 * Every time here is BROKER seconds.
 */
const LOGIN = 96_938
const OFFSET = 180
const DAY = '2026-10-09'
const DAY_START = Date.UTC(2026, 9, 9) / 1000
const october = readOctoberBars().filter((bar) => bar.time >= DAY_START && bar.time < DAY_START + 86_400)
const at = (hour: number, minute: number, second = 5): number => DAY_START + hour * 3600 + minute * 60 + second
const nowAt = (brokerUnix: number): Date => new Date((brokerUnix - OFFSET * 60) * 1000)
const instantAt = (brokerUnix: number): string => nowAt(brokerUnix).toISOString()
const FIRST = at(10, 42, 0)
const FOUND = at(10, 44)
const WINDOW_END = FIRST + 480

type Said = Parameters<Parameters<typeof createSignalNotice>[0]['door']['say']>[0]
let temp: TempDb
let accountId: string
let watched: Watched
let said: Said[]
let calm: boolean
/** The guard's last judging, `age` ms old at the look's moment — null: none yet. */
let judging: { readonly guard: GuardFacts; readonly age: number } | null
const clock = { broker: 0 }

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  watched = { accountId, login: LOGIN }
  temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(accountId)
  temp.db.prepare("DELETE FROM instruments WHERE account_id = ? AND symbol <> 'XAUUSD'").run(accountId)
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: INSTANT })
  said = []
  calm = false
  judging = { guard: facts(), age: 1_000 }
})
afterEach(() => { temp.cleanup() })

const switchOn = (): void => { saveVoice(temp.db, accountId, 'signal_notice', true, INSTANT) }

/** MetaTrader's bars through the minute now forming — that one only its opening tick so far. */
const bars: OhlcBarsSource = {
  readOhlcBars: (symbol, from, to) => {
    const forming = clock.broker - (clock.broker % 60)
    const served = october.filter((bar) => bar.time >= from && bar.time <= to && bar.time <= forming)
      .map((bar) => (bar.time === forming ? { ...bar, high: bar.open, low: bar.open, close: bar.open } : bar))
    return Promise.resolve({ state: 'present', snapshot: { symbol, timeframe: 'M1', price_scale: 1000, bars: served.map((bar) => ({ time: bar.time, open_scaled: bar.open, high_scaled: bar.high, low_scaled: bar.low, close_scaled: bar.close })) } })
  },
}

const judgedNow = (): JudgedDay | null => judging === null ? null
  : { accountId, facts: judging.guard, evaluation: evaluate(judging.guard, []), deals: [], dealsAtMs: null, atMs: nowAt(clock.broker).getTime() - judging.age }

function noticeOf(): SignalNotice {
  return createSignalNotice({
    ...signalNoticeReads(temp.db), door: { say: (request) => { said.push(request) }, calmHeld: () => calm },
    judgedOf: judgedNow, language: () => 'fa', origin: 'http://127.0.0.1:8787/',
  })
}

/** A journal started: a pass and its notice, as `mount.ts` makes them. */
function started(sim = false) {
  const notice = noticeOf()
  const pass = createSignalPass({ db: temp.db, bars, calendar: { of: () => null }, newId: () => testId('row'), sim, notice })
  return {
    look: async (brokerUnix: number): Promise<void> => { clock.broker = brokerUnix; await pass.look(nowAt(brokerUnix), watched) },
    // The loop's own call, with no account watched: only the held notices are judged again (`pass.tick`, D-1136).
    tick: (brokerUnix: number): void => { clock.broker = brokerUnix; pass.tick(nowAt(brokerUnix), null) },
  }
}

async function minuteByMinute(journal: ReturnType<typeof started>, from: number, to: number): Promise<void> {
  for (let broker = from; broker <= to; broker += 60) await journal.look(broker)
}

const firstHit = () => listSignalsOfDay(temp.db, accountId, DAY).find((signal) => signal.signal_time === FIRST)

describe('his switch', () => {
  it('S-1 on: one window as the key bar closes — his minute, the side, «سایه», the marks on their own line, the day’s journal', async () => {
    switchOn()
    const journal = started()
    await minuteByMinute(journal, at(10, 30), at(10, 43))
    expect(said).toEqual([])
    await journal.look(FOUND)
    const signal = firstHit()
    if (signal === undefined) throw new Error('10:42 is the day’s first hit')
    const mark = (scaled: number): string => formatScaled(scaled, 1000)
    expect(said).toEqual([{
      lines: [`${localDateTime(instantAt(FIRST)).slice(11, 16)} · XAUUSD خرید · سایه`, `E1 ${mark(signal.e1_scaled)} · SL ${mark(signal.sl_scaled)} · TP ${mark(signal.tp_scaled)}`],
      quiet: 'سیگنال‌های امروز (سایه) · کندل 10:42 بروکر', mark: 'none', stay: 'timed',
      open: `http://127.0.0.1:8787/#/accounts/${accountId}/2026-10?day=${DAY}`,
    }])
    expect(mark(signal.e1_scaled)).toBe('4191.205')
  })

  it('S-2 the same bars met again, minute after minute, say nothing more', async () => {
    switchOn()
    const journal = started()
    await minuteByMinute(journal, at(10, 30), at(10, 49))
    for (let broker = FOUND; broker < WINDOW_END; broker += 20) journal.tick(broker)
    expect(said).toHaveLength(1)
  })

  it('S-3 a restart inside the window says nothing again — only the rows a look INSERTED are handed on', async () => {
    switchOn()
    await started().look(FOUND)
    expect(said).toHaveLength(1)
    await started().look(at(10, 45))
    expect(said).toHaveLength(1)
  })

  it('S-4 off (the default) → nothing; turned on inside the window → never said late', async () => {
    const journal = started()
    await minuteByMinute(journal, at(10, 30), at(10, 44))
    switchOn()
    await journal.look(at(10, 45))
    journal.tick(at(10, 46))
    expect([said, firstHit()?.status]).toEqual([[], 'SHADOW'])
  })
})

describe('the day — stopped or paused: dropped', () => {
  it('S-5 a fresh judging with R6 at its most → nothing', async () => {
    switchOn()
    judging = { guard: facts({ settings: { max_trades_per_day: 1 }, deals: [deal({ entry: 'IN' })] }), age: 1_000 }
    await started().look(FOUND)
    expect(said).toEqual([])
  })

  it('S-9 his «پایان روز» with a STALE judging → nothing (E-6’s exact reading)', async () => {
    switchOn()
    judging = { guard: facts(), age: JUDGED_FRESH_MS + 60_000 }
    addDayEnd(temp.db, { id: testId('end'), account_id: accountId, broker_day: DAY, ended_at: instantAt(at(10, 40)), ended_by: 'MANUAL', end_note: null })
    const journal = started()
    await journal.look(FOUND)
    judging = { guard: facts(), age: 1_000 }
    journal.tick(at(10, 46))
    expect(said).toEqual([])
  })

  it('paused (PAUSE-1) → dropped, never held: the pause cut short inside the window says nothing late', async () => {
    switchOn()
    const id = testId('pause')
    addPause(temp.db, { id, account_id: accountId, broker_day: DAY, paused_at: instantAt(at(10, 0, 0)), span: 'UNTIL_RESUMED', ends_at: instantAt(at(23, 45, 0)), ended_at: null, ended_by: null })
    const journal = started()
    await journal.look(FOUND)
    expect(endPause(temp.db, id, instantAt(at(10, 45, 0)), 'OWNER')).toBe(true)
    journal.tick(at(10, 46))
    expect(said).toEqual([])
  })
})

describe('the journal cannot tell whether the day is stopped (his Q2 = A) — held', () => {
  it('S-10 a stale judging holds it; a fresh one inside the window says it, once', async () => {
    switchOn()
    judging = { guard: facts(), age: JUDGED_FRESH_MS + 1 }
    const journal = started()
    await journal.look(FOUND)
    journal.tick(at(10, 45))
    expect(said).toEqual([])
    judging = { guard: facts(), age: 1_000 }
    journal.tick(at(10, 46))
    journal.tick(at(10, 47))
    expect(said).toHaveLength(1)
  })

  it('no judging until the window has passed → never said; nor when a fresh one then says the day is open', async () => {
    switchOn()
    judging = null
    const journal = started()
    await journal.look(FOUND)
    journal.tick(WINDOW_END - 1)
    judging = { guard: facts(), age: 1_000 }
    journal.tick(WINDOW_END)
    journal.tick(WINDOW_END + 30)
    expect(said).toEqual([])
  })

  it('held, then a fresh judging saying the day stopped → dropped', async () => {
    switchOn()
    judging = { guard: facts(), age: JUDGED_FRESH_MS + 1 }
    const journal = started()
    await journal.look(FOUND)
    judging = { guard: facts({ deals: [deal({ entry: 'OUT', profit_minor: -20_000 })] }), age: 1_000 }
    journal.tick(at(10, 45))
    judging = { guard: facts(), age: 1_000 }
    journal.tick(at(10, 46))
    expect(said).toEqual([])
  })
})

describe('the calm hold, and a position open', () => {
  it('S-6 held while calm; said when the hold lifts inside the window', async () => {
    switchOn()
    calm = true
    const journal = started()
    await journal.look(FOUND)
    journal.tick(at(10, 46))
    expect(said).toEqual([])
    calm = false
    journal.tick(at(10, 47))
    expect(said).toHaveLength(1)
  })

  it('S-6 held past the window → dropped', async () => {
    switchOn()
    calm = true
    const journal = started()
    await journal.look(FOUND)
    journal.tick(WINDOW_END - 1)
    calm = false
    journal.tick(WINDOW_END)
    expect(said).toEqual([])
  })

  it('a position open is no reason by itself — still said', async () => {
    switchOn()
    judging = { guard: facts({ positions: [position({ profit_minor: -500 })], floating_minor: -500 }), age: 1_000 }
    await started().look(FOUND)
    expect(said).toHaveLength(1)
  })
})

describe('a catch-up, the simulator, a write that failed', () => {
  it('S-7 a session caught up in one look at 15:13 says none of its 19 hits — every window has passed', async () => {
    switchOn()
    await started().look(at(15, 13))
    expect([listSignalsOfDay(temp.db, accountId, DAY).length, said]).toEqual([19, []])
  })

  it('S-8 the simulator → nothing', async () => {
    switchOn()
    await started(true).look(FOUND)
    expect([listSignalsOfDay(temp.db, accountId, DAY).length, said]).toEqual([0, []])
  })

  it('S-11 a transaction that throws announces nothing; the next minute’s write, inside the window, says it once', async () => {
    switchOn()
    temp.db.exec("CREATE TRIGGER no_signal BEFORE INSERT ON signals BEGIN SELECT RAISE(ABORT, 'the disk is full'); END")
    const journal = started()
    await expect(journal.look(FOUND)).rejects.toThrow('the disk is full')
    expect([listSignalsOfDay(temp.db, accountId, DAY).length, said]).toEqual([0, []])
    temp.db.exec('DROP TRIGGER no_signal')
    await journal.look(at(10, 45))
    expect(said).toHaveLength(1)
  })
})
