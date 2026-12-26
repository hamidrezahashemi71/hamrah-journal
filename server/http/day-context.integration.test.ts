import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { DayContextsView } from '../../shared/schemas/day-context.ts'
import { localDay } from '../../shared/time.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCard } from '../repository/cards.ts'
import { addContextProposal } from '../repository/context-proposals.ts'
import { listAllDayContexts } from '../repository/day-contexts.ts'
import { addPrepRun } from '../repository/prep.ts'
import { makeAccount, makeCardOfKind, makeResultCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { dayContextRoutes } from './day-context-routes.ts'

/**
 * **«ساختار روز» over http** (CTX-1, D-559). The broker's clock here is UTC+3 and his is Tehran's, UTC+3:30, so at
 * 20:45 UTC the broker is still on the 14th (23:45) while his own day is already the 15th (00:15) — the half hour in
 * which "today" means two different days, and the broker's wins.
 */
const LOGIN = 96_938
const BROKER_LATE = new Date('2026-10-14T20:45:00Z')

let temp: TempDb
let instant: Date

beforeEach(() => {
  temp = makeTempDb()
  instant = BROKER_LATE
})
afterEach(() => { temp.cleanup() })

const routes = () => dayContextRoutes({ db: temp.db, now: () => instant, newId: () => crypto.randomUUID() })
const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

function measuredAccount(): string {
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
  recordOffset(temp.db, { account_id: account.id, login: LOGIN, broker_day: '2026-10-10', offset_minutes: 180, measured_at: '2026-10-10T12:00:00+03:30' })
  return account.id
}

const read = async (id: string, day: string): Promise<DayContextsView> => (await (await routes().request(`/accounts/${id}/days/${day}`)).json()) as DayContextsView

describe('setting the day\'s context', () => {
  it('takes a call for the current broker day, stamped with the server\'s instant, and reads it back', async () => {
    const id = measuredAccount()
    const response = await routes().request(`/accounts/${id}/days/2026-10-14`, json({ context: 'DOWN', note: 'زیر سقف دیروز', source: 'OWNER', symbol: 'XAUUSD' }))
    expect(response.status).toBe(200)
    const view = (await response.json()) as DayContextsView
    expect(view.refused).toBeNull()
    expect(view.rows).toHaveLength(1)
    expect(view.rows[0]).toMatchObject({ day: '2026-10-14', context: 'DOWN', note: 'زیر سقف دیروز' })
    expect(Date.parse(view.rows[0]?.set_at ?? '')).toBe(BROKER_LATE.getTime())
  })

  it('keeps a change as a second call: the earlier one stands, the later is the day\'s', async () => {
    const id = measuredAccount()
    await routes().request(`/accounts/${id}/days/2026-10-14`, json({ context: 'DOWN', note: '', source: 'OWNER', symbol: 'XAUUSD' }))
    instant = new Date(BROKER_LATE.getTime() + 60_000)
    await routes().request(`/accounts/${id}/days/2026-10-14`, json({ context: 'RANGE', note: 'رنج شد', source: 'OWNER', symbol: 'XAUUSD' }))
    expect((await read(id, '2026-10-14')).rows.map((row) => row.context)).toEqual(['DOWN', 'RANGE'])
    expect(listAllDayContexts(temp.db)).toHaveLength(2)
  })

  it('refuses his own day while the broker is still on yesterday — the broker\'s day is the day', async () => {
    const id = measuredAccount()
    const response = await routes().request(`/accounts/${id}/days/2026-10-15`, json({ context: 'UP', note: '', source: 'OWNER', symbol: 'XAUUSD' }))
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ refused: 'NOT_TODAY' })
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('refuses a past day, and says so on the read', async () => {
    const id = measuredAccount()
    expect((await routes().request(`/accounts/${id}/days/2026-10-13`, json({ context: 'UP', note: '', source: 'OWNER', symbol: 'XAUUSD' }))).status).toBe(409)
    expect(await read(id, '2026-10-13')).toEqual({ day: '2026-10-13', rows: [], refused: 'NOT_TODAY', proposal: null, symbols: ['XAUUSD'], several_defined: true })
  })

  it('refuses a call on an account bound to MetaTrader whose clock was never measured — the guard could not read it', async () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
    const today = localDay(instant)
    const response = await routes().request(`/accounts/${account.id}/days/${today}`, json({ context: 'UP', note: '', source: 'OWNER', symbol: 'XAUUSD' }))
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ refused: 'NO_CLOCK' })
    expect((await read(account.id, today)).refused).toBe('NO_CLOCK')
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('takes his own local day for an account bound to no login', async () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: null }))
    const today = localDay(instant)
    expect((await routes().request(`/accounts/${account.id}/days/${today}`, json({ context: 'UP', note: '', source: 'OWNER', symbol: 'XAUUSD' }))).status).toBe(200)
    expect((await read(account.id, today)).rows).toHaveLength(1)
  })

  it.each([
    ['an unknown context', { context: 'SIDEWAYS', note: '', source: 'OWNER', symbol: 'XAUUSD' }],
    ['a note of two lines', { context: 'UP', note: 'a\nb', source: 'OWNER', symbol: 'XAUUSD' }],
    ['a note of 121 characters', { context: 'UP', note: 'x'.repeat(121), source: 'OWNER', symbol: 'XAUUSD' }],
    ['a note left out', { context: 'UP', source: 'OWNER', symbol: 'XAUUSD' }],
    ['no source', { context: 'UP', note: '', symbol: 'XAUUSD' }],
    ['an unknown source', { context: 'UP', note: '', source: 'GUESS', symbol: 'XAUUSD' }],
    ['no symbol', { context: 'UP', note: '', source: 'OWNER' }],
    ['a symbol that is not one', { context: 'UP', note: '', source: 'OWNER', symbol: 'xau usd' }],
    ['a stamp of his own', { context: 'UP', note: '', source: 'OWNER', symbol: 'XAUUSD', set_at: '2026-10-14T08:00:00+03:30' }],
  ])('refuses %s and writes nothing', async (_label, body) => {
    const id = measuredAccount()
    expect((await routes().request(`/accounts/${id}/days/2026-10-14`, json(body))).status).toBe(400)
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('reads today as the broker’s day, never his own, and takes a call for it', async () => {
    const id = measuredAccount()
    await routes().request(`/accounts/${id}/days/2026-10-14`, json({ context: 'UP', note: '', source: 'OWNER', symbol: 'XAUUSD' }))
    const today = (await (await routes().request(`/accounts/${id}/today`)).json()) as DayContextsView
    expect(today).toMatchObject({ day: '2026-10-14', refused: null })
    expect(today.rows.map((row) => row.context)).toEqual(['UP'])
  })

  it('answers 404 for an account that does not exist', async () => {
    expect((await routes().request(`/accounts/${testId('acc')}/days/2026-10-14`)).status).toBe(404)
    expect((await routes().request(`/accounts/${testId('acc')}/days/2026-10-14`, json({ context: 'UP', note: '', source: 'OWNER', symbol: 'XAUUSD' }))).status).toBe(404)
  })
})

/**
 * **Whose call it is** (DAY-SYMBOLS-1, 0095, D-1216, D-1218): every call names a symbol the account defines, and the view
 * lists the day's symbols: what the day names, the day's own first. Every test account defines XAUUSD then US30 and holds
 * no card, so with nothing else said the day is XAUUSD's — the first definition, since `daySymbolFor` is null for two
 * definitions and no card (data-integrity's finding 3).
 */
describe('the symbol a call is about', () => {
  const symbolsOf = async (id: string): Promise<readonly string[]> => (await read(id, '2026-10-14')).symbols
  const prep = (accountId: string, symbol: string) => addPrepRun(temp.db, {
    id: testId(`prep-${symbol}`), account_id: accountId, broker_day: '2026-10-14', symbol, label: 'RANGE', ratio_bp: 4_257, move_atr_hundredths: 801,
    atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: '2026-10-14T09:30:00', imported_at: '2026-10-14T09:31:00+03:30', source: 'indicator', card_id: null,
  }, [])
  const card = (accountId: string, kind: 'TRADE' | 'ANALYSIS', fields: Partial<Card>) => createCard(
    temp.db, makeCardOfKind(accountId, CARD_KINDS[kind], { id: crypto.randomUUID(), day: '2026-10-14', occurred_at: '2026-10-14T11:00:00+03:30', ...fields }), { by: 'owner' },
  )
  const proposal = (accountId: string, symbol: string) => addContextProposal(temp.db, {
    id: testId('prop'), account_id: accountId, broker_day: '2026-10-14', symbol, label: 'UP', ratio_bp: 7_712, move_atr_hundredths: 1_190, m5_bars: 102, computed_at: '2026-10-14T10:00:04+03:30',
  })

  it('is written as posted, and read back on the call', async () => {
    const id = measuredAccount()
    expect((await routes().request(`/accounts/${id}/days/2026-10-14`, json({ context: 'UP', note: '', source: 'OWNER', symbol: 'US30' }))).status).toBe(200)
    expect((await read(id, '2026-10-14')).rows.map((row) => row.symbol)).toEqual(['US30'])
    expect(listAllDayContexts(temp.db).map((row) => row.symbol)).toEqual(['US30'])
  })

  it('the day’s symbol is the first definition when nothing else names one', async () => {
    expect(await symbolsOf(measuredAccount())).toEqual(['XAUUSD'])
  })

  it('the day’s symbol is the latest trade’s, by the 2026-10-28 rule', async () => {
    const id = measuredAccount()
    createCard(temp.db, makeTradeCard(id, { day: '2026-10-14', symbol: 'US30', occurred_at: '2026-10-14T09:00:00+03:30' }), { by: 'owner' })
    expect(await symbolsOf(id)).toEqual(['US30'])
  })

  it('the day’s symbol is its 09:30 proposal’s — unless the account does not define it', async () => {
    const id = measuredAccount()
    proposal(id, 'US30')
    expect(await symbolsOf(id)).toEqual(['US30'])
    const other = createAccount(temp.db, makeAccount({ mt5_account_number: null })).id // one login is one account
    proposal(other, 'EURUSD')
    expect(await symbolsOf(other)).toEqual(['XAUUSD'])
  })

  it('lists every symbol the day names, the proposal’s first: its prep runs, its live cards, its calls', async () => {
    const id = measuredAccount()
    prep(id, 'US30')
    expect(await symbolsOf(id)).toEqual(['US30'])
    prep(id, 'XAUUSD')
    expect(await symbolsOf(id)).toEqual(['US30', 'XAUUSD']) // no proposal, no trade: alphabetically
    proposal(id, 'XAUUSD')
    expect(await symbolsOf(id)).toEqual(['XAUUSD', 'US30'])
  })

  it('keeps a call’s symbol named: the day it was made on lists it', async () => {
    const id = measuredAccount()
    expect((await routes().request(`/accounts/${id}/days/2026-10-14`, json({ context: 'UP', note: '', source: 'OWNER', symbol: 'US30' }))).status).toBe(200)
    expect(await symbolsOf(id)).toEqual(['US30'])
  })

  it('reads an analysis by its analysis symbol, and no binned card, no card of another tab, no symbol the account does not define', async () => {
    const id = measuredAccount()
    card(id, 'TRADE', { symbol: 'US30', deleted_at: '2026-10-14T12:00:00+03:30' })
    card(id, 'ANALYSIS', { analysis_symbol: 'US30', day: '2026-10-13' })
    card(id, 'ANALYSIS', { analysis_symbol: 'EURUSD' })
    expect(await symbolsOf(id)).toEqual(['XAUUSD'])
    card(id, 'ANALYSIS', { analysis_symbol: 'US30' })
    expect(await symbolsOf(id)).toEqual(['US30'])
  })

  it('refuses a call on a symbol the account does not define, and writes nothing', async () => {
    const id = measuredAccount()
    const response = await routes().request(`/accounts/${id}/days/2026-10-14`, json({ context: 'UP', note: '', source: 'OWNER', symbol: 'EURUSD' }))
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'NOT_DEFINED' })
    expect(listAllDayContexts(temp.db)).toEqual([])
  })

  it('an account that defines nothing has no symbol', async () => {
    const id = measuredAccount()
    temp.db.prepare('DELETE FROM instruments WHERE account_id = ?').run(id) // no card names them, so nothing refuses it
    expect(await symbolsOf(id)).toEqual([])
    expect((await read(id, '2026-10-14')).several_defined).toBe(false)
  })

  it('says whether the account defines more than one instrument, whatever the day names (D-1250)', async () => {
    const id = measuredAccount()
    expect(await read(id, '2026-10-14')).toMatchObject({ symbols: ['XAUUSD'], several_defined: true })
    temp.db.prepare("DELETE FROM instruments WHERE account_id = ? AND symbol = 'US30'").run(id)
    expect(await read(id, '2026-10-14')).toMatchObject({ symbols: ['XAUUSD'], several_defined: false })
  })
})

/**
 * «پیشنهاد از آمار» over http (v2, D-563): his closed trades with an R, each in the bucket of the call in force when it
 * was filled — counted, and nothing offered below 20 a bucket. A trade filled before the day's first call is in none.
 */
describe('the v2 suggestion', () => {
  type Answer = Record<'RANGE' | 'AGAINST', { suggested_bp: number | null; n_bucket: number; n_with: number; offered: boolean }>

  it('counts each closed trade by the call in force at its fill, and offers nothing below the gate', async () => {
    const id = measuredAccount()
    const closed = (clock: string) => {
      const trade = createCard(temp.db, makeTradeCard(id, { day: '2026-10-14', occurred_at: `2026-10-14T${clock}+03:30` }), { by: 'owner' })
      createCard(temp.db, makeResultCard(id, { day: '2026-10-14', occurred_at: `2026-10-14T${clock}+03:30`, settles_card_id: trade.id, loss_minor: 942 }), { by: 'owner' })
    }
    closed('08:00:00') // before any call: in no bucket
    instant = new Date('2026-10-14T05:00:00Z') // 08:30 in Tehran, 08:00 at the broker
    await routes().request(`/accounts/${id}/days/2026-10-14`, json({ context: 'UP', note: '', source: 'OWNER', symbol: 'XAUUSD' }))
    closed('09:00:00')
    closed('09:10:00')
    createCard(temp.db, makeTradeCard(id, { day: '2026-10-14', occurred_at: '2026-10-14T09:20:00+03:30' }), { by: 'owner' }) // still open: no R

    const answer = (await (await routes().request(`/accounts/${id}/suggestion`)).json()) as Answer
    expect(answer.RANGE).toMatchObject({ n_bucket: 0, n_with: 2, offered: false })
    expect(answer.AGAINST).toMatchObject({ n_bucket: 0, n_with: 2, offered: false })
  })

  it('answers 404 for an account that does not exist', async () => {
    expect((await routes().request(`/accounts/${testId('acc')}/suggestion`)).status).toBe(404)
  })
})
