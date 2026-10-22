import { describe, expect, it } from 'vitest'

import { dayBudget } from './budget.ts'
import { dayFigures, drawdownOf } from './day-figures.ts'
import type { Fired } from './facts.ts'
import { BASIS_SUBJECT, carriedOver, ceilingRoomMinor, challengeLevel, FIRST_READ_SECONDS, propDrawdown, type ChallengeLevel } from './prop-drawdown.ts'
import { DAY_START, deal, facts, NOON, position } from './test-facts.ts'

/**
 * **The prop firm's two ceilings, figured** (PROP-2, D-673…D-675). Worked by hand on `test-facts.ts`' account:
 *
 *   balance at broker-day start 10,000.00     daily 5 % → 500.00     60 % → 300.00   80 % → 400.00
 *   initial balance 10,000.00                 total 12 % → 1,200.00  60 % → 720.00   80 % → 960.00
 *
 * Red-proofs, each against this file alone: the 60 % line compared with `>` instead of `≥`; the hysteresis left out;
 * the equity basis taken from the balance with a position carried over; the 60 s window widened by one second; the
 * frozen basis ignored in favour of the equity now; the static base read from R8's peak; the trailing base read from
 * the initial balance — each turned a case below red.
 */
const CEILINGS = { prop_daily_dd_max_bp: 500, prop_total_dd_max_bp: 1_200 }

type Facts = Parameters<typeof facts>[0]
const figured = (over: Facts = {}, fired: readonly Fired[] = []) => {
  const input = facts({ ...over, settings: { ...CEILINGS, ...over.settings } })
  const figures = dayFigures(input)
  // The open risk to the stops as `evaluate` hands it: the budget's own (`budget.ts`).
  const used = dayBudget(input, figures)?.used
  return propDrawdown(input, figures, drawdownOf(input, figures), fired, used?.state === 'known' ? used.open_risk_minor : null)
}

/** A long opened yesterday evening and still open — held across the broker's midnight. */
const overnight = () => position({ opened_broker_time_unix: DAY_START - 3_600 })

describe('the level a ceiling stands at', () => {
  const LIMIT = 50_000
  it.each([
    ['59.99 %', 29_995, 'ok'],
    ['60 %', 30_000, 'l2'],
    ['79.99 %', 39_995, 'l2'],
    ['80 %', 40_000, 'l3'],
    ['99.99 %', 49_995, 'l3'],
    ['100 %', 50_000, 'breach'],
  ])('at %s of the limit, from a quiet day', (_label, used, expected) => {
    expect(challengeLevel(used, LIMIT, 'ok')).toBe(expected)
  })

  it.each([
    ['breach', 47_500, 'breach'], ['breach', 47_495, 'l3'],
    ['l3', 37_500, 'l3'], ['l3', 37_495, 'l2'],
    ['l2', 27_500, 'l2'], ['l2', 27_495, 'ok'],
  ] as const)('from %s, at %i, holds or steps down five points under its line', (previous, used, expected) => {
    expect(challengeLevel(used, LIMIT, previous)).toBe(expected)
  })

  it('is normal at nothing used, whatever it stood at', () => {
    expect(challengeLevel(0, LIMIT, 'breach')).toBe('ok')
  })

  /** Integers only: the level is the plain comparison `used × 100 ≥ limit × pct`, for every amount around every line. */
  it('agrees with the integer comparison at every amount, every limit', () => {
    const rank: Record<ChallengeLevel, number> = { ok: 0, l2: 1, l3: 2, breach: 3 }
    for (const limit of [1, 7, 333, 50_000, 120_001]) {
      for (let used = 0; used <= limit * 1.2 + 2; used += Math.max(1, Math.floor(limit / 997))) {
        const expected = used * 100 >= limit * 100 ? 3 : used * 100 >= limit * 80 ? 2 : used > 0 && used * 100 >= limit * 60 ? 1 : 0
        expect(rank[challengeLevel(used, limit, 'ok')]).toBe(used === 0 ? 0 : expected)
      }
    }
  })
})

describe('R30’s start basis', () => {
  it('is the day’s start balance when he was flat at midnight, whatever the equity does after', () => {
    expect(figured({ positions: [position()], floating_minor: -30_000 })?.daily).toMatchObject({
      basis: { state: 'known', basis_minor: 1_000_000, from: 'balance' },
      ceiling: { base_minor: 1_000_000, limit_minor: 50_000, used_minor: 30_000 },
      freeze: null,
    })
  })

  it('is unknown with a position carried over and no read at midnight — never the balance passed off as equity', () => {
    expect(figured({ positions: [overnight()] })?.daily).toMatchObject({ basis: { state: 'unknown', reason: 'carried-over' }, ceiling: null, freeze: null })
  })

  it(`takes the equity of a first read at most ${String(FIRST_READ_SECONDS)} s after midnight, and freezes it`, () => {
    const at60 = figured({ positions: [overnight()], floating_minor: -12_345, now: DAY_START + FIRST_READ_SECONDS })
    expect(at60?.daily).toMatchObject({ basis: { state: 'known', basis_minor: 987_655, from: 'first-read' }, freeze: 987_655 })
    const at61 = figured({ positions: [overnight()], floating_minor: -12_345, now: DAY_START + FIRST_READ_SECONDS + 1 })
    expect(at61?.daily).toMatchObject({ basis: { state: 'unknown', reason: 'carried-over' }, freeze: null })
  })

  it('reads the frozen equity back on every later tick, so the basis never drifts with the equity', () => {
    const frozen: Fired = { rule: 'R30', subject: BASIS_SUBJECT, step: 0, broker_time_unix: DAY_START + 5, measured: { basis_minor: 987_655 } }
    const later = figured({ positions: [overnight()], floating_minor: -40_000, now: NOON }, [frozen])
    expect(later?.daily).toMatchObject({
      basis: { state: 'known', basis_minor: 987_655, from: 'first-read' }, freeze: null,
      ceiling: { base_minor: 987_655, limit_minor: 49_383, used_minor: 27_655 },
    })
  })

  it('counts a position closed today that no deal of today opened as carried over', () => {
    const closing = deal({ entry: 'OUT', position_id: 777, profit_minor: -5_000 })
    expect(carriedOver(facts({ deals: [closing] }))).toBe(true)
    expect(carriedOver(facts({ deals: [deal({ entry: 'IN', position_id: 778 }), deal({ entry: 'OUT', position_id: 778 })] }))).toBe(false)
    expect(figured({ deals: [closing] })?.daily?.basis).toEqual({ state: 'unknown', reason: 'carried-over' })
  })

  it('takes no drawdown from a withdrawal of today’s, and no room from a deposit', () => {
    expect(figured({ deposits_minor: -50_000 })?.daily?.ceiling?.used_minor).toBe(0)
    expect(figured({ deposits_minor: 50_000, floating_minor: -30_000 })?.daily?.ceiling?.used_minor).toBe(30_000)
  })

  it('is the day’s start balance when he chose it, a position carried over or not', () => {
    expect(figured({ positions: [overnight()], floating_minor: -10_000, settings: { prop_daily_dd_basis: 'balance_sod' } })?.daily).toMatchObject({
      setting: 'balance_sod', basis: { state: 'known', basis_minor: 1_000_000, from: 'balance' }, ceiling: { used_minor: 10_000 },
    })
  })
})

describe('R31’s base', () => {
  it('is the initial balance when static, wherever the peak has been', () => {
    // A peak of 10,700.00 in the history moves nothing: the equity 9,800.00 is 200.00 under the initial 10,000.00.
    expect(figured({ initial_minor: 1_000_000, history: { pnl_minor: 50_000, peak_pnl_minor: 70_000 }, floating_minor: -20_000 })?.total).toEqual({
      mode: 'static', limit_bp: 1_200, base_minor: 1_000_000, limit_minor: 120_000, used_minor: 20_000, room_minor: 120_000,
    })
    expect(figured({ sod_minor: 995_000, initial_minor: 1_000_000 })?.total).toMatchObject({ used_minor: 5_000 })
  })

  it('is R8’s closed-balance peak when trailing', () => {
    // Closed P/L 500.00 now, 700.00 at its highest: the peak balance is 10,200.00, and the equity 9,980.00 is 220.00 under it.
    expect(figured({ history: { pnl_minor: 50_000, peak_pnl_minor: 70_000 }, floating_minor: -2_000, settings: { prop_total_dd_mode: 'trailing' } })?.total).toEqual({
      mode: 'trailing', limit_bp: 1_200, base_minor: 1_020_000, limit_minor: 122_400, used_minor: 22_000, room_minor: 102_400,
    })
  })

  it('is not there — R31 unavailable, R30 still judged — with no base to measure from', () => {
    expect(figured({ initial_minor: 0 })).toMatchObject({ daily: { limit_bp: 500 }, total: null })
    expect(figured({ history: null, settings: { prop_total_dd_mode: 'trailing' } })).toMatchObject({ daily: { limit_bp: 500 }, total: null })
  })

  it('is never below zero with the equity above the base', () => {
    expect(figured({ floating_minor: 30_000 })?.total?.used_minor).toBe(0)
  })
})

describe('off, and not read', () => {
  it('is nothing at all with both ceilings off', () => {
    expect(figured({ settings: { prop_daily_dd_max_bp: null, prop_total_dd_max_bp: null } })).toEqual({ daily: null, total: null })
  })

  it('has no daily figure with today’s deals unread — nothing is guessed — and still the static total', () => {
    const unread = figured({ today: 'unread', floating_minor: -30_000 })
    expect(unread?.daily).toBeNull()
    expect(unread?.total).toMatchObject({ mode: 'static', base_minor: 1_000_000, used_minor: 30_000, room_minor: null })
    expect(figured({ today: 'unread', history: null, settings: { prop_total_dd_mode: 'trailing' } })).toEqual({ daily: null, total: null })
  })
})

describe('the room a full stop-out leaves under a ceiling', () => {
  it('is worked from the open positions’ risk to their stops, on both ceilings', () => {
    // One 0.05-lot long, 10.00 above its stop: 50.00 open to the stop. Daily 500.00 − 50.00; total 1,200.00 − 50.00.
    const open = figured({ positions: [position({ ticket: 'POSITION:900001' })], deals: [deal({ entry: 'IN', position_id: 900_001 })] })
    expect(open?.daily?.ceiling?.room_minor).toBe(45_000)
    expect(open?.total?.room_minor).toBe(115_000)
  })

  it('is no room at all with a stop missing: the open risk is unknown, and no cap is guessed', () => {
    expect(figured({ positions: [position({ stop_scaled: null })] })?.daily?.ceiling?.room_minor).toBeNull()
  })

  const ceiling = { limit_bp: 500, base_minor: 1_000_000, limit_minor: 50_000, used_minor: 0 }
  it('is the limit less what the account already is below its base, less the open risk to the stops', () => {
    // Balance 9,900.00 (100.00 below the base) and 150.00 open to the stops: 500.00 − 100.00 − 150.00 = 250.00.
    expect(ceilingRoomMinor(ceiling, 990_000, 15_000)).toBe(25_000)
  })
  it('is never below zero, and no cap at all when the ceiling or the open risk is unknown', () => {
    expect(ceilingRoomMinor(ceiling, 950_000, 10_000)).toBe(0)
    expect(ceilingRoomMinor(null, 990_000, 0)).toBeNull()
    expect(ceilingRoomMinor(ceiling, 990_000, null)).toBeNull()
  })
})
