import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { brokerUnix, type BarRow } from '../test-support/bar-day.ts'
import { readyAccount, startSimInstance, until, type SimInstance } from '../test-support/sim-instance.ts'

/**
 * **PROP-2 on simulated equity, and a plan the market never reached** (SIM-2 brief items 4 and 5, D-746): the same
 * whole simulator as `sim-fills`, over two days. Two plans are sent on Wednesday 2025-03-12: A fills on the 01:10 dip
 * and is then $25.00 down while gold sits at 2896.00; B, a sell at 2920.00, is never reached — a sell, since S10 refuses a
 * second long gold order while A's waits (RISK-FRAME-1, D-1209); its risk and R:R are the long at 2880.00's it replaced.
 *
 * - **R30** — a SIM account may carry the firm's limits: a daily drawdown of 0.10 % of the day's start balance
 *   ($10.00) is breached by A's floating loss, read from the replay's equity — the guard's code unchanged.
 * - **«روز بعد»** — B's order runs out at its expiry, an hour after its send, as on his terminal: EXPIRED. At the day's
 *   turn each plan closes by itself, no plan outliving its day (UX-11 item 14, D-1030 — the rule that replaced the
 *   morning sweep): B «منقضی شد» (its order expired), C, never sent, «بسته شد». He reopens B and marks it «از دست رفت»
 *   himself. The journal's code is his journal's.
 */
const DAY = '2025-03-12'
const NEXT = '2025-03-13'

function bars(): BarRow[] {
  const first = Array.from({ length: 60 }, (_unused, minute): BarRow => {
    const time = brokerUnix(`${DAY}T01:05:00`) + minute * 60
    const [open, high, low] = minute < 5 ? [290_000, 290_050, 289_950] : minute < 10 ? [289_900, 289_950, 289_800] : [289_600, 289_650, 289_550]
    return { time, open, high, low, close: open, spread: 16 }
  })
  const second = Array.from({ length: 30 }, (_unused, minute): BarRow => (
    { time: brokerUnix(`${NEXT}T01:05:00`) + minute * 60, open: 289_600, high: 289_650, low: 289_550, close: 289_600, spread: 16 }
  ))
  return [...first, ...second]
}

let sim: SimInstance
beforeAll(async () => { sim = await startSimInstance(bars(), DAY, 120) }, 120_000)
afterAll(async () => { await sim.stop() })

const PLAN = { kind: 'PLAN', day: DAY, symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 10, risk_pct_bp: 10, risk_input_mode: 'PERCENT' } as const

describe('a SIM account with the firm’s limits', () => {
  it('R30 fires on the simulated equity; on the next day the unreached order has EXPIRED, and MISSED works as in his journal', async () => {
    const accountId = await readyAccount(sim)
    const create = (entry: number, stop: number, target: number, direction: 'LONG' | 'SHORT' = 'LONG'): Promise<{ id: string }> => sim.send<{ id: string }>('POST', '/api/cards', {
      ...PLAN, direction, account_id: accountId, entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: target,
    })
    const reached = await create(289_850, 289_000, 291_000)
    const never = await create(292_000, 293_000, 290_000, 'SHORT')
    const unsent = await create(288_500, 287_500, 290_500)
    for (const plan of [reached, never]) {
      await until(() => sim.get<{ verdict: { sendable: boolean } }>(`/api/executor/plans/${plan.id}/preflight`), (answer) => answer.verdict.sendable, 'sendable')
      await sim.send('POST', `/api/executor/plans/${plan.id}/send`, {})
    }
    const statusOf = async (planId: string): Promise<string | undefined> => (await sim.get<{ status: string }[]>(`/api/executor/plans/${planId}/orders`))[0]?.status
    await until(() => statusOf(never.id), (status) => status === 'PLACED', 'B PLACED')

    // The firm's daily limit, set after the sends (S5 would rightly refuse a plan risking more than $10.00).
    await sim.send('PUT', `/api/live/accounts/${accountId}/prop-rules`, {
      prop_open_risk_max_bp: null, prop_floating_loss_max_bp: null, prop_basis: 'balance_sod', prop_daily_dd_max_bp: 10, prop_daily_dd_basis: 'balance_sod',
      prop_total_dd_max_bp: null, prop_total_dd_mode: 'static', prop_phase: '1', prop_target_bp: null, prop_min_trading_days: null,
      strategy_max_dd_r_hundredths: null, survival_safety_hundredths: 150, prop_chance_again: 0, allowed_setups: null, // SURVIVE-1 (0046)
    })
    await sim.send('POST', '/api/sim/clock', { op: 'speed', speed: 30 })
    await sim.send('POST', '/api/sim/clock', { op: 'play' })
    await until(() => statusOf(reached.id), (status) => status === 'FILLED', 'A FILLED')
    const alerts = await until(
      async () => (await sim.get<{ alerts: { rule: string; level: number }[] }>(`/api/live/accounts/${accountId}/alerts?day=${DAY}`)).alerts,
      (all) => all.some((alert) => alert.rule === 'R30' && alert.level === 3), 'R30 at level 3',
    )
    expect(alerts.map((alert) => alert.rule)).toContain('R30')
    await sim.send('POST', '/api/sim/clock', { op: 'pause' })

    // The next day: B's order expired on the way, and C was never sent — each closes by itself at its day's end; he
    // reopens B and marks it missed by his press.
    await sim.send('POST', '/api/sim/clock', { op: 'next_day' })
    await until(() => statusOf(never.id), (status) => status === 'EXPIRED', 'B’s order EXPIRED')
    const day = (): Promise<{ cards: { id: string; missed_at: string | null }[]; closures: { card_id: string; source: string }[] }> =>
      sim.get(`/api/accounts/${accountId}/days/${DAY}`)
    const closureOf = async (planId: string): Promise<string | undefined> => (await day()).closures.find((closure) => closure.card_id === planId)?.source
    const missedAt = async (planId: string): Promise<string | null | undefined> => (await day()).cards.find((card) => card.id === planId)?.missed_at
    expect(await until(() => closureOf(unsent.id), (source) => source !== undefined, 'C closed by itself')).toBe('LAPSED')
    expect(await until(() => closureOf(never.id), (source) => source !== undefined, 'B closed by itself')).toBe('EXPIRED')
    expect(await missedAt(never.id)).toBeNull()
    await sim.send('DELETE', `/api/cards/${never.id}/withdrawal`)
    await sim.send('POST', `/api/cards/${never.id}/missed`)
    expect(await missedAt(never.id)).not.toBeNull()
    expect(await closureOf(never.id)).toBeUndefined()

    // Yesterday's export, re-read today: its fills' slippage is not this run's to say, so the cell is empty (D-749).
    const exported = await sim.send<{ written: string[] }>('POST', `/api/day-review/accounts/${accountId}/export`, { from: DAY, to: DAY })
    const csv = readFileSync(join(sim.exportRoot, exported.written[0] ?? '', 'trades.csv'), 'utf8').replace(String.fromCharCode(0xfeff), '').trim().split(String.fromCharCode(13, 10))
    const [head, row] = csv.map((line) => line.split(','))
    expect(row?.[head?.indexOf('slippage_points') ?? -1]).toBe('')
  }, 240_000)
})
