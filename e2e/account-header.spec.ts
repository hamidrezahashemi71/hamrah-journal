import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { openDayOf } from './account-api.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **The account header tile, in Farsi at phone width** (HEADER-1, D-558). The numbers are the server's
 * (`performance.test.ts`, and the deposit case in `app.integration.test.ts`); what is under test here is that the tile
 * shows them at 390px, inside the screen, with the sign of the change in front of its digits in a right-to-left page.
 *
 *   100,000.00 start; +5,303.17 yesterday → peak 105,303.17; −1,000.00 today → 104,303.17
 *   change 4,303.17 / 100,000.00 = 4.30%;   from peak 1,000.00 / 105,303.17 = 0.9496…% → 0.95%
 */

test.use({ viewport: { width: 390, height: 800 } })

async function anAccountInFarsi(page: Page, name: string): Promise<string> {
  const { yesterday } = todayAndYesterday()
  const response = await page.request.post('/api/accounts', {
    data: { name, account_type: 'PROP', broker: 'FTMO', currency: 'USD', opened_on: yesterday, initial_balance_minor: 10_000_000, risk_pct_max_bp: null, rr_min_hundredths: null },
  })
  expect(response.ok(), await response.text()).toBe(true)
  await page.addInitScript(([key]) => { window.localStorage.setItem(key, 'fa') }, [LANGUAGE_STORAGE_KEY] as const)
  return ((await response.json()) as { id: string }).id
}

/** The x of the first and the last character of an element's text, as laid out. */
async function firstAndLastX(target: Locator): Promise<{ first: number; last: number }> {
  return target.evaluate((element) => {
    const node = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()
    if (!(node instanceof Text) || node.data.length < 2) throw new Error('no text to measure')
    const at = (index: number) => {
      const range = document.createRange()
      range.setStart(node, index)
      range.setEnd(node, index + 1)
      return range.getBoundingClientRect().x
    }
    return { first: at(0), last: at(node.data.length - 1) }
  })
}

async function insideTheScreen(target: Locator): Promise<void> {
  const box = await target.boundingBox()
  expect(box, 'it is laid out').not.toBeNull()
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
  expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(390)
}

test('the tile shows the balance, its change with the sign in front, the start and the fall from the peak', async ({ page }) => {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await anAccountInFarsi(page, 'Header tile')
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: yesterday, profit_minor: 530_317, loss_minor: 0 })
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 0, loss_minor: 100_000 })
  await openDayOf(page, accountId, today)

  const tile = page.locator('header[data-sticky-bar]')
  await expect(tile).toContainText('Header tile')
  await expect(tile).toContainText('$104,303.17')

  const change = tile.locator('[data-account-change]')
  await expect(change).toHaveText('+4.30%')
  const { first, last } = await firstAndLastX(change)
  expect(first, 'the + is laid out in front of the digits, at the left').toBeLessThan(last)

  await expect(tile).toContainText('شروع از $100,000.00')
  const drawdown = tile.locator('[data-account-drawdown]')
  await expect(drawdown).toContainText('از سقف')
  await expect(drawdown).toContainText('$1,000.00')
  await expect(drawdown).toContainText('0.95%')
  await expect(drawdown).toHaveAttribute('title', new RegExp(`سقف: پایان ${yesterday}`))

  for (const figure of [change, drawdown]) await insideTheScreen(figure)
})

test('a new high reads 0.00% from the peak', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await anAccountInFarsi(page, 'Header tile high')
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 530_317, loss_minor: 0 })
  await openDayOf(page, accountId, today)

  const tile = page.locator('header[data-sticky-bar]')
  await expect(tile).toContainText('$105,303.17')
  await expect(tile.locator('[data-account-change]')).toHaveText('+5.30%')
  await expect(tile.locator('[data-account-drawdown]')).toContainText('0.00%')
})

/**
 * **The eye** (FIELD-1A item 4, D-576): the balance, its change and the two lines under it read «••••», this browser
 * remembers it across a reload, and the tile is as tall hidden as shown — the header's rows never move (BUG-2).
 */
test('the eye hides the figures, keeps the tile its height, and this browser remembers it', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await anAccountInFarsi(page, 'Header tile eye')
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 530_317, loss_minor: 0 })
  await openDayOf(page, accountId, today)

  const tile = page.locator('[data-balance-tile]')
  const eye = tile.locator('[data-balance-eye]')
  await expect(tile).toContainText('$105,303.17')
  await expect(eye).toHaveAttribute('aria-pressed', 'false')
  const shownHeight = (await tile.boundingBox())?.height

  await eye.click()
  await expect(eye).toHaveAttribute('aria-pressed', 'true')
  await expect(tile.locator('[data-balance-hidden]')).toHaveText('••••')
  await expect(tile.locator('[data-account-change]')).toHaveText('••••')
  await expect(tile).toContainText('شروع از ••••')
  await expect(tile.locator('[data-account-drawdown]')).toContainText('از سقف ••••')
  await expect(tile.locator('[data-account-drawdown]')).not.toHaveAttribute('title', /.+/)
  for (const figure of ['$105,303.17', '$100,000.00', '+5.30%']) await expect(tile).not.toContainText(figure)
  expect((await tile.boundingBox())?.height, 'the tile is as tall hidden as shown').toBe(shownHeight)

  await page.reload()
  await expect(tile.locator('[data-balance-hidden]'), 'remembered by this browser').toHaveText('••••')

  await eye.click()
  await expect(tile).toContainText('$105,303.17')
  await expect(tile.locator('[data-account-change]')).toHaveText('+5.30%')
})
