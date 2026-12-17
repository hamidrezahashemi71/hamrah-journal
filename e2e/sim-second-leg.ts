import { expect, type Page } from '@playwright/test'

import { unfoldAll } from './helpers.ts'

/**
 * **A second long gold plan while the first's order waits in MetaTrader** (RISK-FRAME-1 session 2, D-1209; the plan's §8) —
 * `sim.spec.ts`' send test, through the simulator's real guard and the replay's own book (`/snapshot`): nothing stubbed.
 * S10 ✖ names the order the replay holds; S5 ✖ counts it under the firm's open-risk limit; S3 is judged by the symbol's own
 * cap («ریسک هر نماد», session 1's row, owed here by name). Each setting is put back after, so the test's day goes on as before.
 */
type Api = (path: string) => string

/** The firm's open-risk limit alone (0.15 % here, a test figure), or none — the body PUT prop-rules takes, every key. */
async function openRiskLimit(page: Page, api: Api, accountId: string, bp: number | null): Promise<void> {
  const put = await page.request.put(api(`/api/live/accounts/${accountId}/prop-rules`), { data: {
    prop_open_risk_max_bp: bp, prop_floating_loss_max_bp: null, prop_basis: 'balance_sod', prop_daily_dd_max_bp: null, prop_daily_dd_basis: 'balance_sod',
    prop_total_dd_max_bp: null, prop_total_dd_mode: 'static', prop_phase: '1', prop_target_bp: null, prop_min_trading_days: null,
    strategy_max_dd_r_hundredths: null, survival_safety_hundredths: 150, prop_chance_again: 0, allowed_setups: null,
  } })
  expect(put.ok(), await put.text()).toBe(true)
}

/** Gold's own per-trade cap (0.50 %, a test figure), or none. One call: the frame's two numbers. */
async function goldFrame(page: Page, api: Api, accountId: string, bp: number | null): Promise<void> {
  const put = await page.request.put(api(`/api/accounts/${accountId}/instruments/XAUUSD/risk-frame`), { data: { risk_per_trade_bp: bp, day_loss_max_bp: null } })
  expect(put.ok(), await put.text()).toBe(true)
}

export async function secondLegShut(page: Page, api: Api, accountId: string, firstPlanId: string, day: string): Promise<void> {
  const [first] = (await (await page.request.get(api(`/api/executor/plans/${firstPlanId}/orders`))).json()) as { order_ticket: string | null }[]
  const ticket = first?.order_ticket ?? ''
  expect(ticket).toMatch(/^ORDER:\d+$/)
  await openRiskLimit(page, api, accountId, 15)
  await goldFrame(page, api, accountId, 50)
  const plan = await page.request.post(api('/api/cards'), {
    data: { account_id: accountId, kind: 'PLAN', day, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 289_980, stop_price_scaled: 289_800, target_price_scaled: 290_180, volume_lots_hundredths: 5, risk_pct_bp: 10, risk_input_mode: 'PERCENT', setup_id: 'NONE' },
  })
  expect(plan.status(), await plan.text()).toBe(201)
  const planId = ((await plan.json()) as { id: string }).id
  // The guard's next tick reads both settings: the rows ✖, and S3 judged by gold's own cap.
  const judged = async (): Promise<[string[], string | undefined]> => {
    const { rows } = ((await (await page.request.get(api(`/api/executor/plans/${planId}/preflight`))).json()) as { verdict: { rows: { gate: string; pass: boolean; reason: { key: string } }[] } }).verdict
    return [rows.filter((row) => !row.pass).map((row) => row.gate), rows.find((row) => row.gate === 'S3')?.reason.key]
  }
  await expect.poll(judged, { timeout: 60_000 }).toEqual([['S5', 'S10'], 'risk-ok-symbol'])

  await page.reload()
  await unfoldAll(page)
  await page.locator(`[data-card-id="${planId}"] [data-executor-send]`).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-send-gate="S10"]')).toHaveText(`✖ A buy XAUUSD order is live (${ticket.slice('ORDER:'.length)}) — one leg at a time until break-even`)
  await expect(dialog.locator('[data-send-gate="S5"]')).toContainText('✖ Open risk with 1 pending order:')
  await expect(dialog.locator('[data-send-gate="S3"]')).toContainText('within XAUUSD’s')
  await expect(dialog.locator('[data-executor-confirm]')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  expect((await page.request.delete(api(`/api/cards/${planId}`))).ok()).toBe(true)
  await openRiskLimit(page, api, accountId, null)
  await goldFrame(page, api, accountId, null)
}
