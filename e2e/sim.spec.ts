import { expect, test, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import type { AlertEvent } from '../shared/schemas/alert-event.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { goldPlan } from './journal-api.ts'
import { SIM_DAY, SIM_LOGIN, startSimulator, type Simulator } from './sim-harness.ts'

/**
 * **The simulator, end to end** (SIM-1's one e2e): his journal started a second time on a played day — a real replay,
 * a real SIM journal with its clock preload and its live guard on, the SIM page with its clock. Nothing is stubbed:
 * the page lands on the replayed day, an #analysis and a #plan are saved under it, the clock plays at 30×, the guard
 * watches that broker day (R4 judged), and a mood that ends the day fires R29 — while no quote reads stale.
 *
 * One simulator per shard, so it runs once, in the default project — `e2e-rtl` ignores this file (`playwright.config.ts`).
 */
test.describe.configure({ mode: 'serial' })

let sim: Simulator
test.beforeAll(async () => { sim = await startSimulator() })
test.afterAll(async () => { await sim.stop() })

const api = (path: string): string => `${sim.web}${path}`

async function english(page: Page): Promise<void> {
  await page.addInitScript((pins) => {
    for (const { name, value } of pins) window.localStorage.setItem(name, value)
  }, [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS])
}

async function guardOf(page: Page, accountId: string): Promise<{ guard: GuardStatus; alerts: AlertEvent[] }> {
  const response = await page.request.get(api(`/api/live/accounts/${accountId}/alerts?day=${SIM_DAY}`))
  expect(response.ok()).toBe(true)
  return (await response.json()) as { guard: GuardStatus; alerts: AlertEvent[] }
}

test('a replayed day: the page lands on it, cards file under it, the clock plays, the guard judges it', async ({ page }) => {
  test.setTimeout(180_000)
  await english(page)

  // The practice account the simulator opened with, bound to the replay's login (F2, D-741) — and gold defined from the
  // replay's own /symbol.
  const listed = (await (await page.request.get(api('/api/accounts'))).json()) as { id: string; account_type: string; mt5_account_number: number | null; opened_on: string }[]
  expect(listed).toEqual([expect.objectContaining({ account_type: 'SIM', mt5_account_number: SIM_LOGIN, opened_on: SIM_DAY })])
  const accountId = listed[0]?.id ?? ''
  const defined = await page.request.post(api('/api/terminal/definitions/XAUUSD'))
  expect(defined.ok(), await defined.text()).toBe(true)

  // The page lands on the played day — by its own clock, not his — and says it is the simulator.
  await page.goto(`${sim.web}/`)
  await expect(page).toHaveURL(new RegExp(`day=${SIM_DAY}`))
  await expect(page).toHaveTitle('hamrah — simulator')
  const bar = page.locator('[data-sim-bar]')
  await expect(bar).toContainText('Wednesday')
  await expect(bar.locator(`[data-sim-day="${SIM_DAY}"]`)).toBeVisible()
  await expect(bar).toContainText('01:05') // paused at the day's first bar: nothing was quoted by 01:00 (SIM-K3)
  await expect(bar.locator('[data-sim-quote]')).toHaveText('XAUUSD Bid 2900.00 · Ask 2900.16') // the forming bar's open (F5)

  // His first run (F3, D-742): a page left on a day the played market has not reached — 22 Oct after a restart on
  // 21 Oct — goes to the clock's day, and the day tabs select it.
  await page.goto(`${sim.web}/#/accounts/${accountId}/2025-03?day=2025-03-13`)
  await expect(page).toHaveURL(new RegExp(`day=${SIM_DAY}`))
  await expect(page.getByRole('tab', { selected: true }).locator('[data-day-number]')).toHaveText('12')

  // An #analysis through the form, Ctrl+Enter — and a #plan — filed under the played day.
  await page.getByRole('button', { name: '#analysis' }).click()
  // The form's own text box: the sizing panel beside it also has an «Entry» (seen red in the full run).
  await page.getByRole('dialog').getByRole('textbox', { name: 'Entry' }).fill('Asia range on the replayed day')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('dialog')).toBeHidden()
  const plan = await page.request.post(api('/api/cards'), { data: goldPlan(accountId, SIM_DAY, 289_800, 10) })
  expect(plan.status(), await plan.text()).toBe(201)
  const day = (await (await page.request.get(api(`/api/accounts/${accountId}/days/${SIM_DAY}`))).json()) as { cards: { kind: string; occurred_at: string }[] }
  expect(day.cards.map((card) => card.kind).sort()).toEqual(['ANALYSIS', 'PLAN'])
  expect(day.cards.every((card) => card.occurred_at.startsWith(SIM_DAY))).toBe(true)

  // Play at 30×: a minute of the day every two seconds.
  const clockOf = async (): Promise<number> => Number(await bar.locator('[data-sim-clock]').getAttribute('data-sim-clock'))
  const before = await clockOf()
  await bar.locator('[data-chip="30"]').click()
  const shown = bar.locator('[data-sim-clock]')
  const stillAt = (await shown.textContent()) ?? ''
  await bar.locator('[data-sim-op="play"]').click()
  // F5: the clock is seen to run — at 30× its minute turns every two seconds, and the dot says it plays.
  await expect(shown).not.toHaveText(stillAt, { timeout: 3_000 })
  await expect(bar.locator('[data-live="true"]')).toBeVisible()
  await expect.poll(clockOf, { timeout: 20_000 }).toBeGreaterThanOrEqual(before + 180)

  // The guard watches this account on the played broker day: its clock measured (SIM-C14), R4 judged on no position.
  await expect.poll(async () => (await guardOf(page, accountId)).guard, { timeout: 60_000 })
    .toMatchObject({ state: 'watching', broker_day: SIM_DAY, login: SIM_LOGIN })

  // A mood that ends the day (R29), set on the played day.
  const mood = await page.request.post(api(`/api/day-mood/accounts/${accountId}/days/${SIM_DAY}`), { data: { mood: 'GREEDY', note: '' } })
  expect(mood.ok(), await mood.text()).toBe(true)
  await expect.poll(async () => (await guardOf(page, accountId)).alerts.map((alert) => alert.rule), { timeout: 60_000 }).toContain('R29')

  // And while it played, the quote was the played day's and fresh — never stale.
  await bar.locator('[data-sim-op="pause"]').click()
  const quote = (await (await page.request.get(api(`/api/terminal/quote/XAUUSD?account=${accountId}`))).json()) as { state: string }
  expect(quote.state).toBe('present')
})
