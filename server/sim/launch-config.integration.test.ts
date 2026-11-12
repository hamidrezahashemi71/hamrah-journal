import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { brokerUnix, exportText } from '../test-support/bar-day.ts'
import { startTestReplay } from '../test-support/replay.ts'
import { simRefusals } from './instance.ts'
import { DEFAULT_SIM_CONFIG, launchRefusals, readSimConfig, replayConfigOf, rootRefusals, simJournalEnv, simLayout, SimLaunchConfigSchema } from './launch-config.ts'

/**
 * **`pnpm sim`'s two halves agree** (D-739): the replay takes the config the launcher writes it, and the journal the
 * launcher starts is one `simRefusals` lets start — on the default config, with his real APPDATA in the environment.
 */
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-sim-launch-'))
afterAll(() => { fs.rmSync(scratch, { recursive: true, force: true }) })

describe('the launch config', () => {
  it('writes the default on the first run, and reads it back as it was written', () => {
    const layout = simLayout(path.join(scratch, 'first'))
    expect(readSimConfig(layout)).toEqual({ config: DEFAULT_SIM_CONFIG, created: true })
    expect(readSimConfig(layout)).toEqual({ config: DEFAULT_SIM_CONFIG, created: false })
    expect(SimLaunchConfigSchema.parse(DEFAULT_SIM_CONFIG)).toEqual(DEFAULT_SIM_CONFIG)
  })

  it('reads his SIM-1 sim.json — no slippage, no executor limits — with SIM-F6’s 0 and his EA’s own defaults (SIM-2)', () => {
    const layout = simLayout(path.join(scratch, 'sim-1'))
    fs.mkdirSync(layout.root, { recursive: true })
    const sim1: Record<string, unknown> = { ...DEFAULT_SIM_CONFIG }
    delete sim1.slippage_points
    delete sim1.executor
    fs.writeFileSync(layout.config, JSON.stringify(sim1))
    expect(readSimConfig(layout).config).toMatchObject({ slippage_points: 0, executor: { max_lots_hundredths: 20, max_risk_bp: 100, max_pendings: 2 } })
  })

  it('gives the replay a config it starts on', async () => {
    const bars = path.join(scratch, 'XAUUSD_M1.csv')
    fs.writeFileSync(bars, exportText([{ time: brokerUnix('2026-10-21T01:05:00'), open: 402_000, high: 402_100, low: 401_900, close: 402_050, spread: 16 }]), 'ascii')
    const config = path.join(scratch, 'sim-replay.json')
    fs.writeFileSync(config, JSON.stringify(replayConfigOf({ ...DEFAULT_SIM_CONFIG, bars })))
    const replay = await startTestReplay({ config })
    try {
      expect(await replay.clock()).toMatchObject({ symbol: 'XAUUSD', broker_offset_minutes: 180 })
    } finally {
      await replay.close()
    }
  })

  it('starts a journal on its own data root, port, replay and folders — one simRefusals lets start', () => {
    const layout = simLayout(path.join(scratch, 'hamrah-sim'))
    const env = { ...process.env, ...simJournalEnv(layout, DEFAULT_SIM_CONFIG) }
    expect(simRefusals(env, Number(env.PORT), env.HAMRAH_DATA_ROOT ?? '')).toEqual([])
    expect(launchRefusals(layout, DEFAULT_SIM_CONFIG, process.env)).toEqual([])
  })

  it('refuses, before writing anything, a SIM root inside his data/ and a replay on his ports', () => {
    const work = path.join(scratch, 'his-journal', 'data')
    expect(rootRefusals(path.join(work, 'hamrah-sim'), work)).toEqual([expect.stringMatching(/inside his journal's .*\(SIM-D2\)/)])
    expect(rootRefusals(path.join(scratch, 'hamrah-sim'), work)).toEqual([])
    const layout = simLayout(path.join(scratch, 'hamrah-sim'))
    for (const replay of [8787, 18813, DEFAULT_SIM_CONFIG.ports.journal]) {
      const config = { ...DEFAULT_SIM_CONFIG, ports: { ...DEFAULT_SIM_CONFIG.ports, replay } }
      expect(launchRefusals(layout, config, process.env), String(replay)).toContainEqual(expect.stringMatching(/the replay's port/))
    }
    const onHisJournal = { ...DEFAULT_SIM_CONFIG, ports: { ...DEFAULT_SIM_CONFIG.ports, journal: 8787 } }
    expect(launchRefusals(layout, onHisJournal, process.env)).toContainEqual(expect.stringMatching(/port 8787 is his journal's/))
  })

  it('refuses a SIM root, or a SIM journal, inside hamrah-data — his journal after the move, outside this tree (D-973)', () => {
    const his = path.join(scratch, 'hamrah-data')
    const work = path.join(scratch, 'dev', 'data')
    expect(rootRefusals(path.join(his, 'hamrah-sim'), work, [his])).toEqual([`the SIM root ${path.join(his, 'hamrah-sim')} is inside his journal's ${his}; SIM keeps its own folder (SIM-D2)`])
    const layout = simLayout(path.join(his, 'hamrah-sim'))
    expect(launchRefusals(layout, DEFAULT_SIM_CONFIG, process.env, work, [his])).toContainEqual(expect.stringMatching(/is his journal's .*hamrah-data\)/))
  })
})
