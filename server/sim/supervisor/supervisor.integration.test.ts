import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, afterEach, describe, expect, it } from 'vitest'

import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { definitionRow } from '../../repository/define-instrument.ts'
import { DEFAULT_SIM_CONFIG } from '../launch-config.ts'
import { brokerUnix, exportText, SIM_ACCOUNT, SIM_SYMBOL, type BarRow } from '../../test-support/bar-day.ts'
import { freePort, until } from '../../test-support/sim-instance.ts'
import { createSimSupervisor, STOP_GRACE_MS, type SimSupervisor } from './supervisor.ts'

/**
 * **His journal's supervisor, over the real launcher, the real replay and a real SIM journal** (SIM-3, D-750, D-751).
 * Every root a `mkdtemp`, every port the OS's: nothing here can reach `data/`, 8787, 18813 or his `hamrah-sim`.
 * The SIM journal runs with `--client none` (no `dist/` in a test).
 */
const LAUNCH = fileURLToPath(new URL('../launch.ts', import.meta.url))
const scratch: string[] = []
const supervisors: SimSupervisor[] = []

/** Two days of bars, so a day can be changed (SIM-3b): 30 minutes from 01:05 on 2025-03-12 and on 2025-03-13. */
const rows: BarRow[] = ['2025-03-12', '2025-03-13'].flatMap((day) => Array.from({ length: 30 }, (_, index) => {
  const open = 400_000 + index * 10
  return { time: brokerUnix(`${day}T01:05:00`) + index * 60, open, high: open + 50, low: open - 50, close: open + 5 }
}))

async function simRoot(options: { bars?: string } = {}): Promise<{ root: string; journalPort: number; replayPort: number }> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-supervised-'))
  scratch.push(root)
  const bars = options.bars ?? path.join(root, 'XAUUSD_M1.csv')
  if (options.bars === undefined) fs.writeFileSync(bars, exportText(rows), 'ascii')
  const [journalPort, replayPort] = [await freePort(), await freePort()]
  fs.writeFileSync(path.join(root, 'sim.json'), JSON.stringify({
    ...DEFAULT_SIM_CONFIG, bars, day: '2025-03-12', broker_offset_minutes: 120, account: SIM_ACCOUNT, symbol: SIM_SYMBOL,
    ports: { journal: journalPort, replay: replayPort },
  }))
  return { root, journalPort, replayPort }
}

function supervise(root: string, deadlineMs?: number, provedDefinitions?: (symbol: string) => readonly Instrument[]): SimSupervisor {
  const workDataRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-supervised-work-'))
  scratch.push(workDataRoot)
  const supervisor = createSimSupervisor({
    root, workDataRoot, env: process.env, client: 'none', ...(deadlineMs === undefined ? {} : { deadlineMs }), ...(provedDefinitions === undefined ? {} : { provedDefinitions }),
  })
  supervisors.push(supervisor)
  return supervisor
}

/** Whether anything listens on the port now. */
const listening = (port: number): Promise<boolean> => new Promise((resolve) => {
  const socket = net.connect(port, '127.0.0.1')
  socket.once('connect', () => { socket.destroy(); resolve(true) })
  socket.once('error', () => { resolve(false) })
})

afterEach(async () => {
  await Promise.all(supervisors.splice(0).map((one) => one.stop()))
})
afterAll(() => {
  for (const root of scratch) fs.rmSync(root, { recursive: true, force: true })
})

describe('the supervisor runs the simulator as one child', () => {
  it('frames the SIM journal only once it answered as the SIM journal on this root, and a stop ends both processes', async () => {
    const { root, journalPort, replayPort } = await simRoot()
    const supervisor = supervise(root)
    expect((await supervisor.start()).state).toBe('starting')
    const running = await until(() => supervisor.status(), (status) => status.state !== 'starting', 'the engine left starting')
    expect(running).toMatchObject({ state: 'running', page_url: `http://127.0.0.1:${String(journalPort)}`, refusals: [] })
    const health = (await (await fetch(`http://127.0.0.1:${String(journalPort)}/api/health`)).json()) as { instance: string; data_root: string }
    expect(health.instance).toBe('SIM')
    expect(path.resolve(health.data_root).toLowerCase()).toBe(path.join(root, 'journal').toLowerCase())
    // The simulator's journal serves no supervisor: a simulator cannot start a simulator.
    expect((await fetch(`http://127.0.0.1:${String(journalPort)}/api/sim-engine`)).status).toBe(404)

    // Ended by its stdin, well inside the grace — not by the tree kill that follows a launcher that did not listen.
    const asked = Date.now()
    await supervisor.stop()
    expect(Date.now() - asked).toBeLessThan(STOP_GRACE_MS / 2)
    expect(await supervisor.status()).toMatchObject({ state: 'stopped', page_url: null })
    expect(await listening(journalPort)).toBe(false)
    expect(await listening(replayPort)).toBe(false)
  }, 120_000)

  /**
   * UX-7 item 9 (D-841): his trade-proved gold — Alpari, 385735537 on 53196379 — is in the practice account by the first
   * `running`, so the window never shows the simulator without it. Red-proof, against this file alone: no hand-over —
   * this case red. (Made without awaiting it, it still wins the race here, so the ordering is the code's: `status()`
   * awaits it before it says `running`.)
   */
  it('hands his trade-proved definition to the SIM journal before it is framed', async () => {
    const { root, journalPort } = await simRoot()
    const fill = { login: 53_196_379, ticket: 'POSITION:385735537', open_price_scaled: 414_674, close_price_scaled: 415_200, volume_lots_hundredths: 1, profit_minor: 526 }
    const reading = {
      symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 1_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000,
      currency_profit: 'USD', account_currency: 'USD', account_login: 53_196_379, server: 'Alpari-MT5-Demo', tick_value_symmetric: true,
    }
    const gold = definitionRow('0a0a0a0a-0000-4000-8000-00000000000a', 'XAUUSD', { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }, fill, reading, '2026-10-30T13:05:00+03:30')
    const supervisor = supervise(root, undefined, (symbol) => (symbol === 'XAUUSD' ? [gold] : []))
    await supervisor.start()
    await until(() => supervisor.status(), (status) => status.state !== 'starting', 'the engine left starting')

    const api = `http://127.0.0.1:${String(journalPort)}`
    const [practice] = (await (await fetch(`${api}/api/accounts`)).json()) as { id: string }[]
    const rows = (await (await fetch(`${api}/api/accounts/${practice?.id ?? ''}/instruments`)).json()) as Instrument[]
    expect(rows).toMatchObject([{ symbol: 'XAUUSD', value_source: 'MANUAL', value_per_unit_minor: 10_000, fill_login: 53_196_379, fill_ticket: 'POSITION:385735537', spec_server: 'SIM-Server' }])
  }, 120_000)

  /**
   * data-integrity-reviewer, SIM-3a MAJOR: `sim.json` is his to change, and a running engine must never be framed at a
   * port the file names afterwards — his journal's 8787 above all. Here a stranger answers as his journal on that port.
   */
  it('frames the port it started, whatever sim.json says afterwards — and refuses a second engine on the same root', async () => {
    const { root, journalPort } = await simRoot()
    const supervisor = supervise(root)
    await supervisor.start()
    await until(() => supervisor.status(), (status) => status.state === 'running', 'the engine ran')
    const stranger = http.createServer((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ instance: 'WORK', data_root: 'C:\\his\\data' }))
    })
    const strangerPort = await freePort()
    await new Promise<void>((resolve) => { stranger.listen(strangerPort, '127.0.0.1', resolve) })
    try {
      const file = path.join(root, 'sim.json')
      const config = JSON.parse(fs.readFileSync(file, 'utf8')) as { ports: { journal: number } }
      fs.writeFileSync(file, JSON.stringify({ ...config, ports: { ...config.ports, journal: strangerPort } }))
      expect(await supervisor.status()).toMatchObject({ state: 'running', page_url: `http://127.0.0.1:${String(journalPort)}` })

      const second = supervise(root)
      await second.start()
      const refused = await until(() => second.status(), (status) => status.state !== 'starting', 'the second launcher answered')
      expect(refused.state).toBe('refused')
      expect(refused.refusals.join('\n')).toContain('already playing')
    } finally {
      await new Promise<void>((resolve) => { stranger.close(() => { resolve() }) })
    }
  }, 120_000)

  /** «روز بازی» (SIM-3 item 3, D-754): a day restart, not a seek — and a random day starts with its date hidden. */
  it('plays the day he picks, a random one with its date hidden, and refuses a day the file does not hold', async () => {
    const { root, journalPort } = await simRoot()
    const supervisor = supervise(root)
    await supervisor.start()
    await until(() => supervisor.status(), (status) => status.state === 'running', 'the engine ran')
    const clock = async (): Promise<{ t: number; anchor: { hide_dates: boolean } }> =>
      (await (await fetch(`http://127.0.0.1:${String(journalPort)}/api/sim/clock`)).json()) as { t: number; anchor: { hide_dates: boolean } }
    // T is broker-clock seconds (SIM-K1): its UTC getters are the broker's wall clock, as the transport bar reads it.
    const dayOf = (t: number): string => {
      const at = new Date(t * 1000)
      return `${String(at.getUTCFullYear())}-${String(at.getUTCMonth() + 1).padStart(2, '0')}-${String(at.getUTCDate()).padStart(2, '0')}`
    }
    expect(dayOf((await clock()).t)).toBe('2025-03-12')

    expect((await supervisor.playDay({ day: '2025-03-13' })).state).toBe('starting')
    expect(await until(() => supervisor.status(), (status) => status.state === 'running', 'it ran on the 13th')).toMatchObject({ day: '2025-03-13', hidden: false })
    expect(dayOf((await clock()).t)).toBe('2025-03-13')

    await supervisor.playDay({ random: true })
    expect(await until(() => supervisor.status(), (status) => status.state === 'running', 'it ran on a random day')).toMatchObject({ day: null, hidden: true })
    const hidden = await clock()
    expect(hidden.anchor.hide_dates).toBe(true)
    expect(dayOf(hidden.t)).toBe('2025-03-12') // the file's only other day

    await expect(supervisor.playDay({ day: '2025-03-20' })).rejects.toThrow('holds no bar on 2025-03-20')
  }, 180_000)

  /**
   * data-integrity-reviewer, SIM-3b BLOCKER: a day change is a fresh book, but the SIM journal keeps its cards by ticket —
   * so the second day's first position must never carry the first day's number (`Book.number_from`).
   */
  it('never gives a second day’s trade the ticket of the first day’s', async () => {
    const { root, journalPort } = await simRoot()
    const supervisor = supervise(root)
    const trade = async (): Promise<number> => {
      // Paused at 01:00 with the first bar at 01:05: one step brings a forming bar to trade at.
      await fetch(`http://127.0.0.1:${String(journalPort)}/api/sim/clock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'step' }) })
      const answer = (await (await fetch(`http://127.0.0.1:${String(journalPort)}/api/sim/trade`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ side: 'BUY', lots_hundredths: 1, sl_scaled: 390_000, tp_scaled: 0 }),
      })).json()) as { ok: boolean; position?: number; error?: string }
      if (answer.position === undefined) throw new Error(`the trade was refused: ${String(answer.error)}`)
      return answer.position
    }
    await supervisor.start()
    await until(() => supervisor.status(), (status) => status.state === 'running', 'the engine ran')
    const first = await trade()
    await supervisor.playDay({ day: '2025-03-13' })
    await until(() => supervisor.status(), (status) => status.state === 'running', 'it ran on the 13th')
    const second = await trade()
    expect(first).toBe(5_000_001)
    expect(second).not.toBe(first)
    expect(second).toBe(6_000_001)
  }, 180_000)

  it('stops the engine when the window falls silent (D-751)', async () => {
    const { root, journalPort } = await simRoot()
    const supervisor = supervise(root, 4_000)
    await supervisor.start()
    // The window speaks while the engine starts, then falls silent: its last word is the deadline's start.
    const beating = setInterval(() => { supervisor.heartbeat() }, 1_000)
    try {
      await until(() => supervisor.status(), (status) => status.state === 'running', 'the engine ran')
    } finally {
      clearInterval(beating)
    }
    const stopped = await until(() => supervisor.status(), (status) => status.state === 'stopped', 'silence stopped it', 60_000)
    expect(stopped.refusals).toEqual([])
    expect(await listening(journalPort)).toBe(false)
  }, 120_000)

  it('refuses a count of starts it cannot read rather than guess one — a guess could reuse an earlier start’s tickets', async () => {
    const { root } = await simRoot()
    fs.writeFileSync(path.join(root, 'replay-starts.txt'), '')
    const supervisor = supervise(root)
    await supervisor.start()
    const refused = await until(() => supervisor.status(), (status) => status.state !== 'starting', 'the launcher answered')
    expect(refused.state).toBe('refused')
    expect(refused.refusals.join('\n')).toContain('does not hold a count of starts')
  }, 120_000)

  it('says the launcher’s own refusal, sentence for sentence', async () => {
    const { root } = await simRoot({ bars: path.join(os.tmpdir(), 'no-such-hamrah-bars.csv') })
    const supervisor = supervise(root)
    await supervisor.start()
    const refused = await until(() => supervisor.status(), (status) => status.state !== 'starting', 'the launcher answered')
    expect(refused.state).toBe('refused')
    expect(refused.refusals.join('\n')).toContain('no-such-hamrah-bars.csv')
    expect(refused.bars_found).toBe(false)
  }, 120_000)
})

describe('the stdin lifeline', () => {
  /**
   * His journal dying — not stopping, dying, with no code of its own run — must not leave a simulator behind. A stand-in
   * for it holds the launcher's stdin as the supervisor does and is killed outright; both ports must then close.
   *
   * An outcome, not a proof of the lifeline: on Windows libuv puts every child it spawns in a kill-on-close job, so the
   * launcher's tree goes with its parent even without the stdin handlers (red-proof attempted, stayed green, D-750). The
   * lifeline itself is proved by the stop above, which must end inside half the grace.
   */
  it('ends the replay and the SIM journal when the process holding its stdin is killed', async () => {
    const { root, journalPort, replayPort } = await simRoot()
    const holder = spawn(process.execPath, ['-e', [
      `const c = require('node:child_process').spawn(process.execPath, [${JSON.stringify(LAUNCH)}, '--supervised', '--client', 'none'], { stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, HAMRAH_SIM_ROOT: ${JSON.stringify(root)} } })`,
      'setInterval(() => undefined, 60_000)',
    ].join('; ')], { stdio: 'ignore', windowsHide: true })
    try {
      await until(() => listening(journalPort), (up) => up, 'the SIM journal listened')
      expect(await listening(replayPort)).toBe(true)
      holder.kill('SIGKILL')
      await until(async () => [await listening(journalPort), await listening(replayPort)], (ports) => ports.every((up) => !up), 'both ended with their holder', 30_000)
    } finally {
      if (holder.exitCode === null) holder.kill('SIGKILL')
    }
  }, 120_000)
})
