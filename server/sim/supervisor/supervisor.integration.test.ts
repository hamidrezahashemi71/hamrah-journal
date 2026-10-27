import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, afterEach, describe, expect, it } from 'vitest'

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

const rows: BarRow[] = Array.from({ length: 30 }, (_, index) => {
  const open = 400_000 + index * 10
  return { time: brokerUnix('2025-03-12T01:05:00') + index * 60, open, high: open + 50, low: open - 50, close: open + 5 }
})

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

function supervise(root: string, deadlineMs?: number): SimSupervisor {
  const workDataRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-supervised-work-'))
  scratch.push(workDataRoot)
  const supervisor = createSimSupervisor({ root, workDataRoot, env: process.env, client: 'none', ...(deadlineMs === undefined ? {} : { deadlineMs }) })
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
