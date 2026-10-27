import { expect, test, type Page } from '@playwright/test'

import { dialogClosed, openADay, pressCardAction, unfoldAll } from './helpers.ts'
import { accountOnPage, goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **Either/or alternatives, on the cards and in the risk above them** (PLAN-1, owner's instruction 2026-10-13).
 *
 * The rules are held where they are cheap to hold: who joins which group in `scenario-group.test.ts`, what has become
 * of each alternative in `scenarios.integration.test.ts`, the money in `openRisk.test.ts`. What only a browser can
 * show is that the page derives all of it from one read and says it in the right place: the alternative that was not
 * taken says so on its own card, with the reminder about its order — and stops saying so the moment he withdraws it.
 *
 * Gold, long from 4400.00, at $100.00 per 1.00 per lot: A stops 1.00 away at 1.00 lot = $100.00; B stops 2.00 away at
 * 0.25 lot = $50.00.
 */
const strip = (page: Page) => page.getByRole('region', { name: /^Open plans/ })
const total = (page: Page) => strip(page).locator('p').filter({ hasText: 'At risk in open plans' })
const cardOf = (page: Page, label: string) => page.locator('ol > li').filter({ has: page.locator('[data-scenario-label]', { hasText: label }) })

async function twoAlternatives(page: Page, name: string): Promise<{ accountId: string; a: string; b: string; today: string }> {
  await openADay(page, name)
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const a = await postCard(page, { ...goldPlan(accountId, today, 439_900, 100), scenario_label: 'Buy the retest' })
  const b = await postCard(page, { ...goldPlan(accountId, today, 439_800, 25), scenario_label: 'Buy the sweep' })
  const joined = await page.request.put(`/api/cards/${b.id}/scenario`, { data: { alternative_to: a.id } })
  expect(joined.status(), await joined.text()).toBe(200)
  await page.reload()
  await expect(page.locator('ol > li')).toHaveCount(2)
  await unfoldAll(page)
  return { accountId, a: a.id, b: b.id, today }
}

test('two alternatives count once at the larger, and in full once one of them is taken', async ({ page }) => {
  const { accountId, a, today } = await twoAlternatives(page, 'Either or')

  // --- Neither taken: each names the other, and the two are one risk — the larger, $100.00, not $150.00.
  await expect(cardOf(page, 'Buy the retest').locator('[data-scenario-siblings]')).toHaveText('Either/or with: Buy the sweep')
  await expect(cardOf(page, 'Buy the sweep').locator('[data-scenario-siblings]')).toHaveText('Either/or with: Buy the retest')
  await expect(total(page)).toContainText('100.00 USD · 1.00%')
  await expect(strip(page).locator('[data-open-risk-grouped]')).toBeVisible()
  await expect(page.locator('[data-scenario-not-taken]')).toHaveCount(0)

  // --- The retest is taken: a trade recorded from it. The sweep is now the one that was not.
  await postCard(page, { account_id: accountId, kind: 'TRADE', day: today, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 440_000, stop_price_scaled: 439_900, volume_lots_hundredths: 100, from_plan_card_id: a })
  await page.reload()
  await expect(page.locator('ol > li')).toHaveCount(3)
  await unfoldAll(page)

  const sweep = cardOf(page, 'Buy the sweep')
  await expect(sweep.locator('[data-scenario-not-taken]')).toContainText('Not taken — the other scenario was filled.')
  await expect(sweep.locator('[data-scenario-not-taken]')).toContainText('If its pending order is still in MetaTrader, delete it there. The journal never touches orders.')
  // The plan that WAS taken says nothing of the kind.
  await expect(cardOf(page, 'Buy the retest').locator('[data-scenario-not-taken]')).toHaveCount(0)
  // The sweep is still an open plan — its order may still be working — and now counts in full: $50.00.
  await expect(strip(page).getByRole('listitem')).toHaveCount(1)
  await expect(total(page)).toContainText('50.00 USD · 0.50%')
  await expect(strip(page).locator('[data-open-risk-grouped]')).toHaveCount(0)

  // --- He withdraws it: it is closed, the reminder has nothing left to remind him of, and nothing is at risk in plans.
  await pressCardAction(page, sweep, 'I withdrew this plan')
  await expect(sweep.locator('[data-plan-closure="WITHDRAWN"]')).toBeVisible()
  await expect(sweep.locator('[data-scenario-not-taken]')).toHaveCount(0)
  await expect(strip(page).getByText(/^Nothing open/)).toBeVisible()
})

test('a plan’s form shows its alternative and its setup, and saving it untouched changes neither', async ({ page }) => {
  const { accountId, a, b } = await twoAlternatives(page, 'Either or, edited')
  const dialog = page.getByRole('dialog')
  const groupOf = async (id: string): Promise<string | null> =>
    ((await (await page.request.get(`/api/accounts/${accountId}/open-plans`)).json()) as { id: string; scenario_group_id: string | null }[]).find((plan) => plan.id === id)?.scenario_group_id ?? null
  const group = await groupOf(a)
  expect(group).not.toBeNull()

  await cardOf(page, 'Buy the sweep').getByRole('button', { name: 'Edit' }).click()
  await expect(dialog.getByLabel('Scenario name', { exact: true })).toHaveValue('Buy the sweep')
  await expect(dialog.getByLabel('Either/or with', { exact: true })).toHaveValue(a)
  await expect(dialog.getByLabel('Setup', { exact: true })).toHaveValue('')

  // An ordinary edit — a setup, nothing about the scenario — leaves the group exactly where it was.
  await dialog.getByLabel('Setup', { exact: true }).selectOption({ label: 'SP2L v1.0' })
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialogClosed(page)
  await expect(cardOf(page, 'Buy the sweep').locator('[data-plan-setup]')).toHaveText('Setup SP2L v1.0')
  expect(await groupOf(b)).toBe(group)
  expect(await groupOf(a)).toBe(group)

  // Cleared in the box and saved: this plan stands alone again, and its card stops naming the other.
  await cardOf(page, 'Buy the sweep').getByRole('button', { name: 'Edit' }).click()
  await dialog.getByLabel('Either/or with', { exact: true }).selectOption('')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialogClosed(page)
  await expect(cardOf(page, 'Buy the sweep').locator('[data-scenario-siblings]')).toHaveCount(0)
  expect(await groupOf(b)).toBeNull()
  // …and the two are two risks again: $150.00.
  await expect(total(page)).toContainText('150.00 USD · 1.50%')
})
