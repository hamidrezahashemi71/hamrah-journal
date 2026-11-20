import { expect, test, type Page } from '@playwright/test'

import { pick } from './form-cases.ts'
import { dialogClosed, discardPrompt, openADay, unfoldAll } from './helpers.ts'
import { accountOnPage, goldPlan, openPlansOf, postCard, todayAndYesterday } from './journal-api.ts'
import { newCardButton } from './kind-row.ts'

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
/**
 * **Where a new 1.00% plan would take the total** — the plan form's line (D-204), the one place the page sums open risk
 * since the «پلن‌های باز» strip and its total left (UX-6A item 3, D-811). Gold from 4400.00 with a 1.00 stop on the
 * $10,000.00 account is 1.00 lot, $100.00; the form is closed after, its draft kept (D-574).
 */
async function newPlanSays(page: Page, line: string | null): Promise<void> {
  const dialog = page.getByRole('dialog')
  await newCardButton(page, 'PLAN').click()
  await pick(page, 'Symbol', 'XAUUSD')
  for (const [label, value] of [['Entry', '4400.00'], ['Stop', '4399.00']] as const) {
    await dialog.getByLabel(label, { exact: true }).fill(value)
    await dialog.getByLabel(label, { exact: true }).press('Tab')
  }
  await expect(dialog.locator('[aria-live="polite"]').filter({ hasText: 'R:R' })).toContainText('100.00 USD')
  if (line === null) await expect(dialog).not.toContainText('open plan')
  else await expect(dialog).toContainText(line)
  await page.keyboard.press('Escape')
  await discardPrompt(page).getByRole('button', { name: 'Close' }).click()
  await dialogClosed(page)
}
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

  // --- Neither taken: each names the other, and the two are one risk — the larger, $100.00, not $150.00: with the new
  // plan's $100.00 that is 2.00%, where adding the two would say 2.50%.
  await expect(cardOf(page, 'Buy the retest').locator('[data-scenario-siblings]')).toHaveText('Either/or with: Buy the sweep')
  await expect(cardOf(page, 'Buy the sweep').locator('[data-scenario-siblings]')).toHaveText('Either/or with: Buy the retest')
  await expect(page.locator('[data-scenario-not-taken]')).toHaveCount(0)
  await newPlanSays(page, 'With your 2 open plans, this takes you to 2.00%.')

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
  // The sweep is still an open plan — its order may still be working — and now counts in full: $50.00, 1.50% with the new one.
  expect((await openPlansOf(page, accountId)).map((plan) => plan.id)).toHaveLength(1)
  await newPlanSays(page, 'With your 1 open plan, this takes you to 1.50%.')
  await unfoldAll(page)

  // --- He withdraws it: it is closed, the reminder has nothing left to remind him of, and nothing is at risk in plans.
  await sweep.locator('[data-plan-withdraw]').click() // in the plan's body since UX-11A1 (D-1029); the cards are unfolded above
  await expect(sweep.locator('[data-plan-closure="WITHDRAWN"]')).toBeVisible()
  await expect(sweep.locator('[data-scenario-not-taken]')).toHaveCount(0)
  expect(await openPlansOf(page, accountId)).toHaveLength(0)
  await newPlanSays(page, null)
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
  // PLAY-1A (D-992): the plan's setup is its play, pressed on chips — none yet on a plan written before it asked.
  const play = dialog.locator('[data-chips="plan-play"]')
  await expect(play).toHaveAttribute('data-value', '')

  // An ordinary edit — a setup, nothing about the scenario — leaves the group exactly where it was.
  await play.locator('[data-chip="SP2L@1.0"]').click()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialogClosed(page)
  await expect(cardOf(page, 'Buy the sweep').locator('[data-plan-setup]')).toHaveText('Play SP2L v1.0')
  expect(await groupOf(b)).toBe(group)
  expect(await groupOf(a)).toBe(group)

  // Cleared in the box and saved: this plan stands alone again, and its card stops naming the other.
  await cardOf(page, 'Buy the sweep').getByRole('button', { name: 'Edit' }).click()
  await dialog.getByLabel('Either/or with', { exact: true }).selectOption('')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialogClosed(page)
  await expect(cardOf(page, 'Buy the sweep').locator('[data-scenario-siblings]')).toHaveCount(0)
  expect(await groupOf(b)).toBeNull()
  // …and the two are two risks again: $150.00, and $250.00 with a new plan — 2.50%, where the group said 2.00%.
  await newPlanSays(page, 'With your 2 open plans, this takes you to 2.50%.')
})
