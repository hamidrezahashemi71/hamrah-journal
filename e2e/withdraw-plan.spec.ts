import { expect, test, type Locator, type Page } from '@playwright/test'

import { openADay, unfoldAll } from './helpers.ts'
import { accountOnPage, goldPlan, openPlansOf, postCard, todayAndYesterday } from './journal-api.ts'
import { kindRow } from './kind-row.ts'

/**
 * **"Set aside", «Expired», and their undo** (day 23B-5, HAMRAH_DAY_SYNC_SPEC §6, D-359; one control since UX-11A1 items
 * 1 + 8, D-1029). An open plan he typed — no order behind it — is ended from its own body: «Set aside» in one press, or
 * «Expired» under the control's ▾. Either leaves the open plans and their risk, says when, wears its own chip, and
 * "Reopen" puts it back. Reversible, so no confirmation.
 */

const planRow = (page: Page): Locator => kindRow(page, 'PLAN')
/** The plans the server holds open — what the «پلن‌های باز» strip listed until UX-6A item 3 (D-811). */
const openIds = async (page: Page, accountId: string): Promise<string[]> => (await openPlansOf(page, accountId)).map((plan) => plan.id)
/** The one control, in the plan's body where «از دست رفت» stood (UX-11A1). */
const control = (page: Page): Locator => planRow(page).locator('[data-plan-closure-control]')

async function anOpenPlan(page: Page, name: string): Promise<{ accountId: string; id: string }> {
  await openADay(page, name)
  const accountId = accountOnPage(page)
  const { id } = await postCard(page, goldPlan(accountId, todayAndYesterday().today, 439_000, 10))
  await page.reload()
  await unfoldAll(page) // the control is in the plan's body, not its header (UX-11A1)
  expect(await openIds(page, accountId)).toEqual([id])
  return { accountId, id }
}

test('he sets an open plan aside, it leaves the open plans, and "Reopen" puts it back', async ({ page }) => {
  const { accountId, id } = await anOpenPlan(page, 'Withdraw a plan')

  await control(page).getByRole('button', { name: 'Set aside' }).click()

  await expect(planRow(page).locator('[data-plan-closure="WITHDRAWN"]')).toHaveText(/^Withdrawn at \d{2}:\d{2}\.\s*Reopen$/)
  await expect(planRow(page).locator('[data-plan-state="WITHDRAWN"]')).toHaveText('Set aside')
  await expect.poll(() => openIds(page, accountId)).toEqual([])
  await expect(control(page)).toHaveCount(0)
  await expect(planRow(page).getByRole('button', { name: /^Record the/ })).toHaveCount(0)

  await planRow(page).getByRole('button', { name: 'Reopen' }).click()

  await expect(planRow(page).locator('[data-plan-closure]')).toHaveCount(0)
  await expect.poll(() => openIds(page, accountId)).toEqual([id])
  await expect(control(page)).toHaveCount(1)
})

test('«Expired» from the same control: a state of its own, its own chip, and "Reopen"', async ({ page }) => {
  const { accountId, id } = await anOpenPlan(page, 'Expire a plan')

  await control(page).getByRole('button', { name: 'Close another way' }).click()
  await page.getByRole('menuitem', { name: 'Expired' }).click()

  await expect(planRow(page).locator('[data-plan-closure="EXPIRED"]')).toHaveText(/^Expired at \d{2}:\d{2}\.\s*Reopen$/)
  await expect(planRow(page).locator('[data-plan-state="EXPIRED"]')).toHaveText('Expired')
  await expect.poll(() => openIds(page, accountId)).toEqual([])
  await expect(control(page)).toHaveCount(0)

  await planRow(page).getByRole('button', { name: 'Reopen' }).click()
  await expect.poll(() => openIds(page, accountId)).toEqual([id])
  await expect(control(page)).toHaveCount(1)
})
