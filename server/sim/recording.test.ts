import { describe, expect, it } from 'vitest'

import { DEALS } from '../test-support/deals-snapshot.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import {
  clockOf, identityLeaks, identityOf, normalised, offsetFloorMs, readOnce, readRecording, SIM_IDENTITY, toFixture, writeRecording, type Exchange,
} from './recording.ts'

const HOST_MS = 1_791_302_584_000
const exchange = (seq: number, path: string, body: unknown, query = ''): Exchange => ({
  v: 1, seq, path, query, status: 200, body: JSON.stringify(body), sent_host_ms: HOST_MS, received_host_ms: HOST_MS + 40, clock_unix: 1_791_313_384,
})

const { number: LOGIN, server: SERVER, company: COMPANY } = SNAPSHOT.account
const IDENTITY = { login: LOGIN, server: SERVER, company: COMPANY, terminal: SNAPSHOT.terminal.name }
const recording = (): Exchange[] => [
  exchange(0, '/snapshot', SNAPSHOT),
  exchange(1, '/deals', { ...DEALS, account: { ...DEALS.account, number: LOGIN } }),
  exchange(2, '/recorder-events', {
    files: [{ name: `events-${String(LOGIN)}-20261023.csv`, text: `#hamrah-events v1\nv1,POSITION,1791459962000,${String(LOGIN)},386788801,0,XAUUSD,4120.43,0.00\n` }],
  }, `?account=${String(LOGIN)}`),
  // A ticket that merely contains the login's digits is not the login.
  exchange(3, '/deals', { ...DEALS, account: { ...DEALS.account, number: LOGIN }, deals: [{ ...DEALS.deals[0], ticket: `DEAL:9${String(LOGIN)}9` }] }),
]
const shoutedLog = (seq: number): Exchange => exchange(seq, '/terminal-log', { state: 'present', lines: ['ALPARI connected'] })

describe('toFixture — the committed copy carries no broker identity (SIM-C12, C2)', () => {
  it('replaces the login, server and company everywhere — bodies, queries, the recorder’s file names', () => {
    const fixture = toFixture(recording())
    const text = writeRecording(fixture)
    expect(identityLeaks(fixture, IDENTITY)).toEqual([])
    expect(text).not.toMatch(new RegExp(`(?<![0-9])${String(LOGIN)}(?![0-9])`))
    expect(identityOf(fixture)).toEqual(SIM_IDENTITY)
    expect(fixture[2]?.query).toBe(`?account=${String(SIM_IDENTITY.login)}`)
    expect(fixture[2]?.body).toContain(`events-${String(SIM_IDENTITY.login)}-20261023.csv`)
    expect(fixture[3]?.body).toContain(`9${String(LOGIN)}9`)
  })

  it('round-trips through the file format', () => {
    expect(readRecording(writeRecording(toFixture(recording())))).toEqual(toFixture(recording()))
  })

  it('replaces the terminal’s name, and catches the brand spelt another way that replacing would miss', () => {
    const branded = { ...SNAPSHOT, terminal: { ...SNAPSHOT.terminal, name: 'Alpari MetaTrader 5' } }
    const fixture = toFixture([exchange(0, '/snapshot', branded), ...recording().slice(1)])
    expect(fixture[0]?.body).toContain('"SIM Terminal"')
    expect(identityLeaks([...fixture, shoutedLog(9)], { ...IDENTITY, terminal: 'Alpari MetaTrader 5' })).toEqual(['9:body'])
    expect(() => toFixture([...recording(), shoutedLog(9)])).toThrow(/survives anonymising at 9:body/)
  })

  it('refuses a recording that names a second account anywhere one is named (SIM-C13)', () => {
    const quote = { symbol: 'XAUUSD', price_scale: 100, bid_scaled: 1, ask_scaled: 2, quote_time: 1_791_313_384, account_login: LOGIN + 1, server: SERVER }
    expect(() => toFixture([...recording(), exchange(9, '/quote', quote)])).toThrow(/9 name another account/)
    const events = { files: [{ name: `events-${String(LOGIN + 1)}-20261023.csv`, text: '#hamrah-events v1\n' }] }
    expect(() => toFixture([...recording(), exchange(9, '/recorder-events', events)])).toThrow(/9 name another account/)
  })

  it('refuses a 200 it cannot read, rather than passing it as nobody’s', () => {
    expect(() => toFixture([...recording(), exchange(9, '/quote', { note: 'not a quote' })])).toThrow(/9 \(\/quote\) does not parse/)
  })

  it('refuses a recording that names a second account (SIM-C13)', () => {
    const other = { account: { number: LOGIN + 1, currency: 'USD', balance_minor: 1, equity_minor: 1 }, positions: [] }
    expect(() => toFixture([...recording(), exchange(9, '/live', other)])).toThrow(/9 name another account/)
    expect(() => toFixture([...recording(), exchange(9, '/deals', { ...DEALS, account: { ...DEALS.account, number: LOGIN, server: 'Other-Server' } })]))
      .toThrow(/name another account/)
  })

  it('refuses a recording with an exchange that has no clock', () => {
    expect(() => toFixture([...recording(), { ...exchange(4, '/live', {}), clock_unix: null }])).toThrow(/no clock/)
  })

  it('names where an identity survives', () => {
    expect(identityLeaks(recording(), IDENTITY)).toEqual(['0:body', '1:body', '2:query', '2:body', '3:body'])
  })
})

describe('normalised — only SIM-C10’s volatile fields', () => {
  it('zeroes the clock samples’ host instant and the terminal build, and nothing else', () => {
    const later = { ...DEALS, clock: { samples: DEALS.clock.samples.map((one) => ({ ...one, host_unix_ms: one.host_unix_ms + 7 })), recheck: DEALS.clock.recheck } }
    expect(normalised('/deals', JSON.stringify(later))).toEqual(normalised('/deals', JSON.stringify(DEALS)))
    expect(normalised('/deals', JSON.stringify({ ...DEALS, withheld_times: [1] }))).not.toEqual(normalised('/deals', JSON.stringify(DEALS)))
    const rebuilt = { ...SNAPSHOT, terminal: { ...SNAPSHOT.terminal, build: SNAPSHOT.terminal.build + 1 } }
    expect(normalised('/snapshot', JSON.stringify(rebuilt))).toEqual(normalised('/snapshot', JSON.stringify(SNAPSHOT)))
  })

  it('does not care how the JSON was spaced', () => {
    expect(normalised('/live', '{"a": 1, "b": [2, 3]}')).toEqual(normalised('/live', '{"a":1,"b":[2,3]}'))
  })
})

describe('the recording’s clock', () => {
  it('a quote bounds the broker offset from below: its time less the host instant it arrived by', () => {
    const quote = { ...exchange(0, '/quote', { symbol: 'XAUUSD', price_scale: 100, bid_scaled: 1, ask_scaled: 2, quote_time: 1_791_313_384, account_login: 1, server: 'S' }) }
    expect(offsetFloorMs(quote)).toBe(1_791_313_384_000 - (HOST_MS + 40))
  })

  it('the deals’ clock samples bound it by the largest of their own pairs', () => {
    expect(offsetFloorMs(exchange(0, '/deals', DEALS))).toBe(Math.max(
      1_791_313_382_000 - 1_791_302_584_123, 1_791_313_384_000 - 1_791_302_584_123, 1_791_313_385_000 - 1_791_302_585_624,
    ))
  })

  it('bounds nothing from another endpoint or an error answer', () => {
    expect(offsetFloorMs(exchange(0, '/snapshot', SNAPSHOT))).toBeNull()
    expect(offsetFloorMs({ ...exchange(0, '/quote', {}), status: 503 })).toBeNull()
  })

  it('rounds the arrival up, so an answer is never before what it showed', () => {
    expect(clockOf(1_000, 0)).toBe(1)
    expect(clockOf(1_001, 0)).toBe(2)
  })
})

it('reads with a GET and the journal’s redirect rule, and nothing else', async () => {
  const seen: RequestInit[] = []
  const fake: typeof fetch = (_input, init) => { seen.push(init ?? {}); return Promise.resolve(new Response('{}', { status: 200 })) }
  const read = await readOnce(fake, 'http://127.0.0.1:1/', { seq: 0, path: '/live', query: '' }, () => HOST_MS)
  expect(seen.map((init) => [init.method, init.redirect])).toEqual([['GET', 'error']])
  expect(read).toMatchObject({ path: '/live', status: 200, body: '{}', clock_unix: null })
})
