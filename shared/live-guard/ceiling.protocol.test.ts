import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { brokerMidnight } from '../broker-day.ts'
import { CEILING_CASES, ceilingCasesText, ceilingInputOf } from './fixtures/ceiling-cases.ts'
import { ceilingsOf, type Ceiling, type Ceilings } from './ceiling.ts'

/**
 * **The journal's ceiling and the chat's `risk_state.py` say the same for a new plan** (SIZE-CEIL-1, D-1252; SCAN-2_PLAN rev B
 * §C10). The script's output is its own, word for word, run once by the owner's chat on the fixture journal of the same cases:
 * no test and no gate runs Python. **A change of the script's rules needs a new run and a new golden**; its SHA-256 is here to
 * see that by.
 *
 * Every line is held equal but the ones of `DIFFERS`, each held to what BOTH say, with the reason.
 *
 * Red-proofs, this file alone: the ceiling on the balance now; the 60-second group ignoring the side; the weekly kill counting
 * another symbol's R.
 */
interface Golden {
  readonly broker_day: string
  readonly script_sha256: string
  readonly fixture_sha256: string
  readonly cases_sha256: string
  readonly output: Readonly<Record<string, readonly string[]>>
}
const golden = JSON.parse(readFileSync(new URL('./fixtures/ceiling-day.golden.json', import.meta.url), 'utf8')) as Golden
const DAY = brokerMidnight(golden.broker_day)
const SYMBOLS = ['XAUUSD', 'US500', 'SPX500', 'US30'] as const

const LIMITS: Readonly<Record<string, string>> = { 'frame risk': 'FRAME', 'symbol day room': 'SYMBOL_DAY', 'account day room': 'ACCOUNT_DAY', 'open-risk room': 'OPEN_RISK' }
/** `-1.30` or `1,234.50` as its hundredths: the script prints two places, always. */
const hundredths = (text: string): number => Number(text.replace(/[+,.]/g, ''))

/** One symbol's line under «CEILING FOR A NEW PLAN», in the words both are compared in. Undefined: the script lists no such symbol. */
function scriptSays(lines: readonly string[], symbol: string): string | undefined {
  const from = lines.findIndex((line) => line.startsWith('CEILING FOR A NEW PLAN'))
  const line = from < 0 ? undefined : lines.slice(from + 1).find((one) => one.trim().startsWith(`${symbol} `))
  if (line === undefined) return undefined
  const stopped = /NO PLAN - day stop: .* ended at (\d\d:\d\d) broker/.exec(line)
  if (stopped !== null) return `DAY_STOP ${stopped[1] ?? ''}`
  const used = /NO PLAN - ([a-z -]+) is used up \(([+-][\d.]+)%\)/.exec(line)
  if (used !== null) return `BELOW_MIN ${LIMITS[used[1] ?? ''] ?? '?'} ${String(hundredths(used[2] ?? ''))} bp`
  const sized = /up to [\d.]+% = ([\d,.-]+) \(limited by ([a-z -]+)\)/.exec(line)
  if (sized === null) throw new Error(`not a line of the script’s: ${line}`)
  return `SIZED ${LIMITS[sized[2] ?? ''] ?? '?'} ${String(hundredths(sized[1] ?? ''))}${line.includes('weekly kill line reached') ? ' weekly kill flagged' : ''}`
}

function journalSays(ceilings: Ceilings, one: Ceiling | undefined): string | undefined {
  if (one === undefined) return undefined
  if (one.state === 'UNKNOWN') return `UNKNOWN ${String(one.unknown)}`
  if (one.no_plan === 'DAY_STOP') return `DAY_STOP ${String(ceilings.day_stop_at).slice(11, 16)}`
  if (one.no_plan === 'BELOW_MIN') return `BELOW_MIN ${String(one.limit)} ${String(one.bp)} bp`
  if (one.no_plan === 'WEEK_KILL') return 'WEEK_KILL'
  return `SIZED ${String(one.limit)} ${String(one.money_minor)}`
}

/** Where the two differ on purpose: `[the journal, the script, why]`. */
const DIFFERS: Readonly<Record<string, readonly [journal: string, script: string, why: string]>> = {
  'CEIL 08 XAUUSD': ['WEEK_KILL', 'SIZED FRAME 10000 weekly kill flagged', 'd5: the script flags the weekly kill, the journal has no new plan'],
  'CEIL D1 XAUUSD': ['SIZED FRAME 5000', 'SIZED FRAME 10000', 'd1: R8’s half is read from MetaTrader’s history, which the script does not know'],
  'CEIL D1 US500': ['SIZED FRAME 2500', 'SIZED FRAME 5000', 'd1: the same'],
  'CEIL D3 XAUUSD': ['UNKNOWN OPEN_RISK_UNKNOWN', 'SIZED FRAME 10000', 'd3: a position with no stop is not known, never 0'],
  'CEIL D3 US500': ['UNKNOWN OPEN_RISK_UNKNOWN', 'SIZED FRAME 5000', 'd3: the same: the open risk is the account’s'],
  'CEIL D4 XAUUSD': ['SIZED OPEN_RISK 2000', 'SIZED FRAME 10000', 'd4: an order SENT and not answered is counted'],
  'CEIL D4 US500': ['SIZED OPEN_RISK 2000', 'SIZED FRAME 5000', 'd4: the same'],
  'CEIL D6 US30': ['UNKNOWN NO_FRAME', 'SIZED FRAME 5000', 'd6: a symbol with no frame of his gets none, where the script takes 0.50 %'],
  'CEIL D7 XAUUSD': ['SIZED SYMBOL_DAY 2000', 'SIZED SYMBOL_DAY 3000', 'an open position’s entry commission is in the journal’s day at once, in the script’s when it closes'],
  'CEIL D8 XAUUSD': ['SIZED OPEN_RISK 2000', 'SIZED FRAME 10000', 'a trade closed in part is still open for what is left; the script reads it closed'],
  'CEIL D8 US500': ['SIZED OPEN_RISK 2000', 'SIZED FRAME 5000', 'the same'],
  'CEIL ST XAUUSD': ['UNKNOWN NO_READ', 'SIZED FRAME 10000', 'a stale day: the script prints the day before’s with a warning, the journal says it has not read'],
  'CEIL ST US500': ['UNKNOWN NO_READ', 'SIZED FRAME 5000', 'the same'],
}

describe('the ceiling and the chat’s script', () => {
  it('are judged on the same cases: the golden was made from these', () => {
    expect(createHash('sha256').update(ceilingCasesText()).digest('hex')).toBe(golden.cases_sha256)
    expect(Object.keys(golden.output)).toEqual(CEILING_CASES.map((one) => one.id))
    expect([golden.script_sha256, golden.fixture_sha256]).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/), expect.stringMatching(/^[0-9a-f]{64}$/)])
  })

  it.each(CEILING_CASES.map((one) => [one.id, one.what, one] as const))('%s: %s', (id, _what, one) => {
    const lines = golden.output[id] ?? []
    expect(lines.some((line) => line.startsWith(`account ${id} |`)), 'the output is this account’s').toBe(true)
    expect(lines.some((line) => line.includes('NOT TODAY')), 'a stale day is the stale case’s alone').toBe(one.stale === true)
    const ceilings = ceilingsOf(ceilingInputOf(one, DAY))
    const said = SYMBOLS.map((symbol) => [`${id} ${symbol}`, journalSays(ceilings, ceilings.symbols.find((each) => each.symbol === symbol)), scriptSays(lines, symbol)] as const)
    expect(said.map(([key, journal]) => [key, journal])).toEqual(said.map(([key, , script]) => [key, DIFFERS[key]?.[0] ?? script]))
    expect(said.map(([key, , script]) => [key, script])).toEqual(said.map(([key, journal, script]) => [key, key in DIFFERS ? DIFFERS[key]?.[1] : (script ?? journal)]))
  })

  it('counts the day’s losing trades as the script does, and names every difference it has', () => {
    for (const one of CEILING_CASES.filter((each) => each.stale !== true)) {
      const script = (golden.output[one.id] ?? []).map((line) => /losing trades today: (\d+)/.exec(line)?.[1]).find((n) => n !== undefined)
      expect([one.id, String(ceilingsOf(ceilingInputOf(one, DAY)).day_losses.length)]).toEqual([one.id, script])
    }
    const keys = CEILING_CASES.flatMap((one) => SYMBOLS.map((symbol) => `${one.id} ${symbol}`))
    expect(Object.keys(DIFFERS).filter((key) => !keys.includes(key))).toEqual([])
  })
})
