import fs from 'node:fs'
import path from 'node:path'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { LastSnapshot } from '../live/last-positions.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { addContextProposal } from '../repository/context-proposals.ts'
import { addDayContext, putBackDayContext } from '../repository/day-contexts.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import { addPrepRun } from '../repository/prep.ts'
import { setScanSwitch } from '../repository/scan-accounts.ts'
import { makeCardOfKind } from '../test-support/fixtures.ts'
import { barsUpTo, brokerOf, DAY, LOGIN, makeExportRoot, NOW_MS, quoteOf, seedScanAccount, snapshotOf, stateIn, turnOn, watching } from '../test-support/scan-look.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createScanListener } from './listener.ts'

/**
 * **A file pair for each symbol of the day** (DAY-SYMBOLS-1 Part S, D-1224, D-1225): gold is the day's own symbol (the
 * seeded #plan's), US30 the other. The fake connector answers each symbol at its own scale and records every read, so a
 * test counts them. Beside `look.integration.test.ts`, which holds one symbol's look.
 *
 * Red-proofed against this file alone — the mutations are in D-1226.
 */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

const OTHER = 'US30'
const DAY_MS = 86_400_000
const RENAME = fs.promises.rename.bind(fs.promises)
let temp: TempDb
let exportRoot: ReturnType<typeof makeExportRoot>
let account: Account
beforeEach(() => {
  temp = makeTempDb()
  exportRoot = makeExportRoot()
  account = seedScanAccount(temp.db)
  turnOn(temp.db, account.id, exportRoot.folder)
})
afterEach(() => {
  vi.restoreAllMocks()
  temp.cleanup()
  exportRoot.cleanup()
})

/** One run of the server: the listener over a fake connector, one guard tick at a time. A second rig is a restart. */
function rig() {
  const order: string[] = []
  const reported: unknown[] = []
  const clock = { nowMs: NOW_MS }
  const scaleOf = (symbol: string): number => (symbol === OTHER ? 10 : 100)
  const connector = {
    /** A test's own trouble, asked before each read. */
    before: null as ((read: string) => void) | null,
  }
  const read = <T>(what: string, answer: () => T): Promise<T> => {
    order.push(what)
    try {
      connector.before?.(what)
      return Promise.resolve(answer())
    } catch (cause: unknown) {
      return Promise.reject(cause instanceof Error ? cause : new Error('not an error'))
    }
  }
  const listener = createScanListener({
    db: temp.db, exportRoot: exportRoot.root, journalRoots: [temp.dataRoot], calendar: { of: () => null }, sim: false,
    quotes: { readQuote: (symbol) => read(`quote ${symbol}`, () => quoteOf(LOGIN, { symbol, price_scale: scaleOf(symbol) })) },
    bars: {
      readOhlcBars: (symbol, from, to) => read(`bars ${symbol}`, () => {
        const answer = barsUpTo(brokerOf(clock.nowMs))(from, to)
        return answer.state === 'present' ? { ...answer, snapshot: { ...answer.snapshot, symbol, price_scale: scaleOf(symbol) } } : answer
      }),
    },
    language: () => 'fa', clock: () => clock.nowMs, report: (cause) => reported.push(cause), log: () => undefined,
  })
  vi.spyOn(fs.promises, 'rename').mockImplementation(async (from, to) => {
    order.push(path.basename(String(to)))
    await RENAME(from, to)
  })
  const tick = async (atMs: number, live: LastSnapshot = snapshotOf(LOGIN, atMs - 2_000)): Promise<void> => {
    clock.nowMs = atMs
    listener.afterGuard(new Date(atMs), { status: watching(account, new Date(atMs - 2_000).toISOString()), live })
    await listener.idle()
  }
  /** A tick while MetaTrader is away. */
  const away = async (atMs: number): Promise<void> => {
    clock.nowMs = atMs
    listener.afterGuard(new Date(atMs), { status: { state: 'absent', reason: 'terminal' }, live: null })
    await listener.idle()
  }
  return { order, reported, connector, clock, tick, away }
}

const gold = (): Record<string, unknown> | null => stateIn(exportRoot.folder)
const other = (): Record<string, unknown> | null => stateIn(exportRoot.folder, LOGIN, OTHER)
const reads = (order: readonly string[]): string[] => order.filter((one) => /^(quote|bars) /.test(one))
const at = `${DAY}T13:20:00.000+03:30`
const planOn = (symbol: string) => createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
  day: DAY, symbol, direction: 'LONG', entry_price_scaled: 480_000, stop_price_scaled: 479_000, target_price_scaled: 482_000,
  // Written before the seeded gold plan, so gold stays the latest card's: the day's own symbol.
  occurred_at: `${DAY}T09:00:00.000+03:30`, created_at: `${DAY}T09:00:00.000+03:30`,
}), BY_OWNER)
const callOn = (symbol: string, context: 'UP' | 'DOWN' | 'RANGE', set_at = '2026-12-09T09:31:00.000Z') =>
  addDayContext(temp.db, { id: crypto.randomUUID(), account_id: account.id, day: DAY, context, set_at, note: '', source: 'OWNER', symbol })
const proposalOn = (symbol: string) => addContextProposal(temp.db, {
  id: crypto.randomUUID(), account_id: account.id, broker_day: DAY, symbol, label: 'DOWN', ratio_bp: -4_000, move_atr_hundredths: 120, m5_bars: 90, computed_at: '2026-12-09T07:30:00.000Z',
})
const positionOn = (symbol: string, atMs: number): LastSnapshot => {
  const seen = snapshotOf(LOGIN, atMs - 2_000)
  return { ...seen, snapshot: { ...seen.snapshot, positions: seen.snapshot.positions.map((one) => ({ ...one, symbol })) } }
}

describe('two symbols of a day', () => {
  it('give two pairs, the day’s own first — three reads each, once a minute', async () => {
    planOn(OTHER)
    const { order, reported, tick } = rig()
    await tick(NOW_MS)
    expect(reported).toEqual([])
    expect(order).toEqual([
      'quote XAUUSD', 'bars XAUUSD', 'quote XAUUSD', 'bars_53270668_XAUUSD.csv', 'state_53270668_XAUUSD.json',
      'quote US30', 'bars US30', 'quote US30', 'bars_53270668_US30.csv', 'state_53270668_US30.json', 'FORMAT.md',
    ])
    expect(gold()).toMatchObject({ status: 'LIVE', symbol: { name: 'XAUUSD' }, bars: { file: 'bars_53270668_XAUUSD.csv' } })
    expect(other()).toMatchObject({ status: 'LIVE', symbol: { name: OTHER }, bars: { file: 'bars_53270668_US30.csv', unread_reason: null } })
    // The account's own facts are the same in both.
    for (const part of ['account', 'risk', 'plans', 'positions', 'trades_today', 'news']) expect(other()?.[part], part).toEqual(gold()?.[part])
    await tick(NOW_MS + 20_000)
    expect(reads(order)).toHaveLength(6)
    await tick(NOW_MS + 65_000)
    expect(reads(order)).toHaveLength(12)
  })

  it('settle each on its own 60 s: one still waiting is read at a later tick of the minute, the other not again', async () => {
    planOn(OTHER)
    const { clock, connector, order, tick } = rig()
    connector.before = (what) => { if (what === 'bars US30') clock.nowMs = NOW_MS + 20_000 } // its first read came back late
    await tick(NOW_MS)
    connector.before = null
    order.length = 0
    await tick(NOW_MS + 62_000)
    expect(reads(order)).toEqual(['quote XAUUSD', 'bars XAUUSD', 'quote XAUUSD'])
    await tick(NOW_MS + 82_000)
    expect(reads(order).slice(3)).toEqual(['quote US30', 'bars US30', 'quote US30'])
    expect([gold(), other()]).toMatchObject([{ bars: { state: 'WHOLE' } }, { bars: { state: 'WHOLE' } }])
  })

  it('hold each its own calls and the proposal only of its own symbol', async () => {
    proposalOn('XAUUSD')
    callOn('XAUUSD', 'DOWN')
    callOn(OTHER, 'UP', '2026-12-09T09:32:00.000Z')
    // One from before 0095, which names no symbol: every symbol's.
    putBackDayContext(temp.db, { id: crypto.randomUUID(), account_id: account.id, day: DAY, context: 'RANGE', set_at: '2026-12-09T09:30:00.000Z', note: '', source: 'OWNER', measured_at: null, symbol: null })
    await rig().tick(NOW_MS)
    const calls = (state: Record<string, unknown> | null) => (state?.day_calls as { calls: { context: string }[] }).calls.map((call) => call.context)
    expect(calls(gold())).toEqual(['RANGE', 'DOWN'])
    expect(calls(other())).toEqual(['RANGE', 'UP'])
    expect(gold()).toMatchObject({ day_calls: { proposal: { label: 'DOWN' } } })
    expect(other()).toMatchObject({ day_calls: { proposal: null } })
  })

  it('one that fails is reported, and the other is still written', async () => {
    planOn(OTHER)
    const { connector, reported, tick } = rig()
    connector.before = (what) => { if (what === 'quote XAUUSD') throw new Error('the connector went away mid-read') }
    await tick(NOW_MS)
    expect(reported.map((cause) => (cause as Error).message)).toEqual(['the connector went away mid-read'])
    expect(gold()).toBeNull()
    expect(other()?.status).toBe('LIVE')
  })

  it('stop at the switch: turned off while the first is read, the second is never read', async () => {
    planOn(OTHER)
    const { connector, order, tick } = rig()
    connector.before = (what) => { if (what === 'bars XAUUSD') setScanSwitch(temp.db, account.id, { on: false }) }
    await tick(NOW_MS)
    expect(reads(order)).toEqual(['quote XAUUSD', 'bars XAUUSD', 'quote XAUUSD'])
    expect([gold(), other()]).toEqual([null, null])
  })
})

describe('both files together', () => {
  it('say NOT_CONNECTED while MetaTrader is away, and end SWITCHED_OFF when he turns it off', async () => {
    planOn(OTHER)
    const { order, tick, away } = rig()
    await tick(NOW_MS)
    await away(NOW_MS + 60_000)
    expect([gold()?.status_reason, other()?.status_reason]).toEqual(['NO_TERMINAL', 'NO_TERMINAL'])
    expect(reads(order)).toHaveLength(6)
    setScanSwitch(temp.db, account.id, { on: false })
    await away(NOW_MS + 120_000)
    expect([gold(), other()]).toMatchObject([{ status: 'ENDED', status_reason: 'SWITCHED_OFF' }, { status: 'ENDED', status_reason: 'SWITCHED_OFF' }])
  })

  it('hold every closed minute when the first symbol’s slow reads cross into the next one', async () => {
    planOn(OTHER)
    const { clock, connector, tick } = rig()
    connector.before = (what) => { if (what === 'bars XAUUSD') clock.nowMs = NOW_MS + 56_000 } // 12:13:01 broker
    await tick(NOW_MS)
    expect(other()).toMatchObject({ bars: { last_closed_broker: '2026-12-09 12:12:00' }, forming_bar: { time_broker: '2026-12-09 12:13:00' } })
  })
})

describe('a symbol gets a file', () => {
  it.each<[string, () => LastSnapshot | undefined]>([
    ['a position alone', () => positionOn(OTHER, NOW_MS)],
    ['a live order alone, whose plan has left the open list', () => {
      const plan = planOn(OTHER)
      insertExecutorOrder(temp.db, {
        id: 'k3f9x2ab', account_id: account.id, plan_card_id: plan.id, login: LOGIN, status: 'PLACED', refusal: null, retcode: 10_009, risk_minor: 5_200,
        expires_broker: `${DAY}T12:52:00`, order_ticket: 'ORDER:385816903', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null,
        cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null,
        expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 1,
        created_at: new Date(NOW_MS - 600_000).toISOString(), updated_at: new Date(NOW_MS - 600_000).toISOString(),
      })
      // Off the day and off the open list: only the order names it now.
      temp.db.prepare("UPDATE cards SET day = '2026-12-07' WHERE id = ?").run(plan.id)
      withdrawPlan(temp.db, plan.id, { id: crypto.randomUUID(), at }, BY_OWNER)
      return undefined
    }],
    ['a prep run alone', () => {
      addPrepRun(temp.db, {
        id: crypto.randomUUID(), account_id: account.id, broker_day: DAY, symbol: OTHER, label: 'UP', ratio_bp: 4_000, move_atr_hundredths: 120, atr5_scaled: 300,
        atr1_scaled: 90, m5_bars: 90, computed_at_broker: `${DAY}T09:30:00`, imported_at: at, source: 'indicator', card_id: null,
      }, [])
      return undefined
    }],
    ['a call alone', () => { callOn(OTHER, 'UP'); return undefined }],
  ])('by %s', async (_label, name) => {
    const live = name()
    await rig().tick(NOW_MS, live)
    expect(gold()?.status).toBe('LIVE')
    expect(other()?.status).toBe('LIVE')
  })

  it('never when the account does not define it', async () => {
    const { reported, tick } = rig()
    await tick(NOW_MS, positionOn('EURUSD', NOW_MS))
    expect(reported).toEqual([])
    expect(fs.readdirSync(exportRoot.folder).sort()).toEqual(['FORMAT.md', 'bars_53270668_XAUUSD.csv', 'state_53270668_XAUUSD.json'])
  })
})

describe('to the day’s end', () => {
  /** US30's plan binned after its first file: nothing of the day names it any more. */
  const closeOther = (plan: { id: string }): void => { deleteCard(temp.db, plan.id, new Date(NOW_MS + 30_000).toISOString()) }

  it.each([['in the same run', false], ['across a restart', true]])('a symbol whose plan closed keeps its file, %s', async (_label, restarted) => {
    const plan = planOn(OTHER)
    const first = rig()
    await first.tick(NOW_MS)
    closeOther(plan)
    const run = restarted ? rig() : first
    await run.tick(NOW_MS + 600_000)
    expect(run.reported).toEqual([])
    expect(other()).toMatchObject({ status: 'LIVE', written_at: '2026-12-09T13:52:05+03:30' })
  })

  it.each([['in the same run', false], ['across a restart', true]])('and is ended DAY_OVER, once, at the next day’s first look, %s', async (_label, restarted) => {
    const plan = planOn(OTHER)
    const first = rig()
    await first.tick(NOW_MS)
    closeOther(plan)
    const run = restarted ? rig() : first
    run.order.length = 0
    await run.tick(NOW_MS + DAY_MS)
    await run.tick(NOW_MS + DAY_MS + 65_000)
    expect(run.reported).toEqual([])
    expect(other()).toMatchObject({ status: 'ENDED', status_reason: 'DAY_OVER', written_at: '2026-12-10T13:42:05+03:30', account: { login: LOGIN }, plans: null })
    expect(gold()).toMatchObject({ status: 'LIVE', clock: { broker_day: '2026-12-10' } })
    expect(run.order.filter((one) => one === 'state_53270668_US30.json')).toHaveLength(1)
    expect(reads(run.order).filter((one) => one.endsWith(OTHER))).toEqual([])
  })

  it('but a symbol held overnight is not ended by a new day that begins with MetaTrader away', async () => {
    const first = rig()
    await first.tick(NOW_MS, positionOn(OTHER, NOW_MS))
    await first.away(NOW_MS + DAY_MS)
    expect(other()).toMatchObject({ status: 'NOT_CONNECTED', clock: { broker_day: '2026-12-10' } })
  })

  it('but a symbol the new day still has is never ended for a write that failed', async () => {
    planOn(OTHER) // still open the next day
    const { tick } = rig()
    await tick(NOW_MS)
    vi.mocked(fs.promises.rename).mockImplementation(async (from, to) => {
      if (path.basename(String(to)) === 'bars_53270668_US30.csv') throw new Error('the disk said no')
      await RENAME(from, to)
    })
    await tick(NOW_MS + DAY_MS)
    expect(other()).toMatchObject({ status: 'LIVE', clock: { broker_day: DAY } })
  })
})
