import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path, { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { ROOT } from '../../shared/source-files.ts'
import { brokerUnix, writeBarDay, type BarDay } from '../test-support/bar-day.ts'
import { startTestReplay, type TestReplay } from '../test-support/replay.ts'

/**
 * **The SIM journal's clock is the replay's, and only the SIM journal's** (D-735) — a real `node` started as `pnpm sim`
 * starts the journal, with and without the preload, against a real replay.
 */
const PRELOAD = pathToFileURL(join(ROOT, 'server', 'sim', 'sim-time.ts')).href
const PROBE = [
  'const now = Date.now()',
  'console.log(JSON.stringify({ now, made: new Date().getTime(), given: new Date(0).getTime(),',
  "  parsed: Date.parse('2026-01-01T00:00:00Z'), isDate: new Date() instanceof Date, called: typeof Date() }))",
].join('\n')

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-sim-time-'))
/** A SIM journal's own paths and a port of its own, so its refusals let it load (D-734). */
const OWN: NodeJS.ProcessEnv = {
  HAMRAH_DATA_ROOT: path.join(scratch, 'journal'), PORT: '8791',
  HAMRAH_RECORDER_FOLDER: path.join(scratch, 'mt5'), HAMRAH_EXEC_FOLDER: path.join(scratch, 'mt5', 'exec'),
}

const run = (env: NodeJS.ProcessEnv, preload: boolean): { status: number | null; stdout: string; stderr: string } => {
  const result = spawnSync(process.execPath, [...(preload ? ['--import', PRELOAD] : []), '--input-type=module', '-e', PROBE], {
    cwd: ROOT, env: { ...process.env, ...OWN, ...env }, encoding: 'utf8', windowsHide: true,
  })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

describe('the SIM clock preload', () => {
  let day: BarDay
  let replay: TestReplay

  beforeAll(async () => {
    day = writeBarDay([{ time: brokerUnix('2025-03-12T01:05:00'), open: 290_000, high: 290_100, low: 289_900, close: 290_050, spread: 16 }], '2025-03-12', { offsetMinutes: 120 })
    replay = await startTestReplay({ config: day.config })
  })
  afterAll(async () => { await replay.close(); day.remove(); fs.rmSync(scratch, { recursive: true, force: true }) })

  it('makes now the replay’s T less the broker’s offset, and leaves every other use of Date alone', async () => {
    const { t } = await replay.control({ op: 'step' })
    const out = run({ HAMRAH_INSTANCE: 'SIM', HAMRAH_CONNECTOR_URL: replay.url }, true)
    expect(out.stderr).toBe('')
    const probe = JSON.parse(out.stdout) as Record<string, unknown>
    expect(probe).toEqual({
      now: (t - 120 * 60) * 1000, made: (t - 120 * 60) * 1000, given: 0,
      parsed: Date.parse('2026-01-01T00:00:00Z'), isDate: true, called: 'string',
    })
    expect(t).toBe(brokerUnix('2025-03-12T01:05:00'))
  })

  it('without it, now is the real clock — so it is the preload that puts the journal on the played day', () => {
    const before = Date.now()
    const probe = JSON.parse(run({ HAMRAH_INSTANCE: 'SIM', HAMRAH_CONNECTOR_URL: replay.url }, false).stdout) as { now: number }
    expect(probe.now).toBeGreaterThanOrEqual(before)
  })

  it('refuses to load outside SIM, so WORK’s clock can never be moved by it', () => {
    const out = run({ HAMRAH_INSTANCE: '', HAMRAH_CONNECTOR_URL: replay.url }, true)
    expect(out.status).not.toBe(0)
    expect(out.stderr).toMatch(/only the SIM journal \(HAMRAH_INSTANCE=SIM\) may load it/)
  })

  it('refuses before its first read when the start could reach his journal — his connector is never asked', () => {
    const out = run({ HAMRAH_INSTANCE: 'SIM', HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:18813' }, true)
    expect(out.status).not.toBe(0)
    expect(out.stderr).toMatch(/hamrah SIM refused to start:\r?\n {2}- HAMRAH_CONNECTOR_URL http:\/\/127\.0\.0\.1:18813 is not the replay's own port/)
    expect(out.stderr).not.toMatch(/gave no clock/)
  })

  it('refuses to start when the replay gives no clock', () => {
    const out = run({ HAMRAH_INSTANCE: 'SIM', HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:9' }, true)
    expect(out.status).not.toBe(0)
    expect(out.stderr).toMatch(/hamrah SIM refused to start: the replay at http:\/\/127\.0\.0\.1:9 gave no clock/)
  })
})
