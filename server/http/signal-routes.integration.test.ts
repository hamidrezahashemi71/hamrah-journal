import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DayContextsView } from '../../shared/schemas/day-context.ts'
import type { SignalReading, SignalsDayView } from '../../shared/schemas/signal.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { addContextProposal, getContextProposal } from '../repository/context-proposals.ts'
import { listAllDayContexts } from '../repository/day-contexts.ts'
import { addSignal } from '../repository/signals.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { dayContextRoutes } from './day-context-routes.ts'
import { signalRoutes } from './signal-routes.ts'

/**
 * **SIG-A over http** (D-855, D-856): the shadow list of a day with what the pass last met reading the bars, and the
 * 09:30 proposal riding on CTX-1's view — accepted only by a normal call through CTX-1's own POST, which the proposal
 * never becomes and never replaces.
 */
const LOGIN = 96_938
const NOW = new Date('2026-10-14T08:00:00Z') // 11:00 broker, UTC+3
const DAY = '2026-10-14'

let temp: TempDb
let accountId: string
let reading: SignalReading
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: DAY, offset_minutes: 180, measured_at: '2026-10-14T09:00:00+03:30' })
  reading = 'OK'
})
afterEach(() => { temp.cleanup() })

const signals = () => signalRoutes({ db: temp.db, readingOf: () => reading })
const contexts = () => dayContextRoutes({ db: temp.db, now: () => NOW, newId: () => crypto.randomUUID() })

describe('GET /api/signals/accounts/:id/days/:day', () => {
  it('reads the day\'s signals in minute order, and what the pass last met', async () => {
    const minute = (hour: number, at: number): number => Date.UTC(2026, 9, 14, hour, at) / 1000
    const signal = (time: number) => ({
      id: testId('signal'), account_id: accountId, symbol: 'XAUUSD', signal_time: time, broker_day: DAY, side: 'LONG' as const,
      e1_scaled: 416_181, sl_scaled: 415_524, tp_scaled: 417_495, atr_scaled: 657, price_scale: 100, broker_offset_minutes: 180,
      context_in_force: 'NONE' as const, news_blocked: null, status: 'SHADOW' as const, detected_at: '2026-10-14T10:53:05+03:30',
    })
    addSignal(temp.db, signal(minute(12, 45)))
    addSignal(temp.db, signal(minute(10, 51)))
    reading = 'OLD_CONNECTOR'
    const view = (await (await signals().request(`/accounts/${accountId}/days/${DAY}`)).json()) as SignalsDayView
    expect(view.signals.map((row) => row.signal_time)).toEqual([minute(10, 51), minute(12, 45)])
    expect(view.reading).toBe('OLD_CONNECTOR')
  })

  it('is 404 for an account it does not hold, and writes nothing on any request', async () => {
    expect((await signals().request(`/accounts/${testId('ghost')}/days/${DAY}`)).status).toBe(404)
    expect((await signals().request(`/accounts/${accountId}/days/${DAY}`, { method: 'POST' })).status).toBe(404)
  })
})

describe('the 09:30 proposal on CTX-1\'s view, and its one-click accept', () => {
  beforeEach(() => {
    addContextProposal(temp.db, { id: testId('proposal'), account_id: accountId, broker_day: DAY, symbol: 'XAUUSD', label: 'UP', ratio_bp: 7_712, move_atr_hundredths: 1_190, m5_bars: 101, computed_at: '2026-10-14T10:00:04+03:30' })
  })

  it('rides on the day\'s view and is not a call: the day has no context until he makes one', async () => {
    const view = (await (await contexts().request(`/accounts/${accountId}/days/${DAY}`)).json()) as DayContextsView
    expect(view.proposal).toMatchObject({ label: 'UP', ratio_bp: 7_712, move_atr_hundredths: 1_190 })
    expect(view.rows).toEqual([])
  })

  it('accepted, is a normal call — the context in force — and the proposal stays as it was', async () => {
    const before = getContextProposal(temp.db, accountId, DAY)
    const response = await contexts().request(`/accounts/${accountId}/days/${DAY}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ context: 'UP', note: '', source: 'PROPOSAL' }),
    })
    expect(response.status).toBe(200)
    const view = (await response.json()) as DayContextsView
    expect(view.rows.map((row) => [row.context, row.note])).toEqual([['UP', '']])
    expect(listAllDayContexts(temp.db)).toHaveLength(1)
    expect(getContextProposal(temp.db, accountId, DAY)).toEqual(before)
  })

  it('is null on a day with none', async () => {
    const view = (await (await contexts().request(`/accounts/${accountId}/days/2026-10-13`)).json()) as DayContextsView
    expect(view.proposal).toBeNull()
  })
})
