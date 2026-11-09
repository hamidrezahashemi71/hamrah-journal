import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT } from '../source-files.ts'
import { proposeContext } from '../sp2l/context-proposal.ts'
import { moveText, ratioText } from '../sp2l/context-text.ts'
import { readContexts } from '../sp2l/fixtures/read-fixtures.ts'
import type { OhlcBar } from '../sp2l/bars.ts'

/**
 * **F2's expected figures are SIG-A's, in every `pnpm verify`** (PREP-1, spec §8 F2, D-937). No session can run MQL5
 * (D-314): the indicator's self-test (`indicator/tests/PrepSelfTest.mq5`) checks its own arithmetic against the figures
 * written into `PrepFixtures.mqh`; this checks those figures are the journal's — `proposeContext` on the very bars in the
 * file — and that they are the reference script's 13-day file's row for the day (0.77 · 11.9 · UP).
 *
 * Red-proof, against this file alone: PREP_F2_RATIO_BP edited to 7706 in the fixture — "are SIG-A's own" failed.
 */
const FILE = readFileSync(join(ROOT, 'indicator', 'tests', 'PrepFixtures.mqh'), 'utf8')

const constant = (name: string): string => {
  const found = new RegExp(`const\\s+\\w+\\s+${name}\\s*=\\s*"?(-?[A-Z0-9_]+)"?;`).exec(FILE)
  if (found?.[1] === undefined) throw new Error(`${name} is not in PrepFixtures.mqh`)
  return found[1]
}

function bars(): OhlcBar[] {
  const body = /PREP_F2_BARS\[\]\s*=\s*\{([^}]*)\}/.exec(FILE)?.[1] ?? ''
  const numbers = body.split(',').map((one) => one.trim()).filter((one) => one !== '').map(Number)
  const out: OhlcBar[] = []
  for (let i = 0; i + 4 < numbers.length; i += 5) {
    const [time = 0, open = 0, high = 0, low = 0, close = 0] = numbers.slice(i, i + 5)
    out.push({ time, open, high, low, close })
  }
  expect(numbers.length % 5).toBe(0)
  return out
}

describe('F2 — the indicator’s fixture day', () => {
  it('holds the window’s bars of 2026-10-09, every one inside [01:00, 09:30) broker, in order', () => {
    const all = bars()
    expect(all.length).toBe(Number(constant('PREP_F2_BARS_N')))
    const midnight = Date.UTC(2026, 9, 9) / 1000
    expect(all.every((bar, index) => bar.time >= midnight + 3600 && bar.time < midnight + 9.5 * 3600 && (index === 0 || bar.time > (all[index - 1]?.time ?? 0)))).toBe(true)
  })

  it('has expected figures that are SIG-A’s own on those bars', () => {
    const proposal = proposeContext(bars())
    expect(proposal.state).toBe('proposed')
    if (proposal.state !== 'proposed') return
    const label = { UP: 'TREND_UP', DOWN: 'TREND_DOWN', RANGE: 'RANGE' }[proposal.label]
    expect([label, proposal.ratio_bp, proposal.move_atr_hundredths]).toEqual([constant('PREP_F2_LABEL'), Number(constant('PREP_F2_RATIO_BP')), Number(constant('PREP_F2_MOVE_H'))])
  })

  it('is the reference script’s row for the day', () => {
    const row = readContexts().find((one) => one.day === '2026-10-09')
    expect(row).toEqual({ day: '2026-10-09', ratio: '0.77', move_atr: '11.9', ctx: 'UP' })
    expect([ratioText(Number(constant('PREP_F2_RATIO_BP'))), moveText(Number(constant('PREP_F2_MOVE_H')))]).toEqual([row?.ratio, row?.move_atr])
  })
})
