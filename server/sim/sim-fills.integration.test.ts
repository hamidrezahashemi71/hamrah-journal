import fs from 'node:fs'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { brokerUnix, type BarRow } from '../test-support/bar-day.ts'
import { readyAccount, startSimInstance, until, type SimInstance } from '../test-support/sim-instance.ts'

/**
 * **«ارسال به متاتریدر» in the simulator, end to end** (SIM-2, D-744…D-747): a real replay with the EA's double and a
 * real SIM journal with its live guard on (`sim-instance.ts`). A #plan is sent through the journal's own executor
 * route; the request file is answered PLACED; the clock plays; a bar reaches the entry (FILLED) and later the target;
 * and the journal — none of its recording code changed — records the #trade «از پلن» and its #result, exports them
 * with their R and their excursion, and its ledger says FILLED.
 *
 * The day: Wednesday 2025-03-12 (FeneFX UTC+2), gold at 2900.00 from 01:05, a dip to 2898.00 at 01:10, a rise to
 * 2904.00 from 01:15. The plan: BUY 0.10 lot at 2898.50, stop 2897.50, target 2902.00 — one dollar of stop is $10,
 * so the target is +$35.00, 3.50 R. The account is new: its first plan is priced with the simulator's zero
 * commission (D-747).
 */
const DAY = '2025-03-12'

/** What the day's read answers of a card, as far as this test reads it. */
interface RecordedCard {
  readonly kind: string
  readonly from_plan_card_id: string | null
  readonly setup_id: string | null
  readonly plan_adherence: string | null
}

function bars(): BarRow[] {
  return Array.from({ length: 60 }, (_unused, minute): BarRow => {
    const time = brokerUnix(`${DAY}T01:05:00`) + minute * 60
    const [open, high, low] = minute < 5 ? [290_000, 290_050, 289_950] : minute < 10 ? [289_900, 289_950, 289_800] : [290_300, 290_400, 290_250]
    return { time, open, high, low, close: open, spread: 16 }
  })
}

let sim: SimInstance
beforeAll(async () => { sim = await startSimInstance(bars(), DAY, 120) }, 120_000)
afterAll(async () => { await sim.stop() })

describe('a plan sent in the simulator', () => {
  it('is PLACED, FILLED on the dip, closed at its target — and the journal records the #trade «از پلن» and its #result at 3.50 R', async () => {
    const accountId = await readyAccount(sim)
    const plan = await sim.send<{ id: string }>('POST', '/api/cards', {
      account_id: accountId, kind: 'PLAN', day: DAY, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 289_850, stop_price_scaled: 289_750,
      target_price_scaled: 290_200, volume_lots_hundredths: 10, risk_pct_bp: 10, risk_input_mode: 'PERCENT', setup_id: 'SP2L@1.0',
    })

    // Every send gate ✓ — the guard has judged the played day, the EA's double beats, and the risk is priced.
    const preflight = await until(
      () => sim.get<{ verdict: { sendable: boolean; risk_minor: number | null } }>(`/api/executor/plans/${plan.id}/preflight`),
      (answer) => answer.verdict.sendable, 'the plan sendable',
    )
    expect(preflight.verdict.risk_minor).toBe(1_000)
    await sim.send('POST', `/api/executor/plans/${plan.id}/send`, {})
    const ordersOf = (): Promise<{ status: string }[]> => sim.get<{ status: string }[]>(`/api/executor/plans/${plan.id}/orders`)
    await until(ordersOf, (orders) => orders[0]?.status === 'PLACED', 'the order PLACED')

    // Play: the dip at 01:10 fills it, the rise at 01:15 takes the target.
    await sim.send('POST', '/api/sim/clock', { op: 'speed', speed: 30 })
    await sim.send('POST', '/api/sim/clock', { op: 'play' })
    await until(ordersOf, (orders) => orders[0]?.status === 'FILLED', 'the order FILLED')
    const cards = await until(
      async () => (await sim.get<{ cards: RecordedCard[] }>(`/api/accounts/${accountId}/days/${DAY}`)).cards,
      (all) => all.map((card) => card.kind).includes('RESULT'), 'the #trade and its #result recorded',
    )
    await sim.send('POST', '/api/sim/clock', { op: 'pause' })
    expect(cards.map((card) => card.kind).sort()).toEqual(['PLAN', 'RESULT', 'TRADE'])
    /**
     * **UX-9 4a — what the automatic #trade holds** (the owner's report: "the trade reads «پلن —»"): it is recorded from
     * its plan (the ledger's lent ticket, D-708) and takes the plan's play (D-536). «طبق پلن بودم؟» is his own answer, so
     * it is empty — the slot the card's review line drew as «پلن —» before UX-9 relabelled it «طبق پلن؟ —».
     */
    expect(cards[cards.map((card) => card.kind).indexOf('TRADE')]).toMatchObject({ from_plan_card_id: plan.id, setup_id: 'SP2L@1.0', plan_adherence: null })

    // The export says what the card says: from the plan, by the executor, +35.00 at 3.50 R, its excursion, in SIM.
    const exported = await sim.send<{ ok: boolean; written: string[] }>('POST', `/api/day-review/accounts/${accountId}/export`, { from: DAY, to: DAY })
    const csv = fs.readFileSync(path.join(sim.exportRoot, exported.written[0] ?? '', 'trades.csv'), 'utf8').replace(String.fromCharCode(0xfeff), '').trim().split('\r\n')
    const header = (csv[0] ?? '').split(',')
    const row: Record<string, string> = Object.fromEntries((csv[1] ?? '').split(',').map((cell, index) => [header[index] ?? '', cell]))
    expect(row).toMatchObject({ side: 'LONG', lots: '0.10', entry: '2898.50', avg_exit: '2902.00', net: '35.00', r: '3.50', entry_source: 'PLAN_EXECUTOR', mode: 'SIM', slippage_points: '0' })
    expect(row.from_plan).not.toBe('')
    expect(row.mfe_r).not.toBe('')
    expect(row.mae_r).not.toBe('')
  }, 240_000)

  it('a manual Buy from the transport bar is a #trade «دستی» — a position the executor never filled (SIM-2b, D-748)', async () => {
    const [account] = await sim.get<{ id: string }[]>('/api/accounts')
    const accountId = account?.id ?? ''
    const opened = await sim.send<{ ok: boolean; price_scaled: number }>('POST', '/api/sim/trade', { side: 'BUY', lots_hundredths: 1, sl_scaled: 289_000, tp_scaled: 0 })
    expect(opened.ok).toBe(true)
    await until(
      async () => (await sim.get<{ cards: { kind: string }[] }>(`/api/accounts/${accountId}/days/${DAY}`)).cards.map((card) => card.kind).filter((which) => which === 'TRADE'),
      (trades) => trades.length === 2, 'the manual #trade recorded',
    )
    const exported = await sim.send<{ written: string[] }>('POST', `/api/day-review/accounts/${accountId}/export`, { from: DAY, to: DAY })
    const csv = fs.readFileSync(path.join(sim.exportRoot, exported.written[0] ?? '', 'trades.csv'), 'utf8').replace(String.fromCharCode(0xfeff), '').trim().split('\r\n')
    const header = (csv[0] ?? '').split(',')
    const rows = csv.slice(1).map((line): Record<string, string> => Object.fromEntries(line.split(',').map((cell, index) => [header[index] ?? '', cell])))
    expect(rows.map((one) => one.entry_source).sort()).toEqual(['MANUAL', 'PLAN_EXECUTOR'])
    expect(rows.find((one) => one.entry_source === 'MANUAL')).toMatchObject({ lots: '0.01', state: 'open', mode: 'SIM', slippage_points: '0' })
  }, 120_000)
})
