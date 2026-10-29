import { expect, test, type Page } from '@playwright/test'

import { openADay, toastOf, unfoldAll } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **A plan's order strip** (WRAP-1 item 4b, owner 2026-10-14): «Buy Limit · 1.50 · 3358.42 · SL 3352.10 · TP 3371.30»
 * under the position line, each piece a copy target, «Copy all» one tab-separated line. The quote read is answered in
 * the browser, as `calculator.spec.ts` answers it: the type is MetaTrader's for where the entry sits against the Ask,
 * and with no quote it is the plain side.
 *
 * **Cannot see:** what MetaTrader's order dialog makes of the paste — the owner's test step.
 */
type Quote = { price_scale: number; bid_scaled: number; ask_scaled: number } | null

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
})

async function aPlanWithQuotes(page: Page, quote: { current: Quote }): Promise<void> {
  await page.route('**/api/terminal/quote/**', async (route) => {
    const symbol = new URL(route.request().url()).pathname.split('/').at(-1) ?? ''
    await route.fulfill({ json: quote.current === null
      ? { state: 'absent', reason: 'stale' }
      : { state: 'present', symbol, ...quote.current, age_seconds: 1, read_at: new Date().toISOString() } })
  })
  await openADay(page, 'Order strip')
  const { today } = todayAndYesterday()
  await postCard(page, {
    account_id: accountOnPage(page), kind: 'PLAN', day: today, symbol: 'XAUUSD', direction: 'LONG',
    entry_price_scaled: 335_842, stop_price_scaled: 335_210, target_price_scaled: 337_130, volume_lots_hundredths: 150,
    risk_pct_bp: 100, risk_input_mode: 'PERCENT',
  })
  await page.reload()
  await unfoldAll(page)
}

const readClipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText())

test('the strip copies each piece and the whole order, and names the type from the quote', async ({ page }) => {
  const quote = { current: { price_scale: 100, bid_scaled: 335_970, ask_scaled: 336_000 } as Quote }
  await aPlanWithQuotes(page, quote)
  const strip = page.locator('[data-order-strip]')

  // An entry of 3358.42 below an Ask of 3360.00 is a Buy Limit.
  await expect(strip).toHaveAttribute('data-order-strip', 'BUY_LIMIT')
  await expect(strip).toContainText('Buy Limit·1.50·3358.42·SL 3352.10·TP 3371.30')

  await strip.locator('[data-strip-piece="stop"]').click()
  expect(await readClipboard(page)).toBe('3352.10')
  await expect(toastOf(page, 'order-strip')).toHaveCount(1)
  await expect(toastOf(page, 'order-strip').locator('[data-toast-text]')).toHaveText('Copied')

  await strip.getByRole('button', { name: 'Copy all' }).click()
  expect(await readClipboard(page)).toBe('Buy Limit\t1.50\t3358.42\t3352.10\t3371.30')

  // The card did not open: the strip's buttons are its own clicks.
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // --- No quote now (markets shut, no terminal): the plain side, never a guess.
  quote.current = null
  await expect(strip).toHaveAttribute('data-order-strip', 'BUY', { timeout: 20_000 })
  await strip.getByRole('button', { name: 'Copy all' }).click()
  expect(await readClipboard(page)).toBe('Buy\t1.50\t3358.42\t3352.10\t3371.30')
})
