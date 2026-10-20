import { describe, expect, it } from 'vitest'

import type { LivePosition } from '../schemas/live.ts'
import { evaluate } from './evaluate.ts'
import type { Alert, Fired } from './facts.ts'
import { deal, facts, firedFrom, NOON, position } from './test-facts.ts'

/**
 * **R27 «ریسک باز» and R28 «ضرر شناور» — the prop firm's two limits** (PROP-1, D-645…D-647). Worked by hand on
 * `test-facts.ts`' account:
 *
 *   balance at broker-day start 10,000.00     both limits 2% → 200.00     80% → 160.00     95% → 190.00   75% → 150.00
 *   XAUUSD 0.10 lot: a stop d price units (scaled ×100) below the entry risks d × 0.10 → 15.98 price below is 159.80
 *
 * Red-proofs, each against this file alone (six): the 80 % line compared with `>` instead of `≥`; the hysteresis left
 * out (out of breach at 99.9 %); `step` held at 0 so a re-fire collides with the first row; a floating profit counted as
 * a loss; R27 firing «نامعلوم» inside R3's grace; the equity basis read from the day's start balance — each turned a case
 * below red.
 */
const LIMITS = { prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 200 }

let serial = 0
/** An open 0.10-lot long `distance` (scaled) above its stop, with the deal that opened it today: its exit cost is 0. */
function held(distance: number | null, over: Partial<LivePosition> = {}): { position: LivePosition; opening: ReturnType<typeof deal> } {
  serial += 1
  const number = 900_000 + serial
  return {
    position: position({ ticket: `POSITION:${String(number)}`, volume_lots_hundredths: 10, stop_scaled: distance === null ? null : 415_000 - distance, ...over }),
    opening: deal({ entry: 'IN', position_id: number, volume_lots_hundredths: 10 }),
  }
}

function judged(legs: readonly ReturnType<typeof held>[], fired: readonly Fired[] = [], more: Parameters<typeof facts>[0] = {}): Alert[] {
  const input = facts({
    positions: legs.map((leg) => leg.position), deals: legs.map((leg) => leg.opening), ...more,
    settings: { ...LIMITS, ...more.settings },
  })
  return evaluate(input, fired).alerts.filter((alert) => alert.rule === 'R27' || alert.rule === 'R28')
}

const only = (alerts: readonly Alert[], rule: 'R27' | 'R28') => alerts.filter((alert) => alert.rule === rule).map(({ level, step, measured }) => ({ level, step, state: measured.state }))

describe('R27 — the open risk against its limit', () => {
  it.each([
    ['79.9 %', 1_598, []],
    ['80 %', 1_600, [{ level: 2, step: 0, state: 'warn' }]],
    ['99.9 %', 1_998, [{ level: 2, step: 0, state: 'warn' }]],
    ['100 %', 2_000, [{ level: 3, step: 0, state: 'breach' }]],
  ])('at %s of the limit, from a quiet day', (_label, distance, expected) => {
    expect(only(judged([held(distance)]), 'R27')).toEqual(expected)
  })

  it('carries the figure, the limit, the basis and every open ticket', () => {
    const [first, second] = [held(1_000), held(1_000)]
    const [alert] = judged([first, second])
    const { tickets, ...figures } = alert?.measured ?? {}
    expect(figures).toEqual({
      state: 'breach', open_risk_minor: 20_000, open_positions: 2, limit_bp: 200, limit_minor: 20_000, basis: 'balance_sod', basis_minor: 1_000_000,
    })
    expect(tickets).toBe([first, second].map((leg) => leg.position.ticket.slice(9)).sort().join('+'))
  })

  it('is silent with its setting off, at any figure', () => {
    expect(only(judged([held(5_000)], [], { settings: { prop_open_risk_max_bp: null } }), 'R27')).toEqual([])
  })

  it('takes its limit of the equity on this tick when the basis is the equity', () => {
    // Equity 8,000.00: 2% of it is 160.00, so 160.00 of risk is a breach — and only 80 % of the day-start limit.
    const leg = held(1_600)
    expect(only(judged([leg], [], { floating_minor: -200_000, settings: { prop_floating_loss_max_bp: null } }), 'R27')).toEqual([{ level: 2, step: 0, state: 'warn' }])
    expect(only(judged([leg], [], { floating_minor: -200_000, settings: { prop_floating_loss_max_bp: null, prop_basis: 'equity_now' } }), 'R27'))
      .toEqual([{ level: 3, step: 0, state: 'breach' }])
  })
})

describe('R27 and R28 fire once per change of state — alert_events is the memory', () => {
  /** Walk the open risk through a day, handing back every row as the table would. */
  it('never repeats a state, holds a level until the hysteresis is crossed, and fires again after a return', () => {
    let fired: Fired[] = []
    const walk = (distance: number) => {
      const alerts = judged([held(distance)], fired, { settings: { prop_floating_loss_max_bp: null } })
      fired = [...fired, ...firedFrom(alerts)]
      return only(alerts, 'R27')
    }
    expect(walk(1_600)).toEqual([{ level: 2, step: 0, state: 'warn' }])
    expect(walk(1_700)).toEqual([]) //               still warn: a new figure is not a new state
    expect(walk(2_000)).toEqual([{ level: 3, step: 1, state: 'breach' }])
    expect(walk(1_900)).toEqual([]) //               95 %: still a breach
    expect(walk(1_899)).toEqual([{ level: 2, step: 2, state: 'warn' }])
    expect(walk(1_500)).toEqual([]) //               75 %: still a warning
    expect(walk(1_499)).toEqual([{ level: 1, step: 3, state: 'ok' }])
    expect(walk(1_599)).toEqual([]) //               79.9 % from normal is normal
    expect(walk(1_600)).toEqual([{ level: 2, step: 4, state: 'warn' }])
  })

  it('says nothing again when a restarted journal is handed the same rows back', () => {
    const leg = held(2_000)
    const first = judged([leg])
    expect(judged([leg], firedFrom(first))).toEqual([])
  })

  it('starts each broker day at normal: the day before is not in its rows', () => {
    expect(only(judged([held(1_600)], []), 'R27')).toEqual([{ level: 2, step: 0, state: 'warn' }])
  })
})

describe('R27 with a position that has no stop — «نامعلوم», and R3 at level 3', () => {
  it('waits out R3’s grace, then says it once at level 1; R3 is level 3 with only the open-risk limit set', () => {
    const fresh = held(null, { opened_broker_time_unix: NOON - 30 })
    expect(only(judged([fresh]), 'R27')).toEqual([])

    const stale = held(null, { opened_broker_time_unix: NOON - 120 })
    const input = facts({ positions: [stale.position], deals: [stale.opening], settings: { prop_open_risk_max_bp: 200 } })
    const alerts = evaluate(input, []).alerts
    expect(alerts.find((alert) => alert.rule === 'R27')).toMatchObject({ level: 1, step: 0, measured: { state: 'unknown', reason: 'no-stop', tickets: stale.position.ticket.slice(9) } })
    expect(alerts.find((alert) => alert.rule === 'R3')?.level).toBe(3)
    expect(evaluate(input, firedFrom(alerts)).alerts.filter((alert) => alert.rule === 'R27')).toEqual([])
  })

  it('keeps R3 at level 2 with neither a budget nor the open-risk limit', () => {
    const stale = held(null, { opened_broker_time_unix: NOON - 120 })
    const input = facts({ positions: [stale.position], deals: [stale.opening], settings: { prop_floating_loss_max_bp: 200 } })
    expect(evaluate(input, []).alerts.find((alert) => alert.rule === 'R3')?.level).toBe(2)
  })

  it('says «نامعلوم» at once for a symbol with no definition — no grace is coming for that', () => {
    const unpriced = held(1_000, { symbol: 'XAGUSD' })
    expect(judged([unpriced])[0]?.measured).toMatchObject({ state: 'unknown', reason: 'unpriced' })
  })

  it('returns to normal, at level 1, once the stop is set', () => {
    const stale = held(null, { opened_broker_time_unix: NOON - 120 })
    const fired = firedFrom(judged([stale]))
    const stopped = { ...stale, position: { ...stale.position, stop_scaled: 415_000 - 100 } }
    expect(only(judged([stopped], fired), 'R27')).toEqual([{ level: 1, step: 1, state: 'ok' }])
  })
})

describe('R28 — the floating loss against its limit', () => {
  it.each([
    ['79.9 %', -15_980, []],
    ['80 %', -16_000, [{ level: 2, step: 0, state: 'warn' }]],
    ['99.9 %', -19_980, [{ level: 2, step: 0, state: 'warn' }]],
    ['100 %', -20_000, [{ level: 3, step: 0, state: 'breach' }]],
  ])('at %s of the limit', (_label, floating_minor, expected) => {
    expect(only(judged([held(100)], [], { floating_minor }), 'R28')).toEqual(expected)
  })

  it('never fires on a floating profit, however large', () => {
    expect(only(judged([held(100)], [], { floating_minor: 500_000 }), 'R28')).toEqual([])
  })

  it('is silent with its setting off', () => {
    expect(only(judged([held(100)], [], { floating_minor: -500_000, settings: { prop_floating_loss_max_bp: null } }), 'R28')).toEqual([])
  })

  it('carries the loss as a positive amount, with the limit and the tickets', () => {
    const leg = held(100)
    expect(judged([leg], [], { floating_minor: -16_000 }).find((alert) => alert.rule === 'R28')?.measured).toEqual({
      state: 'warn', floating_loss_minor: 16_000, open_positions: 1, tickets: leg.position.ticket.slice(9),
      limit_bp: 200, limit_minor: 20_000, basis: 'balance_sod', basis_minor: 1_000_000,
    })
  })
})

describe('R15 — the prop limits in the day’s first line', () => {
  it('fires on the prop limits alone, and carries what the review freezes', () => {
    const alerts = evaluate(facts({ settings: LIMITS }), []).alerts.filter((alert) => alert.rule === 'R15')
    expect(alerts).toHaveLength(1)
    expect(alerts[0]?.measured).toMatchObject({
      prop_open_risk_max_bp: 200, prop_open_risk_limit_minor: 20_000, prop_floating_loss_max_bp: 200, prop_floating_loss_limit_minor: 20_000, prop_basis: 'balance_sod',
    })
    expect(alerts[0]?.measured.budget_minor).toBeUndefined()
  })

  it('freezes the percentages alone when the basis is the equity — its money moves all day', () => {
    const [alert] = evaluate(facts({ settings: { ...LIMITS, prop_basis: 'equity_now' } }), []).alerts.filter((one) => one.rule === 'R15')
    expect(alert?.measured).toMatchObject({ prop_open_risk_max_bp: 200, prop_basis: 'equity_now' })
    expect(alert?.measured.prop_open_risk_limit_minor).toBeUndefined()
  })

  it('stays silent with neither a budget nor a prop limit', () => {
    expect(evaluate(facts(), []).alerts.filter((alert) => alert.rule === 'R15')).toEqual([])
  })
})
