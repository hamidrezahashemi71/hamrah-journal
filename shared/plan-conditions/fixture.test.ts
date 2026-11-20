import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { brokerStampIso } from '../broker-clock.ts'
import { parseDecimalToScaled } from '../price.ts'
import type { PlanCondition } from '../schemas/plan-condition.ts'
import { M1_SECONDS, type OhlcBar } from '../sp2l/bars.ts'
import { PRICE_SCALE, readOctoberBars } from '../sp2l/fixtures/read-fixtures.ts'
import { triggersOf, type PlanToWatch, type Trigger } from './evaluate.ts'

/**
 * **A recorded day with three plans → the exact trigger minutes** (the owner's fixture, SIG-A engine, D-860).
 *
 * His October M1 export, 2026-10-06, replayed as the pass sees it: one look a minute at :05, the window read through
 * the minute then forming — that bar holding only its opening tick, as MetaTrader serves it — the quote that minute's
 * open, a position open from the first look after its open time. What fires, on which bar, at which minute, must be
 * exactly what `fixtures/reference_triggers.py` finds with pandas and his own detector lines, apart from the journal's
 * code (`plan_triggers_reference.csv`, sha256 pinned below). A difference is a defect, never a tuning.
 *
 * And R4, on the same day: the same prices shifted by one bar against their minutes fire on another minute.
 */
const DAY_START = Date.UTC(2026, 9, 6) / 1000
const at = (hour: number, minute: number, second = 0): number => DAY_START + hour * 3600 + minute * 60 + second
const october = readOctoberBars().filter((bar) => bar.time >= DAY_START && bar.time < DAY_START + 86_400)
const ORACLE = new URL('./fixtures/plan_triggers_reference.csv', import.meta.url)
const ORACLE_SHA256 = 'b6fa2b1fbda3afe80efc110341ed9ede777a451d78e109d46cf5ec9366fe0194'

interface DayPlan {
  readonly plan: PlanToWatch
  readonly openedAt: number | null
}

// The same three plans as the oracle's `PLANS`, prices at the file's scale of 1000.
const PLANS: Readonly<Record<string, DayPlan>> = {
  P1: { plan: { side: 'LONG', invalidation: { rule: 'M5_CLOSE_BEYOND', levelScaled: 4_151_000, since: at(11, 46) }, structural: null, oneRScaled: null, leg2: false, exitAt: null, writtenAt: at(11, 46) }, openedAt: null },
  P2: {
    plan: { side: 'LONG', invalidation: { rule: 'M5_CLOSE_BEYOND', levelScaled: 4_145_000, since: at(11, 50) }, structural: null, oneRScaled: 4_158_000, leg2: true, exitAt: at(19, 0), writtenAt: at(11, 50) },
    openedAt: at(12, 2, 30),
  },
  P3: { plan: { side: 'SHORT', invalidation: { rule: 'TRADES_BEYOND', levelScaled: 4_157_000, since: at(12, 22, 30) }, structural: null, oneRScaled: null, leg2: false, exitAt: at(16, 30), writtenAt: at(12, 22, 30) }, openedAt: null },
}

const LOOKBACK = 150 * 60

/** The day as the pass looks at it, minute by minute; each rule once, the first time it fires. */
function replay({ plan, openedAt }: DayPlan, bars: readonly OhlcBar[] = october): readonly Trigger[] {
  const fired = new Map<PlanCondition, Trigger>()
  const from = plan.writtenAt - LOOKBACK
  for (let minute = plan.writtenAt - (plan.writtenAt % M1_SECONDS); minute < DAY_START + 86_400; minute += M1_SECONDS) {
    const look = minute + 5
    const forming = bars.find((bar) => bar.time === minute)
    const window = bars
      .filter((bar) => bar.time >= from && bar.time <= minute)
      .map((bar) => (bar.time === minute ? { ...bar, high: bar.open, low: bar.open, close: bar.open } : bar))
    const position = openedAt !== null && look >= openedAt ? { openedAt } : null
    const quote = forming === undefined ? null : { bid: forming.open, ask: forming.open, time: minute }
    for (const trigger of triggersOf(plan, { bars: window, position, quote, brokerNow: look }, new Set(fired.keys()))) fired.set(trigger.condition, trigger)
  }
  return [...fired.values()]
}

const stamp = (time: number | null): string => (time === null ? '' : brokerStampIso(time).replace('T', ' '))
const lineOf = (name: string, trigger: Trigger): string =>
  [name, trigger.condition, trigger.invalidation_kind ?? '', stamp(trigger.fired_time), stamp(trigger.bar_time), trigger.price_scaled === null ? '' : String(trigger.price_scaled)].join(',')

/** The oracle's rows, its prices read as digits at the file's scale. */
function oracle(): readonly string[] {
  const [, ...rows] = readFileSync(ORACLE, 'utf8').split('\n').filter((line) => line.length > 0)
  return rows.map((row) => {
    const [plan = '', condition = '', kind = '', fired = '', bar = '', price = ''] = row.split(',')
    return [plan, condition, kind, fired, bar, price === '' ? '' : String(parseDecimalToScaled(price, PRICE_SCALE, 'price'))].join(',')
  })
}

const ORDER: readonly PlanCondition[] = ['INVALIDATION', 'ONE_R', 'LEG2', 'EXIT_BY_TIME']
const replayed = (bars?: readonly OhlcBar[]): readonly string[] =>
  Object.entries(PLANS).flatMap(([name, dayPlan]) =>
    [...replay(dayPlan, bars)].sort((a, b) => ORDER.indexOf(a.condition) - ORDER.indexOf(b.condition)).map((trigger) => lineOf(name, trigger)))

describe('2026-10-06 with three plans — the fixture is the law', () => {
  it('reads the oracle it was given: the file is reference_triggers.py\'s, byte for byte', () => {
    expect(createHash('sha256').update(readFileSync(ORACLE)).digest('hex')).toBe(ORACLE_SHA256)
  })

  it('fires exactly what the reference finds — the same rules, bars, minutes and prices', () => {
    expect(replayed()).toEqual(oracle())
  })

  it('in words: P1 invalidated at 12:15; P2 at 1R 13:37, leg 2 12:25, out 19:00 and HELD; P3 invalidated 12:27, out 16:30', () => {
    expect(replayed().map((line) => line.split(',').slice(0, 2).concat(line.split(',')[3]?.slice(11, 16) ?? '').join(' '))).toEqual([
      'P1 INVALIDATION 12:15',
      'P2 ONE_R 13:37',
      'P2 LEG2 12:25',
      'P2 EXIT_BY_TIME 19:00',
      'P3 INVALIDATION 12:27',
      'P3 EXIT_BY_TIME 16:30',
    ])
  })
})

describe('R4 on the same day: the same prices one bar later fire on another minute', () => {
  const later = (seconds: number): readonly OhlcBar[] => october.map((bar) => ({ ...bar, time: bar.time + seconds }))
  const minuteOf = (lines: readonly string[], plan: string, condition: PlanCondition): string | undefined =>
    lines.find((line) => line.startsWith(`${plan},${condition},`))?.split(',')[3]

  it('the M5 rules, one M5 bar later: P1 closes below at 12:20, P2 meets leg 2 at 12:30 — each one bar on', () => {
    const shifted = replayed(later(5 * M1_SECONDS))
    expect(minuteOf(shifted, 'P1', 'INVALIDATION')).toBe('2026-10-06 12:20:00')
    expect(minuteOf(shifted, 'P2', 'LEG2')).toBe('2026-10-06 12:30:00')
  })

  it('the M1 rule, one M1 bar later: P3 fires one bar on, at 12:28 — the high it fired on, 4157.195, a minute later', () => {
    expect(minuteOf(replayed(later(M1_SECONDS)), 'P3', 'INVALIDATION')).toBe('2026-10-06 12:28:00')
  })
})
