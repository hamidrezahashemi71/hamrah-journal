import { describe, expect, it } from 'vitest'

import { expiryFileOf, formatExpiryModes, MAX_EXPIRY_SYMBOLS, parseExpiryModes, type ExpiryKind } from './expiry-report.ts'
import {
  ackNameOf, ackFileOf, execIdOf, formatAck, formatHeartbeat, formatRequest, heartbeatFileOf, lotsTextOf, priceTextOf, requestFileOf, type Ack, type ExecRequest,
} from './protocol.ts'
import { parseAck, parseHeartbeat, parseRequest } from './protocol-read.ts'

/**
 * **The contract EXEC-2's EA follows** (spec §3, D-704). Every file round-trips; anything else — a prefix, a key it
 * does not know, a key twice, a value out of its alphabet — is absent, never a status.
 */
const TOKEN = 'h4mr4h-t0ken-0123456789'
const PLACE: ExecRequest = {
  op: 'PLACE', id: 'k3f9x2ab', plan: '0c4d6b1e-9a3d-4f61-8e2a-5b7f0c1e7f20', login: 96_440, symbol: 'XAUUSD', side: 'BUY',
  entry: '4092.35', sl: '4087.50', tp: '4097.00', lots: '0.19', expires_broker: '2026-10-22T12:52:00', cancel: null, created_broker: '2026-10-22T11:52:04', token: TOKEN,
}
const PRICED: ExecRequest = { ...PLACE, cancel: { price: '4101.20', when: 'GE' } }
const CANCEL: ExecRequest = { op: 'CANCEL', id: 'c0ffee00', target: 'k3f9x2ab', login: 96_440, created_broker: '2026-10-22T12:01:00', token: TOKEN, reason: 'OWNER' }
const CANCEL_ALL: ExecRequest = { op: 'CANCEL_ALL', id: 'c0ffee01', login: 96_440, created_broker: '2026-10-22T12:02:00', token: TOKEN, reason: 'GATE_R29' }
const blank: Omit<Ack, 'id' | 'status' | 'at_broker'> = { order: null, position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null }
const PLACED: Ack = { ...blank, id: 'k3f9x2ab', status: 'PLACED', at_broker: '2026-10-22T11:52:05', order: '385816903', type: 'BUY_LIMIT', price: '4092.35', sl: '4087.50', tp: '4097.00', lots: '0.19', code: 10_009 }

describe('a request', () => {
  it('is the spec’s lines, in one order, ended by end=1 — and reads back as itself', () => {
    expect(formatRequest(PLACE)).toBe([
      'v=1', 'op=PLACE', 'id=k3f9x2ab', `plan=${'0c4d6b1e-9a3d-4f61-8e2a-5b7f0c1e7f20'}`, 'login=96440', 'symbol=XAUUSD', 'side=BUY',
      'entry=4092.35', 'sl=4087.50', 'tp=4097.00', 'lots=0.19', 'expires_broker=2026-10-22T12:52:00', 'created_broker=2026-10-22T11:52:04',
      `token=${TOKEN}`, 'end=1', '',
    ].join('\n'))
    for (const request of [PLACE, CANCEL, CANCEL_ALL]) expect(parseRequest(formatRequest(request))).toEqual(request)
  })

  it('a CANCEL names its order; a CANCEL_ALL names none', () => {
    expect(formatRequest(CANCEL)).toContain('\ntarget=k3f9x2ab\n')
    expect(formatRequest(CANCEL_ALL)).not.toContain('target=')
    expect(parseRequest(formatRequest(CANCEL_ALL).replace('reason=', 'target=k3f9x2ab\nreason='))).toBeNull()
  })

  it('every prefix of a file is absent — a file read mid-write is never a request', () => {
    const text = formatRequest(PLACE)
    for (let end = 0; end < text.length; end += 1) expect(parseRequest(text.slice(0, end))).toBeNull()
  })

  it('is absent with an unknown key, a key twice, a value out of its alphabet, a missing key or another version', () => {
    const text = formatRequest(PLACE)
    expect(parseRequest(text.replace('side=BUY\n', 'side=BUY\nmagic=1\n'))).toBeNull()
    expect(parseRequest(text.replace('side=BUY\n', 'side=BUY\nside=SELL\n'))).toBeNull()
    expect(parseRequest(text.replace('side=BUY', 'side=MARKET'))).toBeNull()
    expect(parseRequest(text.replace('entry=4092.35', 'entry=4092,35'))).toBeNull()
    expect(parseRequest(text.replace('lots=0.19\n', ''))).toBeNull()
    expect(parseRequest(text.replace('v=1', 'v=2'))).toBeNull()
    expect(parseRequest(text.replaceAll('\n', '\r\n'))).toBeNull()
  })
})

describe('a PLACE with a price cancel (UX-10C, D-1016)', () => {
  it('carries both keys after the expiry — 15 keys — and reads back as itself', () => {
    const text = formatRequest(PRICED)
    expect(text).toContain('\nexpires_broker=2026-10-22T12:52:00\ncancel_price=4101.20\ncancel_when=GE\ncreated_broker=')
    expect(text.split('\n').filter((line) => line !== '' && !line.startsWith('v=') && line !== 'end=1')).toHaveLength(15)
    expect(parseRequest(text)).toEqual(PRICED)
    expect(parseRequest(formatRequest({ ...PLACE, cancel: { price: '4080', when: 'LE' } }))).toEqual({ ...PLACE, cancel: { price: '4080', when: 'LE' } })
  })

  it('one of the two keys alone (14) is no request, on either side of the pair (M2)', () => {
    const text = formatRequest(PRICED)
    expect(parseRequest(text.replace('cancel_price=4101.20\n', ''))).toBeNull()
    expect(parseRequest(text.replace('cancel_when=GE\n', ''))).toBeNull()
  })

  it('is absent with a side it does not know, a price out of its alphabet, or the keys on a cancel', () => {
    const text = formatRequest(PRICED)
    for (const bad of ['cancel_when=EQ', 'cancel_when=ge', 'cancel_when=GT']) expect(parseRequest(text.replace('cancel_when=GE', bad))).toBeNull()
    for (const bad of ['cancel_price=-4101.20', 'cancel_price=4101,20', 'cancel_price=.5', 'cancel_price=4101.', 'cancel_price=4101.2.0']) {
      expect(parseRequest(text.replace('cancel_price=4101.20', bad))).toBeNull()
    }
    expect(parseRequest(formatRequest(CANCEL).replace('reason=', 'cancel_price=4101.20\ncancel_when=GE\nreason='))).toBeNull()
  })
})

describe('an answer', () => {
  it('round-trips, every status with what it must carry', () => {
    const answers: Ack[] = [
      PLACED,
      { ...PLACED, status: 'WOULD_PLACE', order: null, code: null },
      { ...blank, id: 'k3f9x2ab', status: 'REFUSED', at_broker: '2026-10-22T11:52:05', reason: 'TOO_CLOSE' },
      { ...blank, id: 'k3f9x2ab', status: 'REMOVED', at_broker: '2026-10-22T12:01:01' },
      { ...blank, id: 'k3f9x2ab', status: 'EXPIRED', at_broker: '2026-10-22T12:52:00' },
      { ...blank, id: 'k3f9x2ab', status: 'FILLED', at_broker: '2026-10-22T12:10:00', order: '385816903', position: '385816903' },
    ]
    for (const ack of answers) expect(parseAck(formatAck(ack))).toEqual(ack)
  })

  it('is absent when it is partial, malformed, or says what its status cannot carry', () => {
    const text = formatAck(PLACED)
    for (let end = 0; end < text.length; end += 1) expect(parseAck(text.slice(0, end))).toBeNull()
    expect(parseAck(text.replace('order=385816903\n', ''))).toBeNull() // PLACED with no order
    expect(parseAck(formatAck({ ...blank, id: 'k3f9x2ab', status: 'FILLED', at_broker: '2026-10-22T12:10:00', order: '1' }))).toBeNull() // FILLED with no position
    expect(parseAck(formatAck({ ...blank, id: 'k3f9x2ab', status: 'REFUSED', at_broker: '2026-10-22T11:52:05' }))).toBeNull() // REFUSED with no code
    expect(parseAck(text.replace('status=PLACED', 'status=PLACED\nreason=TOO_CLOSE'))).toBeNull() // a reason on a placed order
    expect(parseAck(text.replace('type=BUY_LIMIT', 'type=BUY'))).toBeNull()
    expect(parseAck(text.replace('order=385816903', 'order=-1'))).toBeNull()
    expect(parseAck(text.replace('status=PLACED', 'status=OPEN'))).toBeNull()
    expect(parseAck('')).toBeNull()
  })

  it('says `cause=PRICE` on a REMOVED the EA made for its price, and nowhere else (UX-10C)', () => {
    const removed: Ack = { ...blank, id: 'k3f9x2ab', status: 'REMOVED', at_broker: '2026-10-22T12:31:07', code: 10_009, cause: 'PRICE' }
    const text = formatAck(removed)
    expect(text).toBe('v=1\nid=k3f9x2ab\nstatus=REMOVED\ncode=10009\ncause=PRICE\nat_broker=2026-10-22T12:31:07\nend=1\n')
    expect(parseAck(text)).toEqual(removed)
    expect(parseAck(text.replace('cause=PRICE', 'cause=TIME'))).toBeNull()
    expect(parseAck(text.replace('cause=PRICE', 'cause=price'))).toBeNull()
    for (const status of ['EXPIRED', 'FILLED', 'PLACED', 'WOULD_PLACE'] as const) {
      expect(parseAck(formatAck({ ...PLACED, position: '1', status, cause: null }))).not.toBeNull() // the same answer reads without it
      expect(parseAck(formatAck({ ...PLACED, position: '1', status, cause: 'PRICE' }))).toBeNull()
    }
    expect(parseAck(formatAck({ ...blank, id: 'k3f9x2ab', status: 'REFUSED', at_broker: '2026-10-22T11:52:05', reason: 'TOO_CLOSE', cause: 'PRICE' }))).toBeNull()
  })

  it('names its file by login, request and sequence — and reads the name back', () => {
    expect(ackFileOf(96_440, 'k3f9x2ab', 3)).toBe('ack-96440-k3f9x2ab-3.txt')
    expect(ackNameOf('ack-96440-k3f9x2ab-3.txt')).toEqual({ login: 96_440, id: 'k3f9x2ab', n: 3 })
    for (const name of ['ack-96440-k3f9x2ab-0.txt', 'ack-96440-K3F9X2AB-1.txt', 'ack-96440-k3f9x2ab-1.txt.tmp', 'req-96440-k3f9x2ab.txt']) expect(ackNameOf(name)).toBeNull()
    expect(requestFileOf(96_440, 'k3f9x2ab')).toBe('req-96440-k3f9x2ab.txt')
    expect(heartbeatFileOf(96_440)).toBe('heartbeat-96440.txt')
  })
})

describe('the heartbeat', () => {
  it('round-trips, and is absent when partial', () => {
    const beat = { login: 96_440, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.00' } as const
    const text = formatHeartbeat(beat, '2026-10-22T11:52:10')
    expect(parseHeartbeat(text)).toEqual(beat)
    expect(parseHeartbeat(text.slice(0, -7))).toBeNull()
    expect(parseHeartbeat(text.replace('mode=DRY_RUN', 'mode=PAPER'))).toBeNull()
  })

  it('reads the simulator’s mode, SIM — and his EA’s two exactly as before (SIM-2, D-744)', () => {
    for (const mode of ['DRY_RUN', 'LIVE', 'SIM'] as const) {
      const beat = { login: 96_440, mode, enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.01' } as const
      const text = formatHeartbeat(beat, '2026-10-22T11:52:10')
      expect(text).toBe(`v=1\nlogin=96440\nmode=${mode}\nenabled=1\ntrade_allowed=1\nmagic=26102201\nversion=1.01\nat_broker=2026-10-22T11:52:10\nend=1\n`)
      expect(parseHeartbeat(text)).toEqual(beat)
    }
    expect(parseHeartbeat(formatHeartbeat({ login: 1, mode: 'SIM', enabled: true, trade_allowed: true, magic: 1, version: '1.00' }, '2026-10-22T11:52:10').replace('mode=SIM', 'mode=sim'))).toBeNull()
  })

  it('reads «Algo Trading» from the EA 1.01, and an older heartbeat without it as not known (WRAP-3-LIVE item 1)', () => {
    const old = 'v=1\nlogin=96440\nmode=LIVE\nenabled=1\nmagic=26102201\nversion=1.00\nat_broker=2026-10-22T11:52:10\nend=1\n'
    expect(parseHeartbeat(old)).toEqual({ login: 96_440, mode: 'LIVE', enabled: true, trade_allowed: null, magic: 26_102_201, version: '1.00' })
    expect(parseHeartbeat(old.replace('enabled=1\n', 'enabled=1\ntrade_allowed=0\n'))?.trade_allowed).toBe(false)
    expect(parseHeartbeat(old.replace('enabled=1\n', 'enabled=1\ntrade_allowed=yes\n'))).toBeNull()
  })
})

describe('the expiry modes (EA 1.02, his Q2)', () => {
  const modes = new Map<string, ExpiryKind>([['XAUUSD', 'SPECIFIED'], ['US30#', 'DAY'], ['EURUSD.r', 'GTC']])

  it('a file of its own, never a heartbeat key — and it round-trips', () => {
    expect(expiryFileOf(96_440)).toBe('expiry-96440.txt')
    const text = formatExpiryModes({ login: 96_440, modes }, '2026-10-22T11:52:10')
    expect(text).toBe('v=1\nlogin=96440\nmodes=XAUUSD:SPECIFIED,US30#:DAY,EURUSD.r:GTC\nat_broker=2026-10-22T11:52:10\nend=1\n')
    expect(parseExpiryModes(text)).toEqual({ login: 96_440, modes })
    for (let end = 0; end < text.length; end += 1) expect(parseExpiryModes(text.slice(0, end))).toBeNull()
  })

  it('is absent with a kind it does not know, a symbol twice, no kind, no symbol, or more symbols than it lists', () => {
    const text = formatExpiryModes({ login: 96_440, modes }, '2026-10-22T11:52:10')
    expect(parseExpiryModes(text.replace('US30#:DAY', 'US30#:WEEK'))).toBeNull()
    expect(parseExpiryModes(text.replace('US30#:DAY', 'XAUUSD:DAY'))).toBeNull()
    expect(parseExpiryModes(text.replace('US30#:DAY', 'US30#'))).toBeNull()
    expect(parseExpiryModes(text.replace('US30#:DAY', ':DAY'))).toBeNull()
    expect(parseExpiryModes(text.replace('modes=', 'modes=,'))).toBeNull()
    const many = new Map(Array.from({ length: MAX_EXPIRY_SYMBOLS + 1 }, (_unused, n) => [`S${String(n)}`, 'GTC' as const]))
    expect(parseExpiryModes(formatExpiryModes({ login: 96_440, modes: many }, '2026-10-22T11:52:10'))).toBeNull()
    many.delete('S0')
    expect(parseExpiryModes(formatExpiryModes({ login: 96_440, modes: many }, '2026-10-22T11:52:10'))?.modes.size).toBe(MAX_EXPIRY_SYMBOLS)
  })
})

describe('the id and the numbers', () => {
  it('an id is eight base-36 characters from the bytes given', () => {
    const id = execIdOf(Uint8Array.from([0, 35, 36, 71, 255, 10, 200, 99]))
    expect(id).toBe('0z0z3akr')
    expect(id).toMatch(/^[0-9a-z]{8}$/)
    expect(() => execIdOf(new Uint8Array(4))).toThrow()
  })

  it('prices at the instrument’s own digits, lots from hundredths — integer arithmetic only', () => {
    expect(priceTextOf(409_235, 100)).toBe('4092.35')
    expect(priceTextOf(4_408_250, 100)).toBe('44082.50')
    expect(priceTextOf(117_045, 100_000)).toBe('1.17045')
    expect(lotsTextOf(19)).toBe('0.19')
    expect(lotsTextOf(100)).toBe('1.00')
  })
})
