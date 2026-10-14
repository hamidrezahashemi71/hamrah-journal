import { expect, test, type Page, type Route } from '@playwright/test'

import type { PriceAlert, PriceAlertInput } from '../shared/schemas/price-alert.ts'
import { openADay } from './helpers.ts'
import { accountOnPage } from './journal-api.ts'

/**
 * **«هشدار قیمت» on the day view** (5L-D part B, D-551).
 *
 * **What is stubbed, said plainly.** An alert can only be set on an account whose broker clock was measured — a sync
 * from MetaTrader does that, and a test run has no connector (D-241) — so the price-alert routes are answered in the
 * browser, statefully: what the page sends is what it then reads back. That the server sets, refuses, re-arms and
 * deletes them is `price-alert-routes.integration.test.ts`'s; that the guard fires one, `news-prices.integration.test.ts`'s.
 * What this proves is the screen: the dialog, the list, and that what was typed survives a refusal.
 */
async function stubAlerts(page: Page, refuse: string | null = null): Promise<PriceAlertInput[]> {
  const sent: PriceAlertInput[] = []
  const alerts: PriceAlert[] = []
  await page.route('**/api/price-alerts/accounts/*', async (route: Route) => {
    const request = route.request()
    if (request.method() === 'GET') return route.fulfill({ json: alerts })
    const input = request.postDataJSON() as PriceAlertInput
    sent.push(input)
    if (refuse !== null) return route.fulfill({ status: 409, json: { refused: refuse } })
    const accountId = /accounts\/([^/]+)$/.exec(request.url())?.[1] ?? ''
    const [whole = '0', fraction = ''] = input.price.split('.')
    const alert: PriceAlert = {
      id: '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20', account_id: accountId, symbol: input.symbol, price_scaled: Number(whole) * 100 + Number(fraction.padEnd(2, '0')),
      price_scale: 100, direction: input.direction, approach: input.direction === 'down' ? 'from_above' : 'from_below', note: input.note, card_id: null,
      multi_day: input.multi_day ? 1 : 0, state: 'armed', armed_count: 1, armed_broker_day: '2026-10-14', fired_at: null, fired_quote_scaled: null,
      created_at: '2026-10-14T10:00:00+03:30',
    }
    alerts.push(alert)
    return route.fulfill({ status: 201, json: alert })
  })
  return sent
}

test('sets a price alert from the day view, and lists it as active', async ({ page }) => {
  const sent = await stubAlerts(page)
  await openADay(page, 'Price alert')
  const accountId = accountOnPage(page)

  await page.locator('[data-price-alert-open]').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Symbol', { exact: true }).selectOption('XAUUSD')
  await dialog.getByLabel('Price', { exact: true }).fill('3360.00')
  await dialog.locator('[data-price-alert-direction="down"]').check()
  await dialog.getByLabel('Note', { exact: true }).fill('سقف دیروز')
  await dialog.locator('[data-price-alert-field="multi-day"]').check()
  await dialog.locator('[data-price-alert-save]').click()
  await expect(dialog).toHaveCount(0)

  expect(sent).toEqual([{ symbol: 'XAUUSD', price: '3360.00', direction: 'down', note: 'سقف دیروز', card_id: null, multi_day: true }])
  const row = page.locator('[data-price-alert="armed"]')
  await expect(row).toContainText('XAUUSD ↓ 3360.00')
  await expect(row).toContainText('سقف دیروز')
  await expect(row).toContainText('Active')
  await expect(row).toContainText('multi-day')
  expect(accountId).not.toBe('')
})

test('a refusal is said under the price, and what was typed stays', async ({ page }) => {
  await stubAlerts(page, 'already-above')
  await openADay(page, 'Price refused')

  await page.locator('[data-price-alert-open]').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Symbol', { exact: true }).selectOption('XAUUSD')
  await dialog.getByLabel('Price', { exact: true }).fill('3300.00')
  await dialog.locator('[data-price-alert-save]').click()
  await expect(dialog.getByRole('alert')).toHaveText('The Ask is already at or above this price.')
  await expect(dialog.getByLabel('Price', { exact: true })).toHaveValue('3300.00')

  // A modal with a box filled (D-538): Esc does nothing; Cancel is the way out.
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
})

test('a price at more decimals than the symbol quotes is refused before it is sent', async ({ page }) => {
  const sent = await stubAlerts(page)
  await openADay(page, 'Price decimals')

  await page.locator('[data-price-alert-open]').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Symbol', { exact: true }).selectOption('XAUUSD')
  await dialog.getByLabel('Price', { exact: true }).fill('3360.005')
  await dialog.locator('[data-price-alert-save]').click()
  await expect(dialog.getByRole('alert')).toHaveText('Enter a price like 3358.40, at this symbol’s decimals.')
  expect(sent).toEqual([])
})
