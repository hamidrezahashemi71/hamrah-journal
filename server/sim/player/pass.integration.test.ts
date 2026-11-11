import { afterEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { MechanicalPlay } from '../../../shared/schemas/sim-player.ts'
import { BrokerSpecSchema } from '../../../shared/schemas/instrument-spec.ts'
import { readOctoberBars } from '../../../shared/sp2l/fixtures/read-fixtures.ts'
import { createAccount, getAccount } from '../../repository/accounts.ts'
import { breakoutsOfCards } from '../../repository/breakout-snapshots.ts'
import { createCard, listCardsByDay } from '../../repository/cards.ts'
import { definitionRow, defineInstrument } from '../../repository/define-instrument.ts'
import { listAllMechanicalPlays } from '../../repository/mechanical-plays.ts'
import { listClosuresByCards } from '../../repository/plan-closures.ts'
import { turnPlayer } from '../../repository/sim-players.ts'
import { createOhlcBarsSource } from '../../terminal/bars-source.ts'
import { brokerUnix, writeBarDay, type BarDay, type BarRow } from '../../test-support/bar-day.ts'
import { makeAccount, makeCardOfKind } from '../../test-support/fixtures.ts'
import { startTestReplay, type TestReplay } from '../../test-support/replay.ts'
import { makeTempDb, type TempDb } from '../../test-support/temp-db.ts'
import { createPlayerPass } from './pass.ts'
import { createPlayerReplay } from './replay.ts'
import { ensureTwin } from './twin.ts'

/**
 * **The mechanical player, played twice** (SIM-4; the brief's determinism test) — his October 6th (a RANGE day: both
 * sides, nine reference hits) and the next morning, on two fresh replays and two fresh journals: one looked at every ten
 * minutes, the other at an odd cadence and then in one jump over the rest of the day. The book moves only when the pass
 * steps it, and every decision reads its own minute, so the two give the same plays, the same cards and the same results.
 */
const OFFSET = 180
const DAY_START = brokerUnix('2026-10-06T00:00:00')
const at = (hhmm: string, day = 0): number => DAY_START + day * 86_400 + Number(hhmm.slice(0, 2)) * 3600 + Number(hhmm.slice(3)) * 60
const nowAt = (broker: number): Date => new Date((broker - OFFSET * 60) * 1000)
/** His October bars of the 6th and the 7th's first hour, at the replay's two decimals (half away from zero, SIM-B1). */
const ROWS: BarRow[] = readOctoberBars().filter((bar) => bar.time >= DAY_START && bar.time < at('02:00', 1)).map((bar) => {
  const cents = (scaled: number): number => Math.floor((scaled + 5) / 10)
  return { time: bar.time, open: cents(bar.open), high: cents(bar.high), low: cents(bar.low), close: cents(bar.close), spread: 20 }
})

interface Run { readonly temp: TempDb; readonly replay: TestReplay; readonly day: BarDay; readonly his: string; readonly said: unknown[] }
const runs: Run[] = []
afterEach(async () => {
  for (const run of runs.splice(0)) { run.temp.cleanup(); await run.replay.close(); run.day.remove() }
})

/** A fresh replay and journal, his SIM account at 1 % and a 3 % day, the player switched on at the day's first bar. */
async function freshRun(): Promise<Run> {
  const day = writeBarDay(ROWS, '2026-10-06')
  const replay = await startTestReplay({ config: day.config })
  const temp = makeTempDb('none')
  const his = createAccount(temp.db, makeAccount({ name: 'Sim', account_type: 'SIM', mt5_account_number: 10_000_001, initial_balance_minor: 1_000_000, opened_on: '2026-10-01', risk_pct_max_bp: 100, daily_loss_max_bp: 300 })).id
  const spec = BrokerSpecSchema.parse(await (await fetch(`${replay.url}/symbol?name=XAUUSD`)).json())
  defineInstrument(temp.db, definitionRow(his, 'XAUUSD', { price_scale: 100, value_per_unit_minor: 1000, lot_step: 1, min_lot: 1 }, null, spec, nowAt(DAY_START).toISOString()))
  const account = getAccount(temp.db, his)
  if (account === null) throw new Error('no account')
  const twin = ensureTwin({ db: temp.db, his: account, playerLogin: 10_500_001, now: nowAt(DAY_START), newId: () => crypto.randomUUID() })
  turnPlayer(temp.db, 'SIM', twin.account_id, true, nowAt(DAY_START).toISOString()) // made off; on from the day's first bar
  const run = { temp, replay, day, his, said: [] }
  runs.push(run)
  return run
}

/** Looks at each broker time in turn: the replay's clock sent there, the pass looking, a host clock 65 s on each time. */
async function play(run: Run, times: readonly number[]): Promise<void> {
  let host = 1_000_000
  const pass = createPlayerPass({
    db: run.temp.db, replay: createPlayerReplay(run.replay.url), bars: createOhlcBarsSource(run.replay.url), calendar: { of: () => null },
    hostNowMs: () => host, newId: () => crypto.randomUUID(), report: (cause) => { run.said.push(cause) },
  })
  for (const time of times) {
    await run.replay.setClock(time)
    await pass.look(nowAt(time), { accountId: run.his, login: 10_000_001 })
    host += 65_000
  }
}

/** Everything the player decided and the cards it left, with nothing that names an id or a host instant. */
function played(run: Run) {
  const twin = run.temp.db.prepare('SELECT account_id FROM sim_players').get() as { account_id: string }
  const cards = ['2026-10-06', '2026-10-07'].flatMap((day) => listCardsByDay(run.temp.db, twin.account_id, day))
  const ticketOf = new Map(cards.map((card) => [card.id, card.mt5_ticket]))
  const fact = (card: Card) => ({
    kind: card.kind, day: card.day, occurred_at: card.occurred_at, direction: card.direction, entry: card.entry_price_scaled, stop: card.stop_price_scaled,
    target: card.target_price_scaled, lots: card.volume_lots_hundredths, ticket: card.mt5_ticket, broker_time: card.mt5_broker_time,
    profit: card.profit_minor, loss: card.loss_minor, plan: ticketOf.get(card.from_plan_card_id ?? '') ?? null, settles: ticketOf.get(card.settles_card_id ?? '') ?? null,
  })
  // Every column but the ids and the host instant; the plan named by its ticket.
  const unnamed = (play: MechanicalPlay) => Object.fromEntries(Object.entries(play).filter(([key]) => !['id', 'account_id', 'decided_at', 'plan_card_id'].includes(key))) as Omit<MechanicalPlay, 'id' | 'account_id' | 'decided_at' | 'plan_card_id'>
  const plays = listAllMechanicalPlays(run.temp.db).map((play) => ({ ...unnamed(play), plan: ticketOf.get(play.plan_card_id ?? '') ?? null }))
  const closures = listClosuresByCards(run.temp.db, cards.map((card) => card.id)).map((closure) => ({ ticket: closure.order_ticket, state: closure.order_state, at: closure.broker_time }))
  return { plays, cards: cards.map(fact), closures }
}

/** Every ten minutes through the session, where every hit is decided — one look before it, two the next morning. */
const everyTen = [at('01:10'), ...Array.from({ length: 40 }, (_unused, index) => at('09:30') + index * 600), at('23:58'), at('01:30', 1), at('01:59', 1)]
const oddThenJump = [at('01:05'), at('09:47'), at('10:33'), at('11:01'), at('11:38'), at('12:15'), at('01:30', 1), at('01:59', 1)]

describe('the same day played twice gives byte-identical mechanical results (SIM-4)', () => {
  // 15 s, the owner's ruling A of 2026-11-11 (D-957): two whole replayed days in-process — ~2.5 s idle, 5.1–5.3 s inside the
  // integration stage, the same CPU contention as a spawned server's start. Its assertions are unchanged.
  it('at a look every ten minutes, and at an odd cadence with a jump over the rest of the day', { timeout: 15_000 }, async () => {
    const first = await freshRun()
    await play(first, everyTen)
    const second = await freshRun()
    await play(second, oddThenJump)
    const one = played(first)
    expect(one.plays.length).toBeGreaterThanOrEqual(5) // the day's hits were met: taken, or skipped and why
    expect(one.plays.some((play) => play.decision === 'TAKE')).toBe(true)
    expect(one.cards.some((card) => card.settles !== null)).toBe(true) // a result was recorded
    expect(JSON.stringify(played(second))).toBe(JSON.stringify(one))
    expect([first.said, second.said]).toEqual([[], []])
    // BRK-1's snapshot and BRK-2's stamp on every mechanical #plan, as on his (scope-warden's must-fix 4): the 6th is
    // over and MetaTrader printed the 7th's 01:05 — the twin's own login and clock, the same two passes.
    const plans = listAllMechanicalPlays(first.temp.db).flatMap((play) => (play.plan_card_id === null ? [] : [play.plan_card_id]))
    expect(breakoutsOfCards(first.temp.db, plans).map((row) => [row.brk_computed_at !== null, row.brk_outcome !== null])).toEqual(plans.map(() => [true, true]))
  })
})

describe('what binds the player, and what switching it does', () => {
  const twinOf = (run: Run): string => (run.temp.db.prepare('SELECT account_id FROM sim_players').get() as { account_id: string }).account_id

  it('stops for the day at his daily loss limit, judged on the twin\'s own cards (the daily-cap stop)', async () => {
    const run = await freshRun()
    const twin = twinOf(run)
    // A 5 % loss already on the twin's 6th — recorded as the sync records one: a #trade and its #result.
    const trade = createCard(run.temp.db, makeCardOfKind(twin, CARD_KINDS.TRADE, {
      day: '2026-10-06', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 413_000, stop_price_scaled: 412_000, volume_lots_hundredths: 1,
      mt5_ticket: 'DEAL:1', mt5_broker_time: '2026-10-06T09:00:00', occurred_at: nowAt(at('09:00')).toISOString(), created_at: nowAt(at('09:00')).toISOString(), updated_at: nowAt(at('09:00')).toISOString(),
    }), { by: 'sync' })
    createCard(run.temp.db, makeCardOfKind(twin, CARD_KINDS.RESULT, {
      day: '2026-10-06', settles_card_id: trade.id, profit_minor: 0, loss_minor: 50_000, mt5_ticket: 'DEAL:2', mt5_broker_time: '2026-10-06T09:30:00',
      occurred_at: nowAt(at('09:30')).toISOString(), created_at: nowAt(at('09:30')).toISOString(), updated_at: nowAt(at('09:30')).toISOString(),
    }), { by: 'sync' })
    await play(run, oddThenJump)
    const plays = played(run).plays.filter((play) => play.broker_day === '2026-10-06')
    expect(plays.length).toBeGreaterThan(0)
    expect(new Set(plays.map((play) => play.reason))).toEqual(new Set(['DAY_CAP']))
  })

  it('records the hits it met while off, and switched on again never back-fills them', async () => {
    const run = await freshRun()
    const twin = twinOf(run)
    await play(run, [at('10:30'), at('10:35')]) // the 10:32 hit is known from 10:34: met while on
    turnPlayer(run.temp.db, 'SIM', twin, false, nowAt(at('10:40')).toISOString())
    await play(run, [at('10:40'), at('11:20')])
    turnPlayer(run.temp.db, 'SIM', twin, true, nowAt(at('11:20')).toISOString())
    await play(run, [at('11:21'), at('12:30')])
    const byTime = new Map(played(run).plays.map((play) => [play.signal_time, play.reason]))
    for (const signal of ['10:45', '11:07', '11:15']) expect(byTime.get(at(signal))).toBe('OFF')
    expect(byTime.get(at('10:32'))).toBeNull() // taken, while on
    expect([...byTime.entries()].filter(([time]) => time > at('11:20')).every(([, reason]) => reason !== 'OFF')).toBe(true)
  })
})
