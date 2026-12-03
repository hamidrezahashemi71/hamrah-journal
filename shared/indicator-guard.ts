import { callsOf, ESCAPES, FILE_DAMAGE, TRADE_NAMES } from './recorder-guard.ts'

/**
 * **The «Hamrah Prep» indicator can never trade, reach the network or write outside its folder** (PREP-1, spec §1:
 * "No trade functions, no order objects, no WebRequest"; D-944). The recorder's scan (`recorder-guard.ts`) is the model,
 * and its lists are reused, never copied: raw text, **comments and strings included**, so a comment that needs to name
 * a trade function says "a trade function" instead.
 *
 * - **P1** — a trade name (the recorder's list, `MqlTradeRequest` and `MqlTradeResult` too: an indicator never even holds
 *   one), `TRADE_ACTION_*`, or an `#include` other than its own five: `HamrahPrep.mqh`, `HamrahPlanLines.mqh` (the
 *   journal's plans file read and drawn — PLAN-LINES-1, D-962), `HamrahChartFiles.mqh` (his levels, the settings and
 *   the status file, read and written as text — CHART-1, D-1130), `HamrahChartDraw.mqh` (what it draws, moved out of
 *   `HamrahPrep.mq5` — CHART-1) and the self-test's fixture.
 * - **P2** — a way out: `#import`, the network, `SendNotification` (its one voice is the terminal's own `Alert`).
 * - **P3** — removing, copying, moving or saving a file any way but its own `FileOpen`.
 * - **P4** — every `FileOpen` opens a name under `HamrahJournal\prep\` (`PREP_DIR +`, `SELFTEST_DIR +` or the literal)
 *   in the terminals' Common folder (`FILE_COMMON`), and a write shares reads, so the journal can read while it writes.
 * - **P5** — every backslashed literal lives under `HamrahJournal`, and none holds `..` or `/`.
 *
 * Indicators are not EAs under the prop firms' rules; this scan and the owner's compile are what keep it so (D-314:
 * no session can run MQL5).
 */
export type IndicatorRule = 'P1' | 'P2' | 'P3' | 'P4' | 'P5'

export interface IndicatorViolation {
  readonly path: string
  readonly line: number
  readonly rule: IndicatorRule
  readonly reason: string
}

/** Exactly these files, and no compiled one beside them. */
export const INDICATOR_SOURCES = [
  'indicator/HamrahPrep.mq5', 'indicator/HamrahPrep.mqh', 'indicator/HamrahPlanLines.mqh', 'indicator/HamrahChartFiles.mqh', 'indicator/HamrahChartDraw.mqh',
  'indicator/tests/PrepSelfTest.mq5', 'indicator/tests/PrepFixtures.mqh',
] as const

const ALLOWED_INCLUDES = [
  '#include <HamrahJournal\\HamrahPrep.mqh>', '#include <HamrahJournal\\HamrahPlanLines.mqh>', '#include <HamrahJournal\\HamrahChartFiles.mqh>',
  '#include <HamrahJournal\\HamrahChartDraw.mqh>', '#include <HamrahJournal\\PrepFixtures.mqh>',
]

const wordPattern = (names: readonly string[]): RegExp =>
  new RegExp(`(?<![A-Za-z0-9_])(${names.map((name) => name.replace(/[#]/g, '\\$&')).join('|')})(?![A-Za-z0-9_])`)

const TRADE = wordPattern([...TRADE_NAMES, 'MqlTradeRequest', 'MqlTradeResult'])
const ESCAPE = wordPattern([...ESCAPES, 'SendNotification', 'ChartScreenShot'])
const DAMAGE = wordPattern([...FILE_DAMAGE, 'FileMove'])
const PREP_NAME = /^\s*(PREP_DIR\s*\+|SELFTEST_DIR\s*\+|"HamrahJournal\\\\prep\\\\)/
const DIR_DEFINITION = /const\s+string\s+(PREP_DIR|SELFTEST_DIR)\s*=\s*"([^"]*)"\s*;/

export function indicatorViolations(path: string, source: string): IndicatorViolation[] {
  const found: IndicatorViolation[] = []
  source.split(/\r?\n/).forEach((text, index) => {
    const hit = (rule: IndicatorRule, reason: string): void => {
      found.push({ path, line: index + 1, rule, reason })
    }
    const trade = TRADE.exec(text)
    if (trade !== null || text.includes('TRADE_ACTION_') || text.includes('Trade.mqh')) hit('P1', `a trade name: ${trade?.[1] ?? 'TRADE_ACTION_ / Trade.mqh'}`)
    if (text.includes('#include') && !ALLOWED_INCLUDES.includes(text.trim())) hit('P1', `an include this scan cannot read: ${text.trim()}`)
    const escape = ESCAPE.exec(text)
    if (escape !== null) hit('P2', `a way out of this scan: ${escape[1] ?? ''}`)
    const damage = DAMAGE.exec(text)
    if (damage !== null) hit('P3', `the indicator writes through FileOpen alone: ${damage[1] ?? ''}`)
    if (/(?<![A-Za-z0-9_])FileOpen(?![A-Za-z0-9_])(?!\s*\()/.test(text)) hit('P4', 'FileOpen named without being called — a macro or an alias')
    const definition = DIR_DEFINITION.exec(text)
    if (definition !== null && !(definition[2] ?? '').startsWith('HamrahJournal\\\\prep\\\\')) hit('P4', `${definition[1] ?? ''} is under HamrahJournal\\prep\\ and nowhere else`)
    for (const literal of text.match(/"(?:[^"\\]|\\.)*"/g) ?? []) {
      if (literal.includes('\\\\') && !literal.startsWith('"HamrahJournal\\\\')) hit('P5', `a path outside HamrahJournal: ${literal}`)
      if (literal.includes('..') || literal.includes('/')) hit('P5', `a path that could leave HamrahJournal: ${literal}`)
    }
  })
  for (const call of callsOf(source, 'FileOpen')) {
    const hit = (reason: string): void => { found.push({ path, line: call.line, rule: 'P4', reason }) }
    if (!PREP_NAME.test(call.args)) hit('FileOpen outside HamrahJournal\\prep\\: its name must start PREP_DIR + or SELFTEST_DIR +')
    if (!call.args.includes('FILE_COMMON')) hit('FileOpen without FILE_COMMON')
    if (call.args.includes('FILE_WRITE') && !call.args.includes('FILE_SHARE_READ')) hit('a write that locks the journal out (no FILE_SHARE_READ)')
  }
  return found
}
