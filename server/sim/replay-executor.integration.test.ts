import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { brokerStampIso } from '../../shared/broker-clock.ts'
import { ackFileOf, formatRequest, heartbeatFileOf, requestFileOf, type Ack, type ExecRequest } from '../../shared/executor/protocol.ts'
import { parseAck, parseHeartbeat } from '../../shared/executor/protocol-read.ts'
import { DealsSnapshotSchema } from '../../shared/schemas/deal.ts'
import { TerminalSnapshotSchema } from '../../shared/schemas/terminal.ts'
import { brokerUnix, writeBarDay, type BarDay, type BarRow } from '../test-support/bar-day.ts'
import { startTestReplay, type TestReplay } from '../test-support/replay.ts'
import { lateItems } from './look-ahead.ts'

/**
 * **The EA's double, over the protocol** (SIM-2, SIM-R4, D-744…D-746): requests written as the journal writes them
 * (`formatRequest`) into the replay's exec folder, answers read as the journal reads them (`parseAck`) — PLACED, a
 * CANCEL, a CANCEL_ALL, EXPIRED, MAX_PENDINGS, BAD_TOKEN, STALE by the file's real age, FILLED with its position and
 * the deal and position the journal then reads; the heartbeat; a clock that may not go back once the account traded;
 * and a restart, whose orders are answered REMOVED.
 *
 * Wednesday 2026-10-21 (UTC+3): gold at 4020.00 from 01:05, a dip to a low of 4015.00 in the 01:30 bar.
 */
const LOGIN = 10_000_001
const TOKEN = 'sim-token-0123456789'
const DAY = '2026-10-21'
const at = (hhmm: string): number => brokerUnix(`${DAY}T${hhmm}:00`)
const stamp = brokerStampIso

function rows(): BarRow[] {
  return Array.from({ length: 60 }, (_unused, minute): BarRow => {
    const time = at('01:05') + minute * 60
    if (minute < 25) return { time, open: 402_000, high: 402_050, low: 401_950, close: 402_000, spread: 16 }
    if (minute === 25) return { time, open: 401_700, high: 401_800, low: 401_500, close: 401_600, spread: 16 }
    return { time, open: 401_600, high: 401_650, low: 401_550, close: 401_600, spread: 16 }
  })
}

let day: BarDay
let exec: string
let tokenFile: string
let recorder: string
let replay: TestReplay
let filledPosition = ''

const start = (): Promise<TestReplay> => startTestReplay({ config: day.config }, { recorderFolder: recorder, execFolder: exec, tokenFile })

beforeAll(async () => {
  day = writeBarDay(rows(), DAY)
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-sim-exec-'))
  recorder = path.join(scratch, 'mt5')
  exec = path.join(recorder, 'exec')
  fs.mkdirSync(exec, { recursive: true })
  tokenFile = path.join(scratch, 'executor.json')
  fs.writeFileSync(tokenFile, JSON.stringify({ token: TOKEN }))
  replay = await start()
})
afterAll(async () => {
  await replay.close()
  day.remove()
  fs.rmSync(path.dirname(recorder), { recursive: true, force: true })
})

const now = async (): Promise<number> => (await replay.clock()).t

function send(request: ExecRequest, ageSeconds = 0): void {
  const file = path.join(exec, requestFileOf(LOGIN, request.id))
  fs.writeFileSync(file, formatRequest(request), 'ascii')
  if (ageSeconds > 0) {
    const then = new Date(Date.now() - ageSeconds * 1000)
    fs.utimesSync(file, then, then)
  }
}

async function place(id: string, side: 'BUY' | 'SELL', entry: string, sl: string, tp: string, expires: number, token = TOKEN): Promise<void> {
  send({ op: 'PLACE', id, plan: '00000000-0000-4000-8000-000000000001', login: LOGIN, symbol: 'XAUUSD', side, entry, sl, tp, lots: '0.01', expires_broker: stamp(expires), cancel: null, created_broker: stamp(await now()), token })
}

async function ack(id: string, n = 1): Promise<Ack> {
  const file = path.join(exec, ackFileOf(LOGIN, id, n))
  const deadline = Date.now() + 10_000
  while (!fs.existsSync(file)) {
    if (Date.now() > deadline) throw new Error(`no ${path.basename(file)}`)
    await new Promise((resolve) => { setTimeout(resolve, 100) })
  }
  const answer = parseAck(fs.readFileSync(file, 'ascii'))
  if (answer === null) throw new Error(`${path.basename(file)} does not read as an answer`)
  return answer
}

describe('the EA’s double answers as the EA does', () => {
  it('refuses a request with another token, BAD_TOKEN; places a good one, PLACED with its order', async () => {
    await place('bdtoken1', 'BUY', '4018.00', '4010.00', '4030.00', at('23:00'), 'another-token-0123456')
    expect(await ack('bdtoken1')).toMatchObject({ status: 'REFUSED', reason: 'BAD_TOKEN' })
    await place('placed01', 'BUY', '4018.00', '4010.00', '4030.00', at('23:00'))
    expect(await ack('placed01')).toMatchObject({
      status: 'PLACED', order: '5000001', type: 'BUY_LIMIT', price: '4018.00', sl: '4010.00', tp: '4030.00', lots: '0.01', code: 10009, at_broker: stamp(at('01:05')),
    })
  })

  it('a CANCEL removes its target, answered REMOVED on the target’s id, then on its own', async () => {
    send({ op: 'CANCEL', id: 'cancel01', target: 'placed01', login: LOGIN, created_broker: stamp(await now()), token: TOKEN, reason: 'OWNER' })
    expect(await ack('placed01', 2)).toMatchObject({ status: 'REMOVED', code: 10009 })
    expect(await ack('cancel01')).toMatchObject({ status: 'REMOVED', code: 10009 })
  })

  it('a third pending order is MAX_PENDINGS; CANCEL_ALL removes the two, each on its id', async () => {
    await place('pend0001', 'BUY', '4017.00', '4010.00', '4030.00', at('23:00'))
    await place('pend0002', 'SELL', '4025.00', '4030.00', '4010.00', at('23:00'))
    expect(await ack('pend0001')).toMatchObject({ status: 'PLACED', type: 'BUY_LIMIT' })
    expect(await ack('pend0002')).toMatchObject({ status: 'PLACED', type: 'SELL_LIMIT' })
    await place('pend0003', 'BUY', '4016.00', '4010.00', '4030.00', at('23:00'))
    expect(await ack('pend0003')).toMatchObject({ status: 'REFUSED', reason: 'MAX_PENDINGS' })
    send({ op: 'CANCEL_ALL', id: 'cancall1', login: LOGIN, created_broker: stamp(await now()), token: TOKEN, reason: 'GATE_R29' })
    expect(await ack('pend0001', 2)).toMatchObject({ status: 'REMOVED' })
    expect(await ack('pend0002', 2)).toMatchObject({ status: 'REMOVED' })
    expect(await ack('cancall1')).toMatchObject({ status: 'REMOVED', code: 10009 })
  })

  it('a request written more than 30 s ago — by the file’s real age — is STALE', async () => {
    send({ op: 'PLACE', id: 'stale001', plan: '00000000-0000-4000-8000-000000000001', login: LOGIN, symbol: 'XAUUSD', side: 'BUY', entry: '4018.00', sl: '4010.00', tp: '4030.00', lots: '0.01', expires_broker: stamp(at('23:00')), cancel: null, created_broker: stamp(await now()), token: TOKEN }, 60)
    expect(await ack('stale001')).toMatchObject({ status: 'REFUSED', reason: 'STALE' })
  })

  it('an order not filled by its expiry is EXPIRED at it', async () => {
    await place('expire01', 'BUY', '4016.00', '4010.00', '4030.00', at('01:20'))
    expect(await ack('expire01')).toMatchObject({ status: 'PLACED' })
    await replay.setClock(at('01:21'))
    expect(await ack('expire01', 2)).toMatchObject({ status: 'EXPIRED', code: null, at_broker: stamp(at('01:20')) })
  })

  it('a bar that reaches the entry fills it: FILLED with its position — and the journal reads the deal and the position, nothing after T', async () => {
    await place('filled01', 'BUY', '4016.00', '4010.00', '4030.00', at('23:00'))
    expect(await ack('filled01')).toMatchObject({ status: 'PLACED' })
    await replay.setClock(at('01:31'))
    const filled = await ack('filled01', 2)
    expect(filled).toMatchObject({ status: 'FILLED', at_broker: stamp(at('01:30')) })
    expect(filled.position).toBe(filled.order)
    filledPosition = filled.position ?? ''
    const t = at('01:31')
    const dealsBody = await (await fetch(`${replay.url}/deals?from=${String(t - 86_400)}&to=${String(t + 86_400)}`)).text()
    const deals = DealsSnapshotSchema.parse(JSON.parse(dealsBody))
    expect(deals.deals).toEqual([expect.objectContaining({
      order: Number(filled.order), position_id: Number(filled.position), deal_type: 'BUY', entry: 'IN', price_scaled: 401_600, volume_lots_hundredths: 1,
      profit_minor: 0, commission_minor: 0, broker_time_unix: at('01:30'), reason: 3,
    })])
    expect(deals.opening_orders).toEqual([{ order: Number(filled.order), stop_scaled: 401_000, target_scaled: 403_000 }])
    expect(lateItems({ path: '/deals', status: 200, body: dealsBody }, t)).toEqual([])
    const snapshot = TerminalSnapshotSchema.parse(await (await fetch(`${replay.url}/snapshot`)).json())
    expect(snapshot.positions).toEqual([expect.objectContaining({ ticket: `POSITION:${String(filled.position)}`, direction: 'LONG', entry_scaled: 401_600, stop_scaled: 401_000, target_scaled: 403_000 })])
    // The live read: equity = balance + the floating profit at the bid, 4016.00 → 4016.00 = 0.
    const live = await (await fetch(`${replay.url}/live`)).json() as { account: { balance_minor: number; equity_minor: number } }
    expect(live.account).toMatchObject({ balance_minor: 1_000_000, equity_minor: 1_000_000 })
  })

  it('writes the recorder’s POSITION line for the fill, in its broker day’s events file', () => {
    const text = fs.readFileSync(path.join(recorder, `events-${String(LOGIN)}-20261021.csv`), 'ascii')
    expect(text.split('\r\n')[0]).toBe('#hamrah-events v1')
    expect(text).toMatch(new RegExp(`^v1,POSITION,${String(at('01:30'))}000,${String(LOGIN)},${filledPosition},0,XAUUSD,4010.00,4030.00\\r$`, 'm'))
  })

  it('beats as the EA does, in mode SIM', () => {
    const beat = parseHeartbeat(fs.readFileSync(path.join(exec, heartbeatFileOf(LOGIN)), 'ascii'))
    expect(beat).toEqual({ login: LOGIN, mode: 'SIM', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.01' })
  })

  it('refuses a clock sent back once the account has traded', async () => {
    const answer = await fetch(`${replay.url}/sim/clock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'seek', t: at('01:10') }) })
    expect(answer.status).toBe(400)
    expect(await answer.text()).toMatch(/cannot be sent back/)
  })

  it('a restart answers the orders it had placed REMOVED, and none it had answered again', async () => {
    await place('restart1', 'BUY', '4010.00', '4005.00', '4030.00', at('23:00'))
    expect(await ack('restart1')).toMatchObject({ status: 'PLACED' })
    await replay.close()
    replay = await start()
    expect(await ack('restart1', 2)).toMatchObject({ status: 'REMOVED', code: null })
    expect(fs.existsSync(path.join(exec, ackFileOf(LOGIN, 'filled01', 3)))).toBe(false)
    expect(fs.existsSync(path.join(exec, ackFileOf(LOGIN, 'bdtoken1', 2)))).toBe(false)
  })
})

describe('a day not traded yet, sent back (data-integrity-reviewer, SIM-2a)', () => {
  it('is played again from there: a request is answered at once, and its order meets the bars after it', async () => {
    const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-sim-exec-back-'))
    const folder = path.join(fresh, 'mt5', 'exec')
    fs.mkdirSync(folder, { recursive: true })
    const back = await startTestReplay({ config: day.config }, { recorderFolder: path.join(fresh, 'mt5'), execFolder: folder, tokenFile })
    try {
      await back.setClock(at('01:45'))
      await back.setClock(at('01:20'))
      const write = (request: ExecRequest): void => { fs.writeFileSync(path.join(folder, requestFileOf(LOGIN, request.id)), formatRequest(request), 'ascii') }
      const answer = async (id: string, n = 1): Promise<Ack | null> => {
        const file = path.join(folder, ackFileOf(LOGIN, id, n))
        await expect.poll(() => fs.existsSync(file), { timeout: 10_000 }).toBe(true)
        return parseAck(fs.readFileSync(file, 'ascii'))
      }
      const base = { op: 'PLACE', plan: '00000000-0000-4000-8000-000000000001', login: LOGIN, symbol: 'XAUUSD', side: 'BUY', entry: '4016.00', sl: '4010.00', tp: '4030.00', lots: '0.01', cancel: null, created_broker: stamp(at('01:20')), token: TOKEN } as const
      write({ ...base, id: 'badday01', expires_broker: '2026-02-30T00:00:00' })
      expect(await answer('badday01')).toMatchObject({ status: 'REFUSED', reason: 'BAD_FILE' })
      write({ ...base, id: 'aftback1', expires_broker: stamp(at('23:00')) })
      expect(await answer('aftback1')).toMatchObject({ status: 'PLACED', at_broker: stamp(at('01:20')) })
      expect(parseHeartbeat(fs.readFileSync(path.join(folder, heartbeatFileOf(LOGIN)), 'ascii'))).not.toBeNull()
      expect(fs.readFileSync(path.join(folder, heartbeatFileOf(LOGIN)), 'ascii')).toContain(`at_broker=${stamp(at('01:20'))}`)
      await back.setClock(at('01:31'))
      expect(await answer('aftback1', 2)).toMatchObject({ status: 'FILLED', at_broker: stamp(at('01:30')) })
    } finally {
      await back.close()
      fs.rmSync(fresh, { recursive: true, force: true })
    }
  })
})
