import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { riskForVolumeMinor } from '../../shared/risk.ts'
import { ROOT } from '../../shared/source-files.ts'
import { replayPython } from './replay-process.ts'

/**
 * **The simulator's money is the journal's own arithmetic** (SIM-2, D-745). A simulated deal's profit, a position's
 * floating profit and the EA's RISK_ABOVE_MAX check all go through `loss_to_stop_minor` (`ea_rules.py`). The journal
 * checks every fill against `riskForVolumeMinor` (`fill-confirms-instrument.ts`: a profit that disagrees by one minor
 * unit is refused). So the two must agree on every input, the half-way ones above all — here on a grid that holds
 * every remainder of the divisor for gold, an index and a 5-digit pair.
 */
interface Case { readonly entry: number; readonly stop: number; readonly lots: number; readonly vpu: number; readonly digits: number }

function grid(): Case[] {
  const cases: Case[] = []
  for (const [digits, vpu, base] of [[2, 10_000, 402_000], [2, 1_000, 4_200_000], [1, 100, 448_000], [5, 10_000_000, 108_345]] as const) {
    for (let distance = 1; distance <= 400; distance += 1) {
      for (const lots of [1, 2, 3, 7, 19, 50, 100]) {
        cases.push({ entry: base, stop: base - distance, lots, vpu, digits })
        cases.push({ entry: base, stop: base + distance, lots, vpu, digits })
      }
    }
  }
  return cases
}

const HARNESS = String.raw`
import json, sys
sys.path[:0] = [sys.argv[1]]
from hamrah_sim_replay.ea_rules import loss_to_stop_minor
cases = json.load(sys.stdin)
print(json.dumps([loss_to_stop_minor(c["entry"], c["stop"], c["lots"], c["vpu"], c["digits"]) for c in cases]))
`

describe('loss_to_stop_minor and riskForVolumeMinor', () => {
  it('agree to the minor unit on every case of the grid', () => {
    const cases = grid()
    const run = spawnSync(replayPython(), ['-I', '-c', HARNESS, join(ROOT, 'sim', 'replay')], { input: JSON.stringify(cases), encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 })
    expect(run.stderr).toBe('')
    const python = JSON.parse(run.stdout) as number[]
    const disagreeing = cases.flatMap((c, index) => {
      const journal = riskForVolumeMinor({
        instrument: { price_scale: 10 ** c.digits, value_per_unit_minor: c.vpu, lot_step: 1, min_lot: 1 },
        entryScaled: c.entry, stopScaled: c.stop, volumeLotsHundredths: c.lots,
      })
      return journal === python[index] ? [] : [{ ...c, journal, python: python[index] }]
    })
    expect(cases.length).toBeGreaterThan(20_000)
    expect(disagreeing.slice(0, 5)).toEqual([])
  })
})
