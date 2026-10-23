import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { ROOT } from '../../shared/source-files.ts'
import { brokerUnix, writeBarDay } from '../test-support/bar-day.ts'
import { replayPython, spawnReplay } from './replay-process.ts'

/**
 * **What the replay refuses to start with** (SIM-D5, SIM-D6, D-728), each proved by starting it: the real connector's
 * port, a recorder folder inside MetaTrader's Common folder, and a connector whose MetaTrader5 is not the simulated
 * terminal. The Common folder here is under a temporary APPDATA — his real one is never named.
 */

const scratch = mkdtempSync(join(tmpdir(), 'hamrah-sim-refusals-'))
const day = writeBarDay([{ time: brokerUnix('2026-10-21T01:05:00'), open: 402_000, high: 402_100, low: 401_900, close: 402_050, spread: 16 }], '2026-10-21')
afterAll(() => { day.remove(); rmSync(scratch, { recursive: true, force: true }) })

const refusal = async (options: Parameters<typeof spawnReplay>[0]): Promise<string> => {
  try {
    const { child } = await spawnReplay(options)
    child.kill()
    return 'it started'
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

describe('the replay refuses to start', () => {
  it('on port 18813, the real connector’s (SIM-D5)', async () => {
    expect(await refusal({ source: { config: day.config }, recorderFolder: join(scratch, 'own'), port: 18813 }))
      .toMatch(/refused to start: port 18813 is the real MetaTrader connector's/)
  })

  it('with its recorder folder inside MetaTrader’s Common folder — in any case, as Windows resolves it (SIM-D6)', async () => {
    const appdata = join(scratch, 'AppData', 'Roaming')
    const common = join(appdata, 'MetaQuotes', 'Terminal', 'Common', 'Files', 'HamrahJournal')
    mkdirSync(common, { recursive: true })
    const env = { ...process.env, APPDATA: appdata }
    for (const folder of [common, common.toUpperCase(), join(appdata, 'metaquotes', 'terminal', 'common')]) {
      expect(await refusal({ source: { config: day.config }, recorderFolder: folder, port: 0, env }), folder)
        .toMatch(/inside MetaTrader's Common folder.*\(SIM-D6\)/)
    }
  })

  it('with a day its bar file does not hold', async () => {
    const elsewhere = writeBarDay([{ time: brokerUnix('2026-10-21T01:05:00'), open: 402_000, high: 402_100, low: 401_900, close: 402_050, spread: 16 }], '2026-10-22')
    try {
      expect(await refusal({ source: { config: elsewhere.config }, recorderFolder: join(scratch, 'own'), port: 0 })).toMatch(/holds no bar on 2026-10-22/)
    } finally { elsewhere.remove() }
  })

  it('with a price that is not a number, not positive once rounded, or with more decimals than the export writes (F1, D-740)', async () => {
    for (const [cell, refused] of [['-4020.000', /line 2: '-4020\.000' is not a positive price at 2 digits/], ['0.004', /line 2: '0\.004' is not a positive price/], ['4020,00', /line 2: '4020,00' is not a price/], ['NaN', /line 2: 'NaN' is not a price/], ['4019.0049', /line 2: '4019\.0049' has more decimals than a 2-digit symbol's export/]] as const) {
      const bad = writeBarDay([{ time: brokerUnix('2026-10-21T01:05:00'), open: 402_000, high: 402_100, low: 401_900, close: 402_050, spread: 16 }], '2026-10-21')
      try {
        const bars = join(bad.folder, 'XAUUSD_M1.csv')
        writeFileSync(bars, readFileSync(bars, 'ascii').replace('\t4019.000\t', `\t${cell}\t`), 'ascii')
        expect(await refusal({ source: { config: bad.config }, recorderFolder: join(scratch, 'own'), port: 0 }), cell).toMatch(refused)
      } finally { bad.remove() }
    }
  })

  it('when the connector’s MetaTrader5 is not the simulated terminal (D-728)', () => {
    const check = [
      'import sys, types',
      `sys.path[:0] = [${JSON.stringify(join(ROOT, 'sim', 'replay'))}]`,
      'from hamrah_sim_replay.guard import Refused, assert_simulated',
      'simulated = types.ModuleType("simulated")',
      'assert_simulated(simulated, simulated)',
      'try:',
      '    assert_simulated(types.ModuleType("the real package"), simulated)',
      'except Refused as exc:',
      '    print("refused:", exc)',
    ].join('\n')
    const run = spawnSync(replayPython(), ['-I', '-c', check], { encoding: 'utf8', windowsHide: true })
    expect(run.stderr).toBe('')
    expect(run.stdout).toMatch(/^refused: the connector loaded a MetaTrader5 that is not the simulated terminal/)
  })
})
