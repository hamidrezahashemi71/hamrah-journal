import { expect, test, type Locator, type Page } from '@playwright/test'

import { openADay, pressCardAction } from './helpers.ts'
import { accountOnPage, goldPlan, openPlansOf, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **"I withdrew this plan", and its undo** (day 23B-5, HAMRAH_DAY_SYNC_SPEC §6, D-359). An open plan he typed — no order
 * behind it — is withdrawn from its own row: it leaves the open plans and their risk, says when it was withdrawn, and
 * "Reopen" puts it back. Reversible, so no confirmation; the button is on the row, beside "Record the trade".
 */

const planRow = (page: Page): Locator => page.locator('ol > li').filter({ hasText: '#plan' })
/** The plans the server holds open — what the «پلن‌های باز» strip listed until UX-6A item 3 (D-811). */
const openIds = async (page: Page, accountId: string): Promise<string[]> => (await openPlansOf(page, accountId)).map((plan) => plan.id)
/** The action itself — on the header when it fits beside the chip, in «…» when not (WRAP-3-LIVE item 3, D-762). */
const withdrawAction = (page: Page): Locator => planRow(page).locator('[data-action-item]').filter({ hasText: 'I withdrew this plan' })

test('he withdraws an open plan, it leaves the open plans, and "Reopen" puts it back', async ({ page }) => {
  await openADay(page, 'Withdraw a plan')
  const accountId = accountOnPage(page)
  const { id } = await postCard(page, goldPlan(accountId, todayAndYesterday().today, 439_000, 10))
  await page.reload()
  expect(await openIds(page, accountId)).toEqual([id])

  await pressCardAction(page, planRow(page), 'I withdrew this plan')

  await expect(planRow(page).locator('[data-plan-closure="WITHDRAWN"]')).toHaveText(/^Withdrawn at \d{2}:\d{2}\.\s*Reopen$/)
  await expect.poll(() => openIds(page, accountId)).toEqual([])
  await expect(withdrawAction(page)).toHaveCount(0)
  await expect(planRow(page).getByRole('button', { name: /^Record the/ })).toHaveCount(0)

  await planRow(page).getByRole('button', { name: 'Reopen' }).click()

  await expect(planRow(page).locator('[data-plan-closure]')).toHaveCount(0)
  await expect.poll(() => openIds(page, accountId)).toEqual([id])
  await expect(withdrawAction(page)).toHaveCount(1)
})
