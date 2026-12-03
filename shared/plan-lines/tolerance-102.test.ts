import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { levelsFileName } from '../chart-levels/file.ts'
import { settingsFileName } from '../chart-indicator/settings-file.ts'
import { PLAN_LINES_COLUMNS, PLAN_LINES_HEAD, planLinesFileName } from './file.ts'

/**
 * **Indicator 1.02 keeps working against the journal's new files until he re-attaches 1.03** (CHART-1, D-1131; the plan's
 * §9, scope-warden's never-cut "1.02's tolerance"). The journal is released first, so for a while his charts run 1.02 —
 * the source released with PLAN-LINES-1 (D-962), whose rules are copied here from `HamrahPlanLines.mqh` as 1.02 has them:
 * a file whole when its head, its column line and `#end,<rows>` agree; a row drawn when it has six fields and its kind is
 * E, S or T; any other row refused, counted, and the rest drawn. So a plans file that carries C and I rows is still read
 * whole: E, S and T drawn as today, the two new rows refused (one line in the Experts tab), nothing taken off. And 1.02
 * opens only `plans_<login>_<SYMBOL>.csv` — never the levels or settings file. No test here can run MQL5 (D-314); the
 * fixture is the bytes the writer is pinned to. Red-proof, against this file alone: the writer's head changed — red.
 */
const fixture = fs.readFileSync(fileURLToPath(new URL('../../indicator/tests/fixtures/plans_96440_XAUUSD_ci.csv', import.meta.url)), 'latin1')

/** 1.02's reading, as `PlanParse` and `PlanRowOf` had it at the release of PLAN-LINES-1 (the kinds E, S and T alone). */
function readBy102(text: string): { readonly whole: boolean; readonly drawn: readonly string[]; readonly refused: number } {
  const lines = text.split('\n').map((line) => line.replace(/\r/g, '')).filter((line) => line !== '')
  const last = (lines.at(-1) ?? '').split(',')
  const whole = lines.length >= 3 && last.length === 2 && last[0] === '#end' && last[1] === String(lines.length - 3)
    && (lines[0] ?? '').split(',').length === 4 && (lines[0] ?? '').startsWith('#hamrah-plans v1,') && lines[1] === 'plan_id,label,side,kind,price,source'
  const rows = lines.slice(2, -1).map((row) => row.split(','))
  const drawn = rows.filter((f) => f.length === 6 && ['E', 'S', 'T'].includes(f[3] ?? '')).map((f) => f[3] ?? '')
  return { whole, drawn, refused: rows.length - drawn.length }
}

describe('indicator 1.02 against the new journal', () => {
  it('reads a plans file with C and I rows whole: E, S and T drawn, the two new rows refused', () => {
    expect(readBy102(fixture)).toEqual({ whole: true, drawn: ['E', 'S', 'T'], refused: 2 })
  })

  it('finds the plans file where it always did: the journal’s head and columns are 1.02’s, byte for byte', () => {
    const source = fs.readFileSync(fileURLToPath(new URL('../../indicator/HamrahPlanLines.mqh', import.meta.url)), 'utf8')
    expect(source).toContain(`#define PLAN_HEAD    "${PLAN_LINES_HEAD}"`)
    expect(source).toContain(`#define PLAN_COLUMNS "${PLAN_LINES_COLUMNS}"`)
    expect(fixture.startsWith(`${PLAN_LINES_HEAD},`)).toBe(true)
  })

  it('never opens the levels or the settings file — 1.02 reads plans_<login>_<SYMBOL>.csv alone', () => {
    expect(planLinesFileName(96_440, 'XAUUSD')).toBe('plans_96440_XAUUSD.csv')
    for (const name of [levelsFileName(96_440, 'XAUUSD'), settingsFileName(96_440)]) expect(name.startsWith('plans_')).toBe(false)
  })
})
