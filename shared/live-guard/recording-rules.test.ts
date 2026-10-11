import { describe, expect, it } from 'vitest'

import { daySummary, dealsOfEndedDay } from './day-summary.ts'
import { evaluate } from './evaluate.ts'
import { DAY_START, deal, facts, firedFrom, NOON, position } from './test-facts.ts'

/**
 * **R17 and R18 as pure rules** (5L-B; spec §3 L-B, owner's rulings of 2026-10-11). The tick that feeds them, and the
 * cards behind them, are `server/live/auto-record.integration.test.ts`.
 *
 * Broker +03:00, Tehran +03:30: a position opened at broker 11:00 was opened at his 11:30 — minute 690.
 *
 * Red-proofs, each run against this file alone (six): R17 fired at a partial close; fired with the switch off; fired
 * for a position with no `#trade`; fired twice; the summary's net taken from the profit alone; a trade with no card
 * counted as one without a reason — each turned a case below red.
 */
const OPENED = NOON - 3_600
const opening = deal({ entry: 'IN', position_id: 7, ticket: 'DEAL:70', commission_minor: -35, broker_time_unix: OPENED })
const closing = (more: Parameters<typeof deal>[0] = { entry: 'OUT' }) => deal({ position_id: 7, deal_type: 'SELL', profit_minor: 1_000, commission_minor: -35, broker_time_unix: NOON - 600, ...more })
const noReason = new Map([[7, { opened_broker_time_unix: OPENED, has_reason: false }]])
const RECORDING = { auto_record: 1 as const }
const r17 = (given: ReturnType<typeof facts>, fired = firedFrom([])) => evaluate(given, fired).alerts.filter((alert) => alert.rule === 'R17')

describe('R17 — the reason for a trade that is over', () => {
  it('asks once the position is gone and its #trade has no reason: level 2, with the time he entered', () => {
    expect(r17(facts({ deals: [opening, closing()], trades: noReason, settings: RECORDING }))).toEqual([
      { rule: 'R17', level: 2, subject: 'POSITION:7', step: 0, measured: { symbol: 'XAUUSD', local_minute: 690 } },
    ])
  })

  it('is silent while the position is still open — a partial close is not the last exit', () => {
    const still = position({ ticket: 'POSITION:7', stop_scaled: 415_000 })
    expect(r17(facts({ deals: [opening, closing()], positions: [still], trades: noReason, settings: RECORDING }))).toEqual([])
  })

  it('is silent when the reason is written, and for a position the journal has no #trade for', () => {
    const written = new Map([[7, { opened_broker_time_unix: OPENED, has_reason: true }]])
    expect(r17(facts({ deals: [opening, closing()], trades: written, settings: RECORDING }))).toEqual([])
    expect(r17(facts({ deals: [opening, closing()], settings: RECORDING }))).toEqual([])
  })

  it('asks once for a position closed in two deals, and never again', () => {
    const given = facts({ deals: [opening, closing(), closing({ entry: 'OUT', broker_time_unix: NOON - 300 })], trades: noReason, settings: RECORDING })
    const first = r17(given)
    expect(first).toHaveLength(1)
    expect(r17(given, firedFrom(first))).toEqual([])
  })

  it('is off while automatic recording is switched off, and unavailable when today’s deals were not read', () => {
    const off = evaluate(facts({ deals: [opening, closing()], trades: noReason, settings: { auto_record: 0 } }), [])
    expect(off.alerts.filter((alert) => alert.rule === 'R17')).toEqual([])
    expect(off.unavailable).not.toContain('R17')
    expect(evaluate(facts({ today: 'unread', settings: RECORDING }), []).unavailable).toContain('R17')
  })
})

describe('R18 — the ended day in one line', () => {
  const yesterday = (more: Parameters<typeof deal>[0]) => deal({ broker_time_unix: DAY_START - 3_600, ...more })
  const opened = yesterday({ entry: 'IN', position_id: 7, ticket: 'DEAL:70', commission_minor: -35 })
  const closed = yesterday({ entry: 'OUT', position_id: 7, profit_minor: -9_000, commission_minor: -35, swap_minor: -12 })

  /** −90.00 − 0.35 − 0.35 − 0.12 = −90.82. */
  it('sums the day’s deals as MetaTrader booked them, counts its alerts, and the trades without a reason', () => {
    expect(daySummary({ deals: [opened, closed], alerts: 3, reasons: new Map([['DEAL:70', false]]) })).toEqual({
      rule: 'R18', level: 1, subject: '', step: 0, measured: { net_minor: -9_082, alerts: 3, trades: 1, without_reason: 1 },
    })
  })

  it('does not count a reason that is written, nor a position the journal has no #trade for', () => {
    expect(daySummary({ deals: [opened, closed], alerts: 0, reasons: new Map([['DEAL:70', true]]) })?.measured).toMatchObject({ trades: 1, without_reason: 0 })
    expect(daySummary({ deals: [opened, closed], alerts: 0, reasons: new Map() })?.measured).toMatchObject({ trades: 1, without_reason: 0 })
  })

  it('has nothing to say of a day with no deal, whatever fired', () => {
    expect(daySummary({ deals: [], alerts: 2, reasons: new Map() })).toBeNull()
  })

  it('takes the ended day as the 24 hours before the broker’s midnight, to the second', () => {
    const [before, first, last, after] = [DAY_START - 86_401, DAY_START - 86_400, DAY_START - 1, DAY_START].map((broker_time_unix) => deal({ entry: 'IN', broker_time_unix }))
    expect(dealsOfEndedDay([before, first, last, after].flatMap((one) => (one === undefined ? [] : [one])), DAY_START)).toEqual([first, last])
  })
})
