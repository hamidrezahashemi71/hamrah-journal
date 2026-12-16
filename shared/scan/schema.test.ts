import { describe, expect, it } from 'vitest'

import { exampleLook } from './example-look.ts'
import { BARS_FILE, STATE_FILE, STATE_KEYS, ScanStateSchema } from './schema.ts'
import { endedState, liveState, notConnectedState } from './state.ts'

/**
 * **The state file's schema: strict at every level, typed, a union on `status`** (SCAN-1, D-1193; the plan's §4.2, §6.2).
 * Red-proofs, against this file alone: an ENDED state that may carry a figure; a non-strict object; a sentence in an enum field.
 */
const live = (): Record<string, unknown> => JSON.parse(JSON.stringify(liveState(exampleLook()))) as Record<string, unknown>
const ended = (): Record<string, unknown> =>
  JSON.parse(JSON.stringify(endedState({ writtenAtMs: Date.parse('2026-12-09T13:42:05+03:30'), localOffsetMinutes: 210, brokerOffsetMinutes: 120, login: 53_270_668, symbol: 'XAUUSD', reason: 'SWITCHED_OFF' }))) as Record<string, unknown>
const refused = (value: unknown): boolean => !ScanStateSchema.safeParse(value).success
const plan = (state: Record<string, unknown>): Record<string, unknown> => (state.plans as Record<string, unknown>[])[0] ?? {}

describe('the state file’s schema', () => {
  it('takes the worked example in every status', () => {
    expect(refused(live())).toBe(false)
    expect(refused(ended())).toBe(false)
    expect(refused(JSON.parse(JSON.stringify(notConnectedState({ ...exampleLook(), reason: 'NO_TERMINAL' }))))).toBe(false)
  })

  it('refuses an unknown key at the top and deep inside', () => {
    expect(refused({ ...live(), note: 'x' })).toBe(true)
    const state = live()
    expect(refused({ ...state, plans: [{ ...plan(state), body: 'his words' }] })).toBe(true)
    expect(refused({ ...state, risk: { ...(state.risk as object), reason: 'x' } })).toBe(true)
  })

  it('refuses a sentence in an enum field, and a figure outside its pattern', () => {
    const state = live()
    expect(refused({ ...state, connection: { state: 'watching the market', last_read_at: null } })).toBe(true)
    expect(refused({ ...state, plans: [{ ...plan(state), side: 'long' }] })).toBe(true)
    expect(refused({ ...state, account: { ...(state.account as object), balance: '10,134.20' } })).toBe(true)
    expect(refused({ ...state, account: { ...(state.account as object), balance: '10134.2' } })).toBe(true)
    expect(refused({ ...state, account: { ...(state.account as object), balance: 10134.2 } })).toBe(true)
    expect(refused({ ...state, written_at: '2026-12-09T10:12:05Z' })).toBe(true)
    expect(refused({ ...state, written_at_broker: '2026-12-09T12:12:05' })).toBe(true)
    expect(refused({ ...state, account: { ...(state.account as object), type: 'SIM' } })).toBe(true)
  })

  it('an ENDED file cannot carry a figure: its header alone', () => {
    const state = ended()
    const figures = live()
    for (const part of ['clock', 'connection', 'quote', 'forming_bar', 'bars', 'day', 'risk', 'plans', 'positions', 'trades_today', 'levels', 'signals', 'day_calls', 'news']) {
      expect(refused({ ...state, [part]: figures[part] }), part).toBe(true)
    }
    expect(refused({ ...state, account: figures.account })).toBe(true)
    expect(refused({ ...state, symbol: figures.symbol })).toBe(true)
    expect(refused({ ...state, status_reason: 'NO_TERMINAL' })).toBe(true)
  })

  it('NOT_CONNECTED cannot carry what only MetaTrader says now', () => {
    const state = JSON.parse(JSON.stringify(notConnectedState({ ...exampleLook(), reason: 'NO_CONNECTOR' }))) as Record<string, unknown>
    const figures = live()
    for (const part of ['account', 'risk', 'positions', 'quote', 'forming_bar']) expect(refused({ ...state, [part]: figures[part] }), part).toBe(true)
  })

  // The live check of 2026-12-16 (D-1203): his two US500 legs, `DEAL:369964692`, refused the whole file all broker day.
  it('takes a pyramid’s legs as the journal names them, connected or not — and refuses what the journal refuses', () => {
    const look = exampleLook()
    const [first] = look.trades
    if (first === undefined) throw new Error('the example has a trade')
    const leg = (ref: string, legIndex: number) => ({ ...first, ref, pyramidId: 'DEAL:369964692', legIndex })
    const facts = { ...look, trades: [leg('T-NPDHD', 1), leg('T-DA65N', 2)] }
    expect(refused(JSON.parse(JSON.stringify(liveState(facts))))).toBe(false)
    expect(refused(JSON.parse(JSON.stringify(notConnectedState({ ...facts, reason: 'NO_TERMINAL' }))))).toBe(false)
    const state = JSON.parse(JSON.stringify(liveState(facts))) as Record<string, unknown>
    const trade = (state.trades_today as Record<string, unknown>[])[0] ?? {}
    for (const wrong of [{ pyramid: 'pyramid-1' }, { pyramid: 'DEAL:0' }, { leg: 0 }, { leg: 100 }]) {
      expect(refused({ ...state, trades_today: [{ ...trade, ...wrong }] }), JSON.stringify(wrong)).toBe(true)
    }
  })

  it('takes a news release the calendar gives with no name', () => {
    const look = exampleLook()
    const [event] = look.news.events
    if (event === undefined) throw new Error('the example has a release')
    const facts = { ...look, news: { ...look.news, events: [{ ...event, name: '' }] } }
    expect(refused(JSON.parse(JSON.stringify(liveState(facts))))).toBe(false)
    expect(refused(JSON.parse(JSON.stringify(notConnectedState({ ...facts, reason: 'NO_CONNECTOR' }))))).toBe(false)
  })

  it('keeps one order of keys, the plan’s', () => {
    expect(STATE_KEYS).toEqual([
      'format', 'schema', 'mode', 'status', 'status_reason', 'written_at', 'written_at_broker', 'clock', 'connection', 'account', 'symbol',
      'quote', 'forming_bar', 'bars', 'day', 'risk', 'plans', 'positions', 'trades_today', 'levels', 'signals', 'day_calls', 'news',
    ])
  })

  it('names the folder’s files exactly', () => {
    expect(['state_53270668_XAUUSD.json', 'state_1_US30.json', 'state_123456789012345678_EUR.USD.json'].every((name) => STATE_FILE.test(name))).toBe(true)
    expect(['state_053270668_XAUUSD.json', 'state_1_xauusd.json', 'state_1_XAUUSD.json.tmp', '../state_1_X.json', 'state_1_.json', 'bars_1_X.csv'].some((name) => STATE_FILE.test(name))).toBe(false)
    expect(BARS_FILE.test('bars_53270668_XAUUSD.csv')).toBe(true)
    expect(['bars_53270668_XAUUSD.csv.tmp', 'bars_0_X.csv', 'state_1_X.json'].some((name) => BARS_FILE.test(name))).toBe(false)
  })
})
