import { expect, test, type Page } from '@playwright/test'

import { CARD_ORDER_STORAGE_KEY } from '../client/features/cards/order/cardOrder.ts'
import { openADay, unfoldAll } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **The day newest first, and one press turns it** (UX-10A item 2, his brief, D-1015): a fresh browser draws the newest
 * thread at the top; a card drawn under another stays under it, though it is the newest of the day; the icon beside the
 * filter turns the order, and the browser remembers it across a reload. Both projects run it, so both directions.
 *
 * The suite pins the oldest first (`HARNESS_PINS`), so this spec takes the pin out once, on its own page, and reloads —
 * the project's own storage (its language, its direction) stays as it is.
 */
const prose = (page: Page) => page.locator('ol > li [data-prose]')
const toggle = (page: Page) => page.locator('[data-card-order]')

test('a fresh browser draws the newest first, a child stays under its parent, and one press turns it — remembered', async ({ page }) => {
  await openADay(page, 'Order')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const ids: string[] = []
  for (const [time, body] of [['09:00', 'Asia range.'], ['10:00', 'Swept the high.'], ['11:00', 'Waiting for the retest.']] as const) {
    ids.push((await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, occurred_at: `${today}T${time}:00+03:30`, body })).id)
  }
  // The newest card drawn under the oldest: its thread is the oldest one, so newest first draws it last.
  const attached = await page.request.put(`/api/cards/${String(ids[2])}/attachment`, { data: { parent_id: ids[0] } })
  expect(attached.ok(), await attached.text()).toBe(true)

  await page.evaluate((key) => { window.localStorage.removeItem(key) }, CARD_ORDER_STORAGE_KEY)
  await page.reload()
  await expect(page.locator('ol > li')).toHaveCount(3)
  await unfoldAll(page)

  await expect(toggle(page)).toHaveAttribute('data-card-order', 'newest')
  await expect(toggle(page)).toHaveAccessibleName('Newest first')
  await expect(prose(page)).toHaveText(['Swept the high.', 'Asia range.', 'Waiting for the retest.'])
  await expect(page.locator('ol > li').filter({ hasText: 'Waiting for the retest.' })).toHaveAttribute('data-nest', '1')

  await toggle(page).click()
  await expect(toggle(page)).toHaveAttribute('data-card-order', 'oldest')
  await expect(toggle(page)).toHaveAccessibleName('Oldest first')
  await expect(prose(page)).toHaveText(['Asia range.', 'Waiting for the retest.', 'Swept the high.'])

  await page.reload()
  await expect(page.locator('ol > li')).toHaveCount(3)
  await unfoldAll(page)
  await expect(toggle(page), 'the browser remembered it').toHaveAttribute('data-card-order', 'oldest')
  await expect(prose(page)).toHaveText(['Asia range.', 'Waiting for the retest.', 'Swept the high.'])

  await toggle(page).click()
  await expect(prose(page)).toHaveText(['Swept the high.', 'Asia range.', 'Waiting for the retest.'])
  expect(await page.evaluate((key) => window.localStorage.getItem(key), CARD_ORDER_STORAGE_KEY)).toBe('newest')
})
