import { expect, test, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { CreateCardInput } from '../shared/schemas/card-input.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { openADay } from './helpers.ts'
import { accountOnPage, goldPlan, loss, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **The day's tally** (14f, D-221): trades beside results, stated only when the two differ — plainly, the same
 * today and on a past day, and never a warning. Two trades and one result says so; two of each, and a day with
 * no trades, say nothing.
 */
const dayPanel = (page: Page) => page.getByRole('tabpanel')

function trade(accountId: string, day: string): CreateCardInput {
  return { ...goldPlan(accountId, day, 439_900, 10), kind: 'TRADE', body: 'Filled' }
}

async function goToDay(page: Page, accountId: string, day: string, kinds: number): Promise<void> {
  await openDayOf(page, accountId, day)
  // The tally is read off the day's cards, so wait for them rather than for a line that may rightly be absent.
  await expect(page.locator('ol > li')).toHaveCount(kinds)
}

test('two trades and one result are set side by side, today and on a past day, in the plain register', async ({ page }) => {
  await openADay(page, 'Tally uneven')
  const accountId = accountOnPage(page)
  const { today, yesterday } = todayAndYesterday()
  for (const day of [today, yesterday]) {
    await postCard(page, trade(accountId, day))
    await postCard(page, trade(accountId, day))
    await postCard(page, loss(accountId, day, 5_000))
  }

  for (const day of [today, yesterday]) {
    await goToDay(page, accountId, day, 3)
    const line = dayPanel(page).getByText('2 trades · 1 result', { exact: true })
    await expect(line).toBeVisible()
    // A count, not a finding: nothing announces it, and it wears no tone of its own.
    await expect(line).not.toHaveAttribute('role')
    // The trade cards' copy icons have live regions of their own; none of them may carry the tally.
    await expect(dayPanel(page).getByRole('status').filter({ hasText: '2 trades' })).toHaveCount(0)
    await expect(dayPanel(page).getByRole('alert')).toHaveCount(0)
  }
})

test('two trades and two results say nothing', async ({ page }) => {
  await openADay(page, 'Tally even')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  await postCard(page, trade(accountId, today))
  await postCard(page, trade(accountId, today))
  await postCard(page, loss(accountId, today, 5_000))
  await postCard(page, { ...loss(accountId, today, 0), profit_minor: 7_000 })

  await goToDay(page, accountId, today, 4)
  await expect(dayPanel(page)).not.toContainText(/\btrades?\b · /)
})

test('a day with no trades says nothing, even with a result on it', async ({ page }) => {
  await openADay(page, 'Tally none')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Quiet session' })
  await postCard(page, loss(accountId, today, 5_000))

  await goToDay(page, accountId, today, 2)
  await expect(dayPanel(page)).not.toContainText(/\btrades?\b · /)
})

test.describe('in Farsi', () => {
  test.use({
    storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] },
  })

  test('the tally keeps Latin figures inside the Farsi line', async ({ page }) => {
    const accountId = await accountByApi(page, 'Tally fa', { risk_pct_max_bp: null, rr_min_hundredths: null })
    const { today } = todayAndYesterday()
    await postCard(page, trade(accountId, today))
    await postCard(page, trade(accountId, today))
    await postCard(page, loss(accountId, today, 5_000))

    await openDayOf(page, accountId, today)
    await expect(page.locator('ol > li')).toHaveCount(3)
    await expect(page.getByRole('tabpanel')).toContainText('2 معامله · 1 نتیجه')
  })
})
