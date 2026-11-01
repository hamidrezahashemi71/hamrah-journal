import { randomUUID } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { NO_FIGURES } from '../../shared/schemas/breakout.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { OhlcBar } from '../../shared/sp2l/bars.ts'
import { readOctoberBars } from '../../shared/sp2l/fixtures/read-fixtures.ts'
import { createAccount } from '../repository/accounts.ts'
import { breakoutsOfCards, fillBreakout, stampBreakoutOutcome } from '../repository/breakout-snapshots.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCardWithBreakout } from '../repository/card-breakout.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { getCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import type { Watched } from '../signals/pass.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createOutcomePass } from './outcome-pass.ts'

/**
 * **BRK-2's pass as the loop runs it** (D-878) — his October bars of 2026-10-06 served by BRK-1's connector fake (only what
 * MetaTrader had printed, the forming minute its open alone). The verdicts are `shared/breakout/outcome.ts`'s; this holds
 * what the pass adds: only once the day is over and its bars final, on two equal reads, once for good — across a restart
 * — whatever became of the plan, never a #trade, and never a bar past the day.
 */
const LOGIN = 96_938
const OFFSET = 180
const DAY_START = Date.UTC(2026, 9, 6) / 1000
const END = DAY_START + 86_400
const october = readOctoberBars().filter((bar) => bar.time >= DAY_START - 3 * 86_400 && bar.time < END + 8 * 86_400)
const at = (hour: number, minute: number, second = 0): number => DAY_START + hour * 3600 + minute * 60 + second
const nowAt = (brokerUnix: number): Date => new Date((brokerUnix - OFFSET * 60) * 1000)
const instantAt = (brokerUnix: number): string => nowAt(brokerUnix).toISOString()

let temp: TempDb
let accountId: string
let watched: Watched
const priced = (account: string): void => { temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(account) }
const measured = (account: string, login: number): void => {
  for (const broker_day of ['2026-10-06', '2026-10-07']) recordOffset(temp.db, { account_id: account, login, broker_day, offset_minutes: OFFSET, measured_at: INSTANT })
}
beforeEach(() => {
  Object.assign(shut, { from: 0, to: 0 })
  host.ms = null
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  watched = { accountId, login: LOGIN }
  priced(accountId)
  measured(accountId, LOGIN)
})
afterEach(() => { temp.cleanup() })

const clock = { broker: 0 }
const asked: number[] = []
/** A market shut for a holiday: MetaTrader holds no bar in it. */
const shut = { from: 0, to: 0 }
const connector: OhlcBarsSource = {
  readOhlcBars: (symbol, from, to) => {
    asked.push(to)
    const forming = clock.broker - (clock.broker % 60)
    const served = october.filter((bar) => bar.time >= from && bar.time <= to && bar.time <= forming && (bar.time < shut.from || bar.time >= shut.to))
      .map((bar): OhlcBar => (bar.time === forming ? { ...bar, high: bar.open, low: bar.open, close: bar.open } : bar))
    return Promise.resolve({ state: 'present', snapshot: { symbol, timeframe: 'M1', price_scale: 1000, bars: served.map((bar) => ({ time: bar.time, open_scaled: bar.open, high_scaled: bar.high, low_scaled: bar.low, close_scaled: bar.close })) } })
  },
}
/**
 * The host's clock, which times the pair of reads (D-880). By default the broker's less its offset — one pace, as
 * `Date.now` is in his journal (`main.ts`); a test of the simulator sets it apart, as the replay's clock runs at 30×.
 */
const host: { ms: number | null } = { ms: null }
const passOf = () => createOutcomePass({ db: temp.db, bars: connector, hostNowMs: () => host.ms ?? nowAt(clock.broker).getTime() })
async function lookAt(pass: ReturnType<typeof passOf>, brokerUnix: number, who: Watched | null = watched): Promise<void> {
  clock.broker = brokerUnix
  await pass.look(nowAt(brokerUnix), who)
}
/** Gold reopens at 01:05 broker on the 7th: its first minute is the print that proves the 6th final. */
const REOPEN = END + 65 * 60
const FINAL = REOPEN + 5
/** Two looks a broker minute apart — a stamp needs the same read twice (D-875 M3). */
async function settleAt(pass: ReturnType<typeof passOf>, brokerUnix: number, who: Watched = watched): Promise<void> {
  await lookAt(pass, brokerUnix, who)
  await lookAt(pass, brokerUnix + 60, who)
}

interface Saved { readonly at: number; readonly direction: 'LONG' | 'SHORT'; readonly entry: number; readonly stop: number }
/** BRK-1's plan: it reached its entry at 17:28 and 1.5R at 17:44. */
const FOLLOWS: Saved = { at: at(12, 7, 30), direction: 'LONG', entry: 4_143_885, stop: 4_137_915 }
/** In at 10:32; its 1.5R is first reached at 12:30 — the first minute of bar 25, one past its window. */
const ONE_BAR_SHORT: Saved = { at: at(10, 30, 30), direction: 'LONG', entry: 4_136_055, stop: 4_121_721 }
/** Saved at 23:00: never reached that day — the next morning's 01:xx low goes through it. */
const NEXT_MORNING: Saved = { at: at(23, 0, 30), direction: 'SHORT', entry: 4_161_800, stop: 4_167_800 }

/** A plan he saved, its snapshot filled by BRK-1 a minute later (its level, its entry). */
function planOf(saved: Saved, account = accountId, fill = true): Card {
  const plan = createCardWithBreakout(temp.db, makeCardOfKind(account, CARD_KINDS.PLAN, {
    day: '2026-10-06', symbol: 'XAUUSD', direction: saved.direction, entry_price_scaled: saved.entry, stop_price_scaled: saved.stop, target_price_scaled: null,
    volume_lots_hundredths: null, risk_input_mode: null, risk_pct_bp: null, created_at: instantAt(saved.at), updated_at: instantAt(saved.at), occurred_at: instantAt(saved.at),
  }), BY_OWNER)
  if (fill) fillBreakout(temp.db, plan.id, { ...NO_FIGURES, brk_level_scaled: saved.entry, brk_level_source: 'PLAN_ENTRY' }, 1000, instantAt(saved.at + 60))
  return plan
}
const snapshotOf = (card: Card) => breakoutsOfCards(temp.db, [card.id])[0]
const outcomeOf = (card: Card) => snapshotOf(card)?.brk_outcome ?? null
const FOLLOWED_AT_1744 = { brk_outcome: 'FOLLOWED', brk_mfe_r_hundredths: 445, brk_atr_at_stamp_scaled: 4844 }

describe('when a plan is stamped', () => {
  it('only once its broker day is over and MetaTrader has printed past it, on the second equal read', async () => {
    const plan = planOf(FOLLOWS)
    const pass = passOf()
    asked.length = 0
    await settleAt(pass, at(23, 50)) // the day not over: nothing is even read while he trades
    expect(asked).toEqual([])
    for (const minutes of [10, 16, 17, 40]) await lookAt(pass, END + minutes * 60) // the daily break: a quiet clock proves nothing
    expect(asked.length).toBeGreaterThan(0)
    expect(outcomeOf(plan)).toBeNull()
    await lookAt(pass, FINAL) // 01:05, its minute forming: final — read once, not yet
    expect([outcomeOf(plan), pass.changedAt()]).toEqual([null, null])
    await lookAt(pass, FINAL + 60)
    expect(snapshotOf(plan)).toMatchObject(FOLLOWED_AT_1744)
    expect(Date.parse(snapshotOf(plan)?.brk_outcome_at ?? '')).toBe(nowAt(at(17, 44)).getTime())
    expect(pass.changedAt()).not.toBeNull()
  })

  it('only on two reads 60–119 s apart of one unbroken watch — a woken laptop\'s first read counts for nothing', async () => {
    const plan = planOf(FOLLOWS)
    const pass = passOf()
    await lookAt(pass, FINAL)
    await lookAt(pass, FINAL + 30, null) // the guard not watching for a moment: every first read is forgotten
    await lookAt(pass, FINAL + 60)
    expect(outcomeOf(plan)).toBeNull()
    await lookAt(pass, FINAL + 180) // two minutes later: too old to agree with
    expect(outcomeOf(plan)).toBeNull()
    await lookAt(pass, FINAL + 240)
    expect(snapshotOf(plan)).toMatchObject(FOLLOWED_AT_1744)
  })

  it('reads at most once a minute — never a pair two seconds either side of a minute\'s turn', async () => {
    const plan = planOf(FOLLOWS)
    const pass = passOf()
    asked.length = 0
    for (const second of [57, 62, 67, 100]) await lookAt(pass, REOPEN + second) // 01:05:57 … 01:06:40, the loop's ticks
    expect([asked.length, outcomeOf(plan)]).toEqual([1, null])
    await lookAt(pass, REOPEN + 57 + 60)
    expect([asked.length, outcomeOf(plan)]).toEqual([2, 'FOLLOWED'])
  })

  it('pairs on the host\'s clock in the simulator — its clock 150 s a look at 30×, or standing still while paused (D-880)', async () => {
    const playing = planOf(FOLLOWS)
    const pass = passOf()
    host.ms = 1_000_000
    await lookAt(pass, FINAL)
    host.ms += 65_000 // thirteen 5-second ticks: the replay's clock has moved 32.5 minutes
    await lookAt(pass, FINAL + 13 * 150)
    expect(snapshotOf(playing)).toMatchObject(FOLLOWED_AT_1744)
    const paused = planOf(ONE_BAR_SHORT)
    host.ms += 60_000
    await lookAt(pass, FINAL + 13 * 150)
    expect(outcomeOf(paused)).toBeNull()
    host.ms += 60_000 // paused: the replay's clock has not moved, the host's has
    await lookAt(pass, FINAL + 13 * 150)
    expect(outcomeOf(paused)).toBe('STOPPED')
  })

  it('reaches back past a holiday\'s shut market for the price at the save — a plan saved before the reopen is stamped', async () => {
    const MONDAY = DAY_START + 6 * 86_400 // the 12th; Thursday the 8th to its 01:00 shut, as for a Friday holiday
    Object.assign(shut, { from: DAY_START + 2 * 86_400, to: MONDAY + 3600 })
    for (const broker_day of ['2026-10-12', '2026-10-13']) recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day, offset_minutes: OFFSET, measured_at: INSTANT })
    const plan = planOf({ at: MONDAY + 30 * 60, direction: 'LONG', entry: 4_150_000, stop: 4_140_000 })
    await settleAt(passOf(), MONDAY + 86_400 + 3 * 3600)
    expect(outcomeOf(plan)).not.toBeNull()
  })

  it('never from a bar past its day or its window (AMENDMENT A) — looked at the next morning, that morning\'s bars read with it', async () => {
    const short = planOf(ONE_BAR_SHORT)
    const late = planOf(NEXT_MORNING)
    asked.length = 0
    await settleAt(passOf(), END + 3 * 3600)
    expect(Math.max(...asked)).toBeGreaterThan(REOPEN) // the next morning was in the read
    expect(snapshotOf(short)).toMatchObject({ brk_outcome: 'STOPPED', brk_mfe_r_hundredths: 149 }) // did not follow through in 24 bars
    expect(Date.parse(snapshotOf(short)?.brk_outcome_at ?? '')).toBe(nowAt(at(12, 30)).getTime())
    expect(snapshotOf(late)).toMatchObject({ brk_outcome: 'NO_TRIGGER', brk_mfe_r_hundredths: null }) // its 01:xx low is not the 6th's
    expect(Date.parse(snapshotOf(late)?.brk_outcome_at ?? '')).toBe(nowAt(END).getTime())
  })

  it('once for good — a restarted journal reads it again and changes nothing, and a second stamp writes nothing', async () => {
    const plan = planOf(FOLLOWS)
    await settleAt(passOf(), FINAL)
    const first = snapshotOf(plan)
    await settleAt(passOf(), FINAL + 30 * 60) // a new process: a fresh pass
    expect(snapshotOf(plan)).toEqual(first)
    expect(stampBreakoutOutcome(temp.db, plan.id, { brk_outcome: 'STOPPED', brk_outcome_at: instantAt(END), brk_mfe_r_hundredths: 0, brk_atr_at_stamp_scaled: null })).toBe(false)
    expect(snapshotOf(plan)).toEqual(first)
  })
})

describe('whose plans', () => {
  it('stamps a withdrawn plan all the same — what the market did is a fact about his anticipation', async () => {
    const plan = planOf(FOLLOWS)
    withdrawPlan(temp.db, plan.id, { id: randomUUID(), at: instantAt(at(13, 0)) }, BY_OWNER)
    await settleAt(passOf(), FINAL)
    expect(snapshotOf(plan)).toMatchObject(FOLLOWED_AT_1744)
  })

  it('stamps a taken plan beside its trade, whose real MFE and own snapshot it never touches', async () => {
    const plan = planOf(FOLLOWS)
    const trade = createCardWithBreakout(temp.db, makeCardOfKind(accountId, CARD_KINDS.TRADE, {
      day: '2026-10-06', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 4_143_885, stop_price_scaled: 4_137_915, from_plan_card_id: plan.id,
      mt5_ticket: 'DEAL:1', mt5_broker_time: '2026-10-06T17:28:00', occurred_at: instantAt(at(17, 28)), created_at: instantAt(at(17, 29)), updated_at: instantAt(at(17, 29)),
    }), { by: 'sync' })
    temp.db.prepare("UPDATE cards SET mfe_price_scaled = 4150000, mae_price_scaled = 4140000, avg_exit_price_scaled = 4146000, excursion_timeframe = 'M1' WHERE id = ?").run(trade.id)
    fillBreakout(temp.db, trade.id, { ...NO_FIGURES, brk_level_scaled: 4_143_885, brk_level_source: 'PLAN_ENTRY' }, 1000, instantAt(at(17, 30)))
    const before = getCard(temp.db, trade.id)
    await settleAt(passOf(), FINAL)
    expect(snapshotOf(plan)).toMatchObject(FOLLOWED_AT_1744)
    expect(getCard(temp.db, trade.id)).toEqual(before)
    expect(snapshotOf(trade)?.brk_outcome).toBeNull()
  })

  it.each([
    ['another login\'s plan', (): Card => {
      const other = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 111_222 })).id
      priced(other)
      measured(other, 111_222)
      return planOf(FOLLOWS, other)
    }],
    ['a plan of an account with no login yet', (): Card => {
      const unbound = createAccount(temp.db, makeAccount({ name: 'new prop', mt5_account_number: null })).id
      priced(unbound)
      return planOf(FOLLOWS, unbound)
    }],
    ['a plan whose snapshot BRK-1 has not filled yet', (): Card => planOf(FOLLOWS, accountId, false)],
    ['a plan in the bin', (): Card => {
      const plan = planOf(FOLLOWS)
      deleteCard(temp.db, plan.id, instantAt(at(13, 0)))
      return plan
    }],
  ])('leaves %s unstamped, while the login\'s own is stamped', async (_name, make) => {
    const waiting = make()
    const own = planOf(FOLLOWS)
    await settleAt(passOf(), FINAL)
    expect([outcomeOf(waiting), outcomeOf(own)]).toEqual([null, 'FOLLOWED'])
  })
})
